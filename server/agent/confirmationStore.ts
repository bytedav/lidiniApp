import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import {
  createDistributedCache,
  domainEventBus,
  invalidateStoreFeatureFlagsCache,
  moduleRegistry,
  type ModuleActorRole,
  type ModulePermission,
  type ModuleToolResult,
} from '../core';
import { invalidateStoreContextCache } from '../chatbot/storeContext';
import {
  invalidateStoreLookupCache,
  updateStoreProfileForAgent,
} from '../modules/store_settings';
import { togglePromotionActiveStatus } from '../modules/promotions';
import { updateOrderStatusForAgent } from '../modules/orders';
import { updateMiWebAppearanceForAgent, toggleMiWebCategoryVisibilityForAgent } from '../modules/mi_web';
import {
  toggleManualPaymentMethodForAgent,
  toggleShippingZoneStatusForAgent,
  updateMinOrderSettingsForAgent,
} from '../modules/shipping_payments';
import { toggleChatbotSellerOrModeForAgent, setConversationModeForAgent } from '../modules/chatbot';
import { updateCajaSettings } from '../modules/caja';
import type {
  AgentExecutionMode,
  AgentPendingConfirmation,
  AiActionLogRecord,
} from './types';

const CONFIRMATION_TTL_MS = 15 * 60 * 1000;
type PendingConfirmationEntry = AgentPendingConfirmation & {
  actorRole: ModuleActorRole;
  grantedPermissions: ModulePermission[];
  storeUsername?: string;
  expiresAtMs: number;
};
const pendingConfirmations = new Map<string, PendingConfirmationEntry>();
const pendingConfirmationsCache = createDistributedCache<PendingConfirmationEntry>({
  namespace: 'agent_confirmations',
  max: 500,
  ttlMs: CONFIRMATION_TTL_MS,
});
const inMemoryActionLogsByStore = new Map<string, AiActionLogRecord[]>();

function purgeExpiredConfirmations(): void {
  const now = Date.now();
  for (const [id, entry] of pendingConfirmations.entries()) {
    if (entry.expiresAtMs <= now) {
      pendingConfirmations.delete(id);
    }
  }
}

function appendInMemoryActionLog(log: AiActionLogRecord): void {
  const list = inMemoryActionLogsByStore.get(log.storeId) || [];
  list.unshift(log);
  if (list.length > 200) list.length = 200;
  inMemoryActionLogsByStore.set(log.storeId, list);
}

function hasAiActionLogDelegate(prisma: PrismaClient): boolean {
  const repo = (prisma as any)?.aiActionLog;
  return Boolean(
    process.env.DATABASE_URL &&
      repo &&
      typeof repo.create === 'function' &&
      typeof repo.findMany === 'function'
  );
}

function resolveModuleKeyForTool(toolName: string): string {
  for (const mod of moduleRegistry.listAllModules()) {
    if (mod.tools.some((t) => t.name === toolName)) {
      return mod.key;
    }
  }
  return 'unknown';
}

function resolveActorRoleForMode(mode: string): string {
  return mode === 'ventas' ? 'chatbot_agent' : 'owner';
}

export async function recordAiActionLog(
  prisma: PrismaClient,
  input: Omit<AiActionLogRecord, 'id' | 'createdAt'> & { id?: string }
): Promise<AiActionLogRecord> {
  const record: AiActionLogRecord = {
    id: input.id || crypto.randomUUID(),
    storeId: input.storeId,
    userId: input.userId || null,
    actorRole: input.actorRole,
    mode: input.mode,
    moduleKey: input.moduleKey,
    toolName: input.toolName,
    argsJson: input.argsJson || {},
    beforeJson: input.beforeJson ?? null,
    afterJson: input.afterJson ?? null,
    reversible: Boolean(input.reversible),
    status: input.status,
    summary: input.summary ?? null,
    rolledBackAt: input.rolledBackAt ?? null,
    createdAt: new Date().toISOString(),
  };

  if (hasAiActionLogDelegate(prisma)) {
    try {
      const created = await prisma.aiActionLog.create({
        data: {
          id: record.id,
          storeId: record.storeId,
          userId: record.userId,
          mode: record.mode,
          channel: 'panel',
          toolName: record.toolName,
          argsJson: record.argsJson,
          beforeJson: record.beforeJson ?? undefined,
          afterJson: record.afterJson ?? undefined,
          reversible: record.reversible,
          status: record.status,
          summary: record.summary ?? '',
          revertedAt: record.rolledBackAt ? new Date(record.rolledBackAt) : undefined,
        },
      });
      if (created?.id) {
        record.id = String(created.id);
        record.createdAt = created.createdAt
          ? new Date(created.createdAt).toISOString()
          : record.createdAt;
      }
    } catch (err) {
      console.warn('[Agent] No se pudo persistir ai_action_logs en BD (usando memoria):', err);
    }
  }

  appendInMemoryActionLog(record);
  return record;
}

