import type { PrismaClient } from '@prisma/client';
import {
  MODULE_STATE_PROVIDER_PREFIX,
  invalidateStoreFeatureFlagsCache,
  isPlanTierSatisfied,
  moduleRegistry,
  resolveStorePlanSnapshot,
  sanitizeIntegrationConfigForClient,
} from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import { invalidateStoreLookupCache } from '../store_settings';
import {
  integrationRegistry,
  registerBuiltInIntegrationProviders,
} from './registry';
import type { IntegrationCatalogItem } from './types';
import { moduleConfigUpdateSchema } from './integrationsSchemas';

export interface StoreActorTarget {
  id: string;
  username: string;
  userId?: string;
}

export async function listIntegrationCatalogForStore(params: {
  prisma: PrismaClient;
  storeId: string;
}): Promise<{ planKey: string; items: IntegrationCatalogItem[] }> {
  const { prisma, storeId } = params;
  const providers = registerBuiltInIntegrationProviders();
  const snapshot = await resolveStorePlanSnapshot(prisma, storeId);

  const [integrationRows, chatbotCfg, mpPaymentCfg, mpCred, apiKeys] = await Promise.all([
    typeof (prisma as any)?.storeIntegration?.findMany === 'function'
      ? prisma.storeIntegration
          .findMany({
            where: { storeId },
            select: {
              providerKey: true,
              isConnected: true,
              externalLabel: true,
              configJson: true,
              connectedAt: true,
            },
          })
          .catch(() => [])
      : Promise.resolve([]),
    typeof (prisma as any)?.chatbotConfig?.findUnique === 'function'
      ? prisma.chatbotConfig
          .findUnique({
            where: { storeId },
            select: { connectionStatus: true, phoneNumber: true, connectedAt: true },
          })
          .catch(() => null)
      : Promise.resolve(null),
    typeof (prisma as any)?.storePaymentConfig?.findUnique === 'function'
      ? prisma.storePaymentConfig
          .findUnique({
            where: { storeId },
            select: { mercadoPagoConnected: true },
          })
          .catch(() => null)
      : Promise.resolve(null),
    typeof (prisma as any)?.storeMercadoPagoCredential?.findUnique === 'function'
      ? prisma.storeMercadoPagoCredential
          .findUnique({
            where: { storeId },
            select: { status: true, accountLabel: true, connectedAt: true },
          })
          .catch(() => null)
      : Promise.resolve(null),
    typeof (prisma as any)?.storeApiKey?.findMany === 'function'
      ? prisma.storeApiKey
          .findMany({
            where: { storeId, active: true },
            select: { keyType: true, prefix: true, createdAt: true },
          })
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const byProvider = new Map<string, any>();
  for (const row of integrationRows || []) {
    const k = String(row?.providerKey || '').trim().toLowerCase();
    if (!k || k.startsWith(MODULE_STATE_PROVIDER_PREFIX)) continue;
    byProvider.set(k, row);
  }

  const pubKeyCount = (apiKeys || []).filter(
    (k: any) => k.keyType === 'publishable' || String(k.prefix || '').startsWith('pk_live_')
  ).length;
  const secretKeyCount = (apiKeys || []).filter(
    (k: any) => k.keyType !== 'publishable' && !String(k.prefix || '').startsWith('pk_live_')
  ).length;

  const items: IntegrationCatalogItem[] = providers.map((provider) => {
    const dbRow = byProvider.get(provider.key);
    let connected = Boolean(dbRow?.isConnected);
    let externalLabel: string | null = dbRow?.externalLabel ?? null;
    let connectedAt: string | null = dbRow?.connectedAt
      ? new Date(dbRow.connectedAt).toISOString()
      : null;

    if (provider.key === 'whatsapp') {
      connected = Boolean(chatbotCfg?.connectionStatus === 'connected');
      externalLabel = chatbotCfg?.phoneNumber || externalLabel;
      connectedAt = chatbotCfg?.connectedAt
        ? new Date(chatbotCfg.connectedAt).toISOString()
        : connectedAt;
    } else if (provider.key === 'mercadopago') {
      connected = Boolean(
        mpCred?.status === 'active' || mpPaymentCfg?.mercadoPagoConnected
      );
      externalLabel = mpCred?.accountLabel || externalLabel;
      connectedAt = mpCred?.connectedAt
        ? new Date(mpCred.connectedAt).toISOString()
        : connectedAt;
    } else if (provider.key === 'storefront') {
      connected = pubKeyCount > 0 || connected;
      if (pubKeyCount > 0 && !externalLabel) {
        externalLabel = `${pubKeyCount} llave(s) activa(s)`;
      }
    } else if (provider.key === 'mcp_ia') {
      connected = secretKeyCount > 0 || connected;
      if (secretKeyCount > 0 && !externalLabel) {
        externalLabel = `${secretKeyCount} llave(s) MCP`;
      }
    }

    const rawConfig =
      dbRow?.configJson && typeof dbRow.configJson === 'object'
        ? (dbRow.configJson as Record<string, any>)
        : null;
    const publicConfig = provider.toPublicConfig
      ? provider.toPublicConfig(rawConfig)
      : sanitizeIntegrationConfigForClient(rawConfig);

    return {
      key: provider.key,
      name: provider.name,
      category: provider.category,
      description: provider.description,
      authType: provider.authType,
      iconKey: provider.iconKey,
      accentColor: provider.accentColor,
      badgeLabel: provider.badgeLabel,
      routeTarget: provider.routeTarget,
      requiresPlan: provider.requiresPlan ?? null,
      planAllowed: isPlanTierSatisfied(snapshot.planKey, provider.requiresPlan ?? null),
      supportsDisconnect: Boolean(provider.supportsDisconnect),
      supportsTest: Boolean(provider.supportsTest && provider.onTest),
      details: provider.details,
      configFields: provider.configFields,
      connected,
      externalLabel,
      connectedAt,
      publicConfig,
    };
  });

  return {
    planKey: snapshot.planKey,
    items,
  };
}

export async function connectIntegrationForStore(params: {
  prisma: PrismaClient;
  store: StoreActorTarget;
  providerKey: string;
  rawConfig: Record<string, any>;
}): Promise<{ status: number; body: Record<string, any> }> {
  const { prisma, store, providerKey, rawConfig } = params;
  registerBuiltInIntegrationProviders();
  const provider = integrationRegistry.get(providerKey);
  if (!provider) {
    return { status: 404, body: { success: false, error: 'Integración no encontrada.' } };
  }

  const snapshot = await resolveStorePlanSnapshot(prisma, store.id);
  if (!isPlanTierSatisfied(snapshot.planKey, provider.requiresPlan ?? null)) {
    return {
      status: 403,
      body: {
        success: false,
        error: `Esta integración requiere plan ${provider.requiresPlan} o superior.`,
      },
    };
  }

  const parsed = provider.configSchema.safeParse(rawConfig || {});
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      status: 400,
      body: {
        success: false,
        error: firstIssue?.message || 'Configuración de integración inválida.',
      },
    };
  }

  const existingRow = await prisma.storeIntegration
    .findUnique({
      where: {
        storeId_providerKey: { storeId: store.id, providerKey: provider.key },
      },
      select: { configJson: true },
    })
    .catch(() => null);

  const existingConfig =
    existingRow?.configJson && typeof existingRow.configJson === 'object'
      ? (existingRow.configJson as Record<string, any>)
      : null;

  let externalLabel = provider.name;
  let configToStore: Record<string, any> =
    parsed.data && typeof parsed.data === 'object'
      ? (parsed.data as Record<string, any>)
      : {};

  if (provider.onConnect) {
    const res = await provider.onConnect({
      prisma,
      storeId: store.id,
      storeSlug: store.username,
      rawConfig: configToStore,
      existingConfig,
    });
    externalLabel = res.externalLabel;
    configToStore = res.configJson;
  }

  const now = new Date();
  const saved = await prisma.storeIntegration.upsert({
    where: {
      storeId_providerKey: { storeId: store.id, providerKey: provider.key },
    },
    create: {
      storeId: store.id,
      providerKey: provider.key,
      isConnected: true,
      externalLabel: externalLabel.slice(0, 120),
      configJson: configToStore,
      connectedAt: now,
    },
    update: {
      isConnected: true,
      externalLabel: externalLabel.slice(0, 120),
      configJson: configToStore,
      connectedAt: now,
    },
  });

  invalidateStoreLookupCache(store.username, ['workspace', 'core']);
  invalidateStoreLookupCache(store.id, ['workspace', 'core']);
  publishStoreInvalidate(store.id, ['workspace', 'core']);

  const publicConfig = provider.toPublicConfig
    ? provider.toPublicConfig(configToStore)
    : sanitizeIntegrationConfigForClient(configToStore);

  return {
    status: 200,
    body: {
      success: true,
      integration: {
        providerKey: saved.providerKey,
        connected: saved.isConnected,
        externalLabel: saved.externalLabel,
        connectedAt: saved.connectedAt?.toISOString() || now.toISOString(),
        publicConfig,
      },
    },
  };
}