export async function listAiActionLogsForStore(
  prisma: PrismaClient,
  storeId: string,
  limit = 40
): Promise<AiActionLogRecord[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  if (hasAiActionLogDelegate(prisma)) {
    try {
      const rows = await prisma.aiActionLog.findMany({
        where: { storeId },
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      });
      return rows.map((r) => ({
        id: String(r.id),
        storeId: String(r.storeId),
        userId: r.userId ? String(r.userId) : null,
        actorRole: resolveActorRoleForMode(r.mode),
        mode: (r.mode === 'ventas' ? 'ventas' : 'administracion') as AgentExecutionMode,
        moduleKey: resolveModuleKeyForTool(r.toolName),
        toolName: String(r.toolName),
        argsJson: (r.argsJson || {}) as Record<string, any>,
        beforeJson: (r.beforeJson || null) as Record<string, any> | null,
        afterJson: (r.afterJson || null) as Record<string, any> | null,
        reversible: Boolean(r.reversible),
        status: r.status as AiActionLogRecord['status'],
        summary: r.summary ? String(r.summary) : null,
        rolledBackAt: r.revertedAt ? new Date(r.revertedAt).toISOString() : null,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
      }));
    } catch {
      // fallback a memoria
    }
  }
  return (inMemoryActionLogsByStore.get(storeId) || []).slice(0, safeLimit);
}

/**
 * Captura estado previo (`beforeJson`) y genera una vista previa segura antes de
 * mutar el estado del comercio.
 */
export async function buildToolImpactPreview(params: {
  prisma: PrismaClient;
  storeId: string;
  storeUsername?: string;
  userId?: string;
  actorRole: ModuleActorRole;
  actorLabel: string;
  grantedPermissions: ModulePermission[];
  moduleKey: string;
  toolName: string;
  args: Record<string, any>;
}): Promise<{
  previewSummary: string;
  previewData?: unknown;
  beforeJson: Record<string, any> | null;
  reversible: boolean;
}> {
  const {
    prisma,
    storeId,
    storeUsername,
    userId,
    actorRole,
    actorLabel,
    grantedPermissions,
    toolName,
    args,
  } = params;

  const execRead = (readToolName: string, readArgs: Record<string, any> = {}) =>
    moduleRegistry.executeToolForStore({
      prisma,
      storeId,
      storeUsername,
      userId,
      actorRole,
      actorLabel,
      grantedPermissions,
      toolName: readToolName,
      args: readArgs,
    });

  try {
    if (toolName === 'catalog_update_prices_percent') {
      const dryRes = await execRead('catalog_update_prices_percent', {
        ...args,
        dryRun: true,
      });
      const changes = Array.isArray((dryRes.data as any)?.changes)
        ? (dryRes.data as any).changes
        : [];
      return {
        previewSummary:
          dryRes.summary ||
          `Se actualizarían los precios de ${changes.length} producto(s) (${args.percentDelta > 0 ? '+' : ''}${args.percentDelta}%).`,
        previewData: dryRes.data,
        beforeJson: {
          kind: 'catalog_prices',
          changes: changes.map((c: any) => ({
            id: String(c.id),
            name: String(c.name || ''),
            oldPrice: Number(c.oldPrice),
            newPrice: Number(c.newPrice),
          })),
        },
        reversible: changes.length > 0,
      };
    }

    if (toolName === 'catalog_set_product_status_or_stock') {
      const listRes = await execRead('catalog_list_products', {
        search: args.productName || undefined,
        limit: 100,
      });
      const items: any[] = Array.isArray(listRes.data) ? listRes.data : [];
      const found =
        items.find((p) => p.id === args.productId) ||
        items.find(
          (p) =>
            args.productName &&
            String(p.name || '').toLowerCase() === String(args.productName).toLowerCase()
        ) ||
        items[0] ||
        null;

      const beforeJson = found
        ? {
            kind: 'catalog_product_status',
            productId: String(found.id),
            name: String(found.name),
            isAvailable: Boolean(found.isAvailable),
            stockQuantity: typeof found.stockQuantity === 'number' ? found.stockQuantity : null,
          }
        : null;

      return {
        previewSummary: found
          ? `Se modificará "${found.name}" (${typeof args.isAvailable === 'boolean' ? `disponible=${args.isAvailable}` : ''}${typeof args.stockQuantity === 'number' ? ` stock=${args.stockQuantity}` : ''}).`
          : `Se actualizará el producto indicado en catálogo.`,
        previewData: found,
        beforeJson,
        reversible: Boolean(beforeJson),
      };
    }

    if (toolName === 'promotions_toggle_status') {
      const listRes = await execRead('promotions_list', { onlyActive: false });
      const promos: any[] = Array.isArray(listRes.data) ? listRes.data : [];
      const found =
        promos.find((p) => p.id === args.promoId) ||
        promos.find(
          (p) =>
            args.promoName &&
            String(p.name || '').toLowerCase().includes(String(args.promoName).toLowerCase())
        ) ||
        null;
      const beforeJson = found
        ? {
            kind: 'promotion_toggle',
            promoId: String(found.id),
            name: String(found.name),
            isActive: Boolean(found.isActive),
          }
        : null;
      return {
        previewSummary: found
          ? `La promoción "${found.name}" pasará a estar ${args.isActive ? 'ACTIVA' : 'DESACTIVADA'}.`
          : `Se cambiará el estado de la promoción a ${args.isActive ? 'activa' : 'desactivada'}.`,
        previewData: found,
        beforeJson,
        reversible: Boolean(beforeJson),
      };
    }

    if (toolName === 'orders_update_status') {
      const detailRes = await execRead('orders_get_detail', {
        orderIdentifier: args.orderIdentifier,
      });
      const ord: any = detailRes.success ? detailRes.data : null;
      const beforeJson = ord
        ? {
            kind: 'order_status',
            orderId: String(ord.id),
            orderNumber: String(ord.orderNumber || ord.id),
            status: String(ord.status),
            workflowStage: String(ord.workflowStage || ''),
          }
        : null;
      return {
        previewSummary: ord
          ? `Pedido #${ord.orderNumber || ord.id} cambiará de "${ord.status}" a "${args.status || args.workflowStage}".`
          : `Pedido "${args.orderIdentifier}" cambiará a "${args.status || args.workflowStage}".`,
        previewData: ord,
        beforeJson,
        reversible: Boolean(beforeJson),
      };
    }

    if (toolName === 'mi_web_update_settings') {
      const webRes = await execRead('mi_web_get_status');
      const sf: any = (webRes.data as any)?.storefront || null;
      const beforeJson = sf
        ? {
            kind: 'mi_web_settings',
            primaryColor: sf.primaryColor,
            isDarkMode: Boolean(sf.isDarkMode),
            hideDecimals: Boolean(sf.hideDecimals),
            highlightMessage: sf.highlightMessage ?? '',
            isDisabled: Boolean(sf.isDisabled),
            disabledReason: sf.disabledReason ?? '',
          }
        : null;
      return {
        previewSummary: `Se actualizarán ajustes de Mi Web: ${Object.keys(args).join(', ')}.`,
        previewData: sf,
        beforeJson,
        reversible: Boolean(beforeJson),
      };
    }

    if (toolName === 'mi_web_toggle_category_visibility' && typeof (prisma as any)?.category?.findFirst === 'function') {
      const cat = await (prisma as any).category
        .findFirst({
          where: {
            storeId,
            OR: [
              { id: String(args.categoryIdentifier || '') },
              { name: { equals: String(args.categoryIdentifier || ''), mode: 'insensitive' } },
            ],
          },
          select: { id: true, name: true, isVisible: true },
        })
        .catch(() => null);
      const beforeJson = cat
        ? {
            kind: 'category_visibility',
            categoryId: String(cat.id),
            name: String(cat.name),
            isVisible: Boolean(cat.isVisible),
          }
        : null;
      return {
        previewSummary: `Categoría "${cat?.name || args.categoryIdentifier}" pasará a ${args.isVisible ? 'VISIBLE' : 'OCULTA'} en Mi Web.`,
        previewData: cat,
        beforeJson,
        reversible: Boolean(beforeJson),
      };
    }

    if (toolName === 'store_settings_update_profile') {
      const profRes = await execRead('store_settings_get_summary');
      const p: any = profRes.data || null;
      const beforeJson = p
        ? {
            kind: 'store_profile',
            businessName: p.businessName,
            description: p.description,
            category: p.category,
            whatsappNumber: p.whatsappNumber,
            address: p.address,
            highlightMessage: p.highlightMessage,
            primaryColor: p.primaryColor,
            isDarkMode: p.isDarkMode,
            hideDecimals: p.hideDecimals,
          }
        : null;
      return {
        previewSummary: `Se actualizará el perfil de la tienda (${Object.keys(args).join(', ')}).`,
        previewData: p,
        beforeJson,
        reversible: Boolean(beforeJson),
      };
    }

    if (
      toolName === 'shipping_toggle_zone' ||
      toolName === 'payments_toggle_manual_method' ||
      toolName === 'shipping_update_min_order'
    ) {
      const spRes = await execRead('shipping_payments_get_summary');
      const data: any = spRes.data || null;
      if (toolName === 'shipping_toggle_zone') {
        const zone = (data?.shippingZones || []).find(
          (z: any) =>
            z.id === args.zoneIdentifier ||
            String(z.name || '').toLowerCase() === String(args.zoneIdentifier || '').toLowerCase()
        );
        const beforeJson = zone
          ? {
              kind: 'shipping_zone',
              zoneId: String(zone.id),
              name: String(zone.name),
              isActive: Boolean(zone.isActive),
            }
          : null;
        return {
          previewSummary: `Zona de envío "${zone?.name || args.zoneIdentifier}" pasará a ${args.isActive ? 'ACTIVA' : 'DESACTIVADA'}.`,
          previewData: zone,
          beforeJson,
          reversible: Boolean(beforeJson),
        };
      }
      if (toolName === 'payments_toggle_manual_method') {
        const method = (data?.payments?.manualMethods || []).find(
          (m: any) =>
            m.id === args.methodIdentifier ||
            String(m.name || '').toLowerCase() === String(args.methodIdentifier || '').toLowerCase()
        );
        const beforeJson = method
          ? {
              kind: 'manual_payment_method',
              methodId: String(method.id),
              name: String(method.name),
              isActive: Boolean(method.isActive),
            }
          : null;
        return {
          previewSummary: `Método de pago "${method?.name || args.methodIdentifier}" pasará a ${args.isActive ? 'ACTIVO' : 'DESACTIVADO'}.`,
          previewData: method,
          beforeJson,
          reversible: Boolean(beforeJson),
        };
      }
      const beforeJson = data?.minOrder
        ? {
            kind: 'store_min_order',
            general: Number(data.minOrder.general ?? 0),
            pickup: data.minOrder.pickup ?? null,
            delivery: data.minOrder.delivery ?? null,
          }
        : null;
      return {
        previewSummary: `Se actualizarán montos mínimos de pedido (${JSON.stringify(args)}).`,
        previewData: data?.minOrder,
        beforeJson,
        reversible: Boolean(beforeJson),
      };
    }

    if (toolName === 'payments_send_order_payment_link') {
      const [detailRes, spRes] = await Promise.all([
        execRead('orders_get_detail', { orderIdentifier: args.orderIdentifier }),
        execRead('shipping_payments_get_summary'),
      ]);
      const ord: any = detailRes.success ? detailRes.data : null;
      const mpConnected = Boolean((spRes.data as any)?.payments?.mercadoPagoConnected);
      const sendToChatbot = args.sendToChatbot !== false;

      if (!ord) {
        return {
          previewSummary: `Generar link de pago de Mercado Pago para pedido "${args.orderIdentifier}"${sendToChatbot ? ' y enviarlo al cliente por WhatsApp' : ''} (pedido no encontrado en vista previa).`,
          previewData: null,
          beforeJson: null,
          reversible: false,
        };
      }

      const targetAmount =
        ord.paymentCondition === 'parcial' &&
        ord.pendingPaymentAmount != null &&
        Number(ord.pendingPaymentAmount) > 0
          ? Number(ord.pendingPaymentAmount)
          : Number(ord.amount || 0);
      const orderNumLabel = `#${ord.orderNumber || ord.id}`;
      const customerLabel = ord.customerName || ord.customerPhone || 'Cliente';
      const warnings: string[] = [];
      if (!/mercado\s*pago|mercadopago|mercado_pago/i.test(String(ord.paymentMethod || ''))) {
        warnings.push(
          `ATENCIÓN: el método de pago elegido del pedido es "${ord.paymentMethod || 'Sin especificar'}" (no Mercado Pago)`
        );
      }
      if (ord.paymentCondition === 'completo') {
        warnings.push('ATENCIÓN: el pedido ya figura como pago completo');
      }
      if (!mpConnected) {
        warnings.push('ATENCIÓN: Mercado Pago no está conectado en la tienda');
      }

      return {
        previewSummary:
          `Se generará el link de pago de Mercado Pago para el pedido ${orderNumLabel} (${customerLabel}) por S/ ${targetAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` +
          `${sendToChatbot ? ' y se enviará al cliente por el chatbot de WhatsApp' : ''}.` +
          (warnings.length > 0 ? ` [${warnings.join('; ')}]` : ''),
        previewData: {
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          customerName: ord.customerName || null,
          customerPhone: ord.customerPhone || null,
          amount: targetAmount,
          paymentCondition: ord.paymentCondition,
          mercadoPagoConnected: mpConnected,
          sendToChatbot,
        },
        beforeJson: null,
        reversible: false,
      };
    }

    if (toolName === 'caja_update_settings') {
      const cajaRes = await execRead('caja_get_settings');
      const prev: any = cajaRes.data || null;
      const beforeJson = prev
        ? {
            kind: 'caja_settings',
            cajaAskName: Boolean(prev.cajaAskName),
            cajaAskEmail: Boolean(prev.cajaAskEmail),
            cajaAskNote: Boolean(prev.cajaAskNote),
          }
        : null;
      return {
        previewSummary: `Se actualizarán los campos de Caja POS (${Object.keys(args).join(', ')}).`,
        previewData: prev,
        beforeJson,
        reversible: Boolean(beforeJson),
      };
    }

    if (toolName === 'chatbot_toggle_seller_or_bot') {
      const botRes = await execRead('chatbot_get_status');
      const prev: any = botRes.data || null;
      const beforeJson = prev
        ? {
            kind: 'chatbot_toggle',
            isEnabled: Boolean(prev.isEnabled),
            sellerActive: Boolean(prev.sellerActive),
            channels: prev.channels || undefined,
          }
        : null;
      return {
        previewSummary: `Se modificarán interruptores del chatbot/vendedor IA (${Object.keys(args).join(', ')}).`,
        previewData: prev,
        beforeJson,
        reversible: Boolean(beforeJson),
      };
    }
  } catch (err) {
    console.warn(`[Agent] Error construyendo preview de "${toolName}":`, err);
  }

  return {
    previewSummary: `Confirmar ejecución de "${toolName}" con parámetros ${JSON.stringify(args)}.`,
    beforeJson: null,
    reversible: false,
  };
}