export async function disconnectIntegrationForStore(params: {
  prisma: PrismaClient;
  store: StoreActorTarget;
  providerKey: string;
}): Promise<{ status: number; body: Record<string, any> }> {
  const { prisma, store, providerKey } = params;
  registerBuiltInIntegrationProviders();
  const provider = integrationRegistry.get(providerKey);
  if (!provider) {
    return { status: 404, body: { success: false, error: 'Integración no encontrada.' } };
  }
  if (!provider.supportsDisconnect) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Esta integración se administra directamente desde su panel dedicado.',
      },
    };
  }

  await prisma.storeIntegration.deleteMany({
    where: {
      storeId: store.id,
      providerKey: provider.key,
    },
  });

  invalidateStoreLookupCache(store.username, ['workspace', 'core']);
  invalidateStoreLookupCache(store.id, ['workspace', 'core']);
  publishStoreInvalidate(store.id, ['workspace', 'core']);

  return { status: 200, body: { success: true } };
}

export async function testIntegrationForStore(params: {
  prisma: PrismaClient;
  store: StoreActorTarget;
  providerKey: string;
}): Promise<{ status: number; body: Record<string, any> }> {
  const { prisma, store, providerKey } = params;
  registerBuiltInIntegrationProviders();
  const provider = integrationRegistry.get(providerKey);
  if (!provider) {
    return { status: 404, body: { success: false, error: 'Integración no encontrada.' } };
  }
  if (!provider.supportsTest || !provider.onTest) {
    return {
      status: 400,
      body: { success: false, error: 'Este proveedor no admite pruebas directas de conexión.' },
    };
  }

  const row = await prisma.storeIntegration.findUnique({
    where: {
      storeId_providerKey: { storeId: store.id, providerKey: provider.key },
    },
    select: { isConnected: true, configJson: true },
  });
  if (!row?.isConnected || !row.configJson || typeof row.configJson !== 'object') {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Primero conecta y guarda la configuración de esta integración.',
      },
    };
  }

  const result = await provider.onTest({
    prisma,
    storeId: store.id,
    storeSlug: store.username,
    configJson: row.configJson as Record<string, any>,
  });

  return {
    status: result.ok ? 200 : 422,
    body: {
      success: result.ok,
      ...result,
    },
  };
}