export async function createPendingConfirmation(params: {
  prisma: PrismaClient;
  storeId: string;
  storeUsername?: string;
  userId: string;
  actorRole: ModuleActorRole;
  actorLabel: string;
  grantedPermissions: ModulePermission[];
  moduleKey: string;
  toolName: string;
  args: Record<string, any>;
}): Promise<AgentPendingConfirmation> {
  purgeExpiredConfirmations();

  const preview = await buildToolImpactPreview(params);
  const createdAt = new Date();
  const expiresAtMs = createdAt.getTime() + CONFIRMATION_TTL_MS;
  const confirmationId = crypto.randomUUID();

  const publicEntry: AgentPendingConfirmation = {
    confirmationId,
    storeId: params.storeId,
    userId: params.userId,
    actorLabel: params.actorLabel,
    toolName: params.toolName,
    moduleKey: params.moduleKey,
    args: params.args,
    previewSummary: preview.previewSummary,
    ...(preview.previewData !== undefined ? { previewData: preview.previewData } : {}),
    beforeJson: preview.beforeJson,
    reversible: preview.reversible,
    createdAt: createdAt.toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
  };

  const fullEntry: PendingConfirmationEntry = {
    ...publicEntry,
    actorRole: params.actorRole,
    grantedPermissions: [...params.grantedPermissions],
    storeUsername: params.storeUsername,
    expiresAtMs,
  };
  pendingConfirmations.set(confirmationId, fullEntry);
  await pendingConfirmationsCache.set(confirmationId, fullEntry, CONFIRMATION_TTL_MS);

  return publicEntry;
}

export async function confirmAndExecutePendingAction(params: {
  prisma: PrismaClient;
  storeId: string;
  userId: string;
  confirmationId: string;
  approve: boolean;
}): Promise<{
  ok: boolean;
  cancelled?: boolean;
  result?: ModuleToolResult;
  actionLog?: AiActionLogRecord;
  error?: string;
}> {
  purgeExpiredConfirmations();
  const entry =
    pendingConfirmations.get(params.confirmationId) ||
    (await pendingConfirmationsCache.get(params.confirmationId));
  if (!entry || entry.expiresAtMs <= Date.now()) {
    return {
      ok: false,
      error: 'Confirmación no encontrada o expirada.',
    };
  }
  if (entry.storeId !== params.storeId) {
    return {
      ok: false,
      error: 'No tienes permiso sobre esta confirmación.',
    };
  }

  pendingConfirmations.delete(params.confirmationId);
  await pendingConfirmationsCache.delete(params.confirmationId);

  if (!params.approve) {
    return {
      ok: true,
      cancelled: true,
    };
  }

  const execArgs =
    entry.toolName === 'catalog_update_prices_percent'
      ? { ...entry.args, dryRun: false }
      : entry.args;

  const result = await moduleRegistry.executeToolForStore({
    prisma: params.prisma,
    storeId: entry.storeId,
    storeUsername: entry.storeUsername,
    userId: params.userId,
    actorRole: entry.actorRole,
    actorLabel: entry.actorLabel,
    grantedPermissions: entry.grantedPermissions,
    toolName: entry.toolName,
    args: execArgs,
  });

  const actionLog = await recordAiActionLog(params.prisma, {
    storeId: entry.storeId,
    userId: params.userId,
    actorRole: entry.actorRole,
    mode: 'administracion',
    moduleKey: entry.moduleKey,
    toolName: entry.toolName,
    argsJson: execArgs,
    beforeJson: entry.beforeJson ?? null,
    afterJson:
      result.data && typeof result.data === 'object'
        ? (result.data as Record<string, any>)
        : { summary: result.summary },
    reversible: Boolean(result.success && entry.reversible && entry.beforeJson),
    status: result.success ? 'executed' : 'failed',
    summary: result.summary,
  });

  if (result.success) {
    invalidateStoreContextCache(entry.storeId);
    invalidateStoreLookupCache(entry.storeId);
    invalidateStoreFeatureFlagsCache(entry.storeId);
  }

  return {
    ok: result.success,
    result,
    actionLog,
    ...(!result.success ? { error: result.error || result.summary } : {}),
  };
}