export async function listStoreModulesWithSettings(params: {
  prisma: PrismaClient;
  storeId: string;
}) {
  const { prisma, storeId } = params;
  const modulesRes = await moduleRegistry.listModulesForStore(prisma, storeId);
  const allDescriptors = [...modulesRes.activeModules, ...modulesRes.inactiveModules];
  return {
    planKey: modulesRes.planSnapshot.planKey,
    modules: allDescriptors.map((d) => {
      const mod = moduleRegistry.getModule(d.key);
      return {
        key: d.key,
        name: d.name,
        description: d.description,
        version: d.version,
        category: d.category || 'core',
        toggleable: d.toggleable !== false,
        requiresPlan: d.requiresPlan ?? null,
        enabled: d.enabled,
        reason: d.activationReason,
        settings: d.settings || mod?.defaultSettings || {},
      };
    }),
  };
}

export async function updateStoreModuleConfigForStore(params: {
  prisma: PrismaClient;
  store: StoreActorTarget;
  moduleKey: string;
  rawBody: unknown;
}): Promise<{ status: number; body: Record<string, any> }> {
  const { prisma, store, moduleKey, rawBody } = params;
  const cleanKey = String(moduleKey || '').trim().toLowerCase();
  const mod = moduleRegistry.getModule(cleanKey);
  if (!mod) {
    return { status: 404, body: { success: false, error: 'Módulo no encontrado.' } };
  }

  const parsedBody = moduleConfigUpdateSchema.safeParse(rawBody || {});
  if (!parsedBody.success) {
    return { status: 400, body: { success: false, error: 'Parámetros de módulo inválidos.' } };
  }

  const { enabled, settings } = parsedBody.data;
  if (enabled !== undefined && mod.toggleable === false) {
    return {
      status: 400,
      body: { success: false, error: `El módulo "${mod.name}" es esencial y no puede desactivarse.` },
    };
  }

  const snapshot = await resolveStorePlanSnapshot(prisma, store.id, { skipCache: true });
  if (enabled === true && !isPlanTierSatisfied(snapshot.planKey, mod.requiresPlan)) {
    return {
      status: 403,
      body: {
        success: false,
        error: `El módulo "${mod.name}" requiere plan ${mod.requiresPlan} o superior.`,
      },
    };
  }

  const currentState = snapshot.moduleStates?.[cleanKey];
  const nextEnabled = enabled !== undefined ? enabled : currentState?.enabled ?? true;
  let nextSettings: Record<string, unknown> = {
    ...(mod.defaultSettings || {}),
    ...(currentState?.settings || {}),
  };

  if (settings !== undefined) {
    if (mod.settingsSchema) {
      const validatedSettings = mod.settingsSchema.safeParse(settings);
      if (!validatedSettings.success) {
        return {
          status: 400,
          body: {
            success: false,
            error:
              validatedSettings.error.issues[0]?.message ||
              'Configuración del módulo inválida.',
          },
        };
      }
      nextSettings = validatedSettings.data as Record<string, unknown>;
    } else {
      nextSettings = settings;
    }
  }

  const providerKey = `${MODULE_STATE_PROVIDER_PREFIX}${cleanKey}`;
  await prisma.storeIntegration.upsert({
    where: {
      storeId_providerKey: { storeId: store.id, providerKey },
    },
    create: {
      storeId: store.id,
      providerKey,
      isConnected: nextEnabled,
      externalLabel: mod.name.slice(0, 120),
      configJson: {
        settings: nextSettings as any,
        updatedAt: new Date().toISOString(),
      },
      connectedAt: nextEnabled ? new Date() : null,
    },
    update: {
      isConnected: nextEnabled,
      externalLabel: mod.name.slice(0, 120),
      configJson: {
        settings: nextSettings as any,
        updatedAt: new Date().toISOString(),
      },
      connectedAt: nextEnabled ? new Date() : null,
    },
  });

  invalidateStoreFeatureFlagsCache(store.id);
  invalidateStoreLookupCache(store.username, ['workspace', 'core']);
  invalidateStoreLookupCache(store.id, ['workspace', 'core']);
  publishStoreInvalidate(store.id, ['workspace', 'core']);

  return {
    status: 200,
    body: {
      success: true,
      module: {
        key: cleanKey,
        enabled: nextEnabled,
        settings: nextSettings,
      },
    },
  };
}