export async function rollbackAiActionLog(params: {
  prisma: PrismaClient;
  storeId: string;
  userId: string;
  actorLabel: string;
  logId: string;
}): Promise<{
  ok: boolean;
  summary: string;
  log?: AiActionLogRecord;
  error?: string;
}> {
  let targetLog: AiActionLogRecord | undefined;

  if (hasAiActionLogDelegate(params.prisma)) {
    try {
      const row = await params.prisma.aiActionLog.findFirst({
        where: { id: params.logId, storeId: params.storeId },
      });
      if (row) {
        targetLog = {
          id: String(row.id),
          storeId: String(row.storeId),
          userId: row.userId ? String(row.userId) : null,
          actorRole: resolveActorRoleForMode(row.mode),
          mode: (row.mode === 'ventas' ? 'ventas' : 'administracion') as AgentExecutionMode,
          moduleKey: resolveModuleKeyForTool(row.toolName),
          toolName: String(row.toolName),
          argsJson: (row.argsJson || {}) as Record<string, any>,
          beforeJson: (row.beforeJson || null) as Record<string, any> | null,
          afterJson: (row.afterJson || null) as Record<string, any> | null,
          reversible: Boolean(row.reversible),
          status: row.status as AiActionLogRecord['status'],
          summary: row.summary ? String(row.summary) : null,
          rolledBackAt: row.revertedAt ? new Date(row.revertedAt).toISOString() : null,
          createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
        };
      }
    } catch {
      // fallback a memoria
    }
  }

  if (!targetLog) {
    targetLog = (inMemoryActionLogsByStore.get(params.storeId) || []).find(
      (l) => l.id === params.logId
    );
  }

  if (!targetLog) {
    return { ok: false, summary: 'Registro de acción IA no encontrado.', error: 'NOT_FOUND' };
  }
  if (targetLog.status === 'rolled_back') {
    return {
      ok: false,
      summary: 'Esta acción ya fue revertida anteriormente.',
      error: 'ALREADY_ROLLED_BACK',
    };
  }
  if (!targetLog.reversible || !targetLog.beforeJson) {
    return {
      ok: false,
      summary: 'Esta acción no cuenta con snapshot previo reversible.',
      error: 'NOT_REVERSIBLE',
    };
  }

  const before = targetLog.beforeJson;
  let rollbackSummary = '';

  try {
    switch (before.kind) {
      case 'catalog_prices': {
        const changes: Array<{ id: string; name?: string; oldPrice: number; newPrice: number }> =
          Array.isArray(before.changes) ? before.changes : [];
        if (typeof (params.prisma as any)?.product?.update === 'function') {
          for (const ch of changes) {
            await (params.prisma as any).product.update({
              where: { id: ch.id },
              data: { price: ch.oldPrice },
            });
            await domainEventBus.emit(
              'product.price_changed',
              {
                storeId: params.storeId,
                productId: ch.id,
                productName: ch.name,
                oldPrice: ch.newPrice,
                newPrice: ch.oldPrice,
                reason: `rollback:${targetLog.id}`,
                actor: params.actorLabel,
                changedAt: new Date().toISOString(),
              },
              'agent'
            );
          }
        }
        rollbackSummary = `Se restauró el precio original de ${changes.length} producto(s).`;
        break;
      }

      case 'catalog_product_status': {
        if (typeof (params.prisma as any)?.product?.update === 'function') {
          await (params.prisma as any).product.update({
            where: { id: String(before.productId) },
            data: {
              isAvailable: Boolean(before.isAvailable),
              ...(typeof before.stockQuantity === 'number'
                ? { stockQuantity: before.stockQuantity, hasStock: before.stockQuantity > 0 }
                : {}),
            },
          });
          await domainEventBus.emit(
            'product.stock_changed',
            {
              storeId: params.storeId,
              productId: String(before.productId),
              productName: before.name,
              oldStock: null,
              newStock: typeof before.stockQuantity === 'number' ? before.stockQuantity : null,
              source: 'manual',
              actor: params.actorLabel,
              changedAt: new Date().toISOString(),
            },
            'agent'
          );
        }
        rollbackSummary = `Producto "${before.name}" restaurado a estado previo.`;
        break;
      }

      case 'promotion_toggle': {
        await togglePromotionActiveStatus(
          { prisma: params.prisma, invalidateStoreLookupCache },
          {
            storeId: params.storeId,
            promoId: String(before.promoId),
            isActive: Boolean(before.isActive),
            actorLabel: params.actorLabel,
          }
        );
        rollbackSummary = `Promoción "${before.name}" restaurada a ${before.isActive ? 'activa' : 'desactivada'}.`;
        break;
      }

      case 'order_status': {
        await updateOrderStatusForAgent(
          { prisma: params.prisma },
          {
            storeId: params.storeId,
            orderIdentifier: String(before.orderId),
            status: String(before.status),
            workflowStage: before.workflowStage ? String(before.workflowStage) : undefined,
            actorLabel: params.actorLabel,
          }
        );
        rollbackSummary = `Pedido #${before.orderNumber} restaurado a "${before.status}".`;
        break;
      }

      case 'mi_web_settings': {
        await updateMiWebAppearanceForAgent(
          { prisma: params.prisma, invalidateStoreLookupCache },
          {
            storeId: params.storeId,
            primaryColor: before.primaryColor,
            isDarkMode: before.isDarkMode,
            hideDecimals: before.hideDecimals,
            highlightMessage: before.highlightMessage,
            isDisabled: before.isDisabled,
            disabledReason: before.disabledReason,
          }
        );
        rollbackSummary = 'Ajustes visuales/publicación de Mi Web restaurados.';
        break;
      }

      case 'category_visibility': {
        await toggleMiWebCategoryVisibilityForAgent(
          { prisma: params.prisma, invalidateStoreLookupCache },
          {
            storeId: params.storeId,
            categoryIdentifier: String(before.categoryId),
            isVisible: Boolean(before.isVisible),
          }
        );
        rollbackSummary = `Visibilidad de categoría "${before.name}" restaurada.`;
        break;
      }

      case 'store_profile': {
        await updateStoreProfileForAgent(params.prisma, params.storeId, {
          businessName: before.businessName,
          description: before.description,
          category: before.category,
          whatsappNumber: before.whatsappNumber,
          address: before.address,
          highlightMessage: before.highlightMessage,
          primaryColor: before.primaryColor,
          isDarkMode: before.isDarkMode,
          hideDecimals: before.hideDecimals,
        });
        rollbackSummary = 'Perfil de tienda restaurado a su estado anterior.';
        break;
      }

      case 'shipping_zone': {
        await toggleShippingZoneStatusForAgent(
          { prisma: params.prisma },
          {
            storeId: params.storeId,
            zoneIdentifier: String(before.zoneId),
            isActive: Boolean(before.isActive),
          }
        );
        rollbackSummary = `Zona de envío "${before.name}" restaurada.`;
        break;
      }

      case 'manual_payment_method': {
        await toggleManualPaymentMethodForAgent(
          { prisma: params.prisma },
          {
            storeId: params.storeId,
            methodIdentifier: String(before.methodId),
            isActive: Boolean(before.isActive),
          }
        );
        rollbackSummary = `Método de pago "${before.name}" restaurado.`;
        break;
      }

      case 'store_min_order': {
        await updateMinOrderSettingsForAgent(
          { prisma: params.prisma },
          {
            storeId: params.storeId,
            general: typeof before.general === 'number' ? before.general : undefined,
            pickup: typeof before.pickup === 'number' ? before.pickup : undefined,
            delivery: typeof before.delivery === 'number' ? before.delivery : undefined,
          }
        );
        rollbackSummary = 'Montos mínimos de pedido restaurados.';
        break;
      }

      case 'caja_settings': {
        await updateCajaSettings(params.prisma, params.storeId, {
          cajaAskName: Boolean(before.cajaAskName),
          cajaAskEmail: Boolean(before.cajaAskEmail),
          cajaAskNote: Boolean(before.cajaAskNote),
        });
        rollbackSummary = 'Configuración de Caja POS restaurada.';
        break;
      }

      case 'chatbot_toggle': {
        await toggleChatbotSellerOrModeForAgent(params.prisma, {
          storeId: params.storeId,
          isEnabled: Boolean(before.isEnabled),
          sellerActive: Boolean(before.sellerActive),
          channels: before.channels,
          actor: params.actorLabel,
        });
        rollbackSummary = 'Interruptores del Chatbot / Vendedor IA restaurados.';
        break;
      }

      case 'conversation_mode': {
        await setConversationModeForAgent(params.prisma, {
          storeId: params.storeId,
          conversationIdentifier: String(before.conversationId),
          mode: before.mode === 'PERSONAL' ? 'PERSONAL' : 'IA',
        });
        rollbackSummary = `Modo de conversación restaurado a ${before.mode}.`;
        break;
      }

      default:
        return {
          ok: false,
          summary: `Tipo de snapshot "${String(before.kind)}" no soportado para rollback automático.`,
          error: 'UNSUPPORTED_ROLLBACK_KIND',
        };
    }

    const rolledBackAt = new Date();
    targetLog.status = 'rolled_back';
    targetLog.rolledBackAt = rolledBackAt.toISOString();

    if (hasAiActionLogDelegate(params.prisma)) {
      await params.prisma.aiActionLog
        .update({
          where: { id: targetLog.id },
          data: { status: 'rolled_back', revertedAt: rolledBackAt },
        })
        .catch(() => {});
    }

    const memList = inMemoryActionLogsByStore.get(params.storeId) || [];
    const idx = memList.findIndex((l) => l.id === targetLog!.id);
    if (idx >= 0) {
      memList[idx] = { ...targetLog };
    }

    invalidateStoreContextCache(params.storeId);
    invalidateStoreLookupCache(params.storeId);
    invalidateStoreFeatureFlagsCache(params.storeId);

    return {
      ok: true,
      summary: rollbackSummary,
      log: targetLog,
    };
  } catch (err: any) {
    return {
      ok: false,
      summary: `Error al revertir la acción: ${err?.message || 'Error interno'}`,
      error: err?.message || 'ROLLBACK_FAILED',
    };
  }
}
