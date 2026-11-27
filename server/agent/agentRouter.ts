import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { type ModulePermission } from '../core';
import {
  confirmAndExecutePendingAction,
  listAiActionLogsForStore,
  rollbackAiActionLog,
} from './confirmationStore';
import { searchPlatformHelp } from './platformHelp';
import { runPlatformAgentTurn } from './agentService';
import { buildBridgedToolsForStoreMode } from './toolBridge';

const agentChatBodySchema = z.object({
  mode: z.enum(['ventas', 'administracion']).default('administracion'),
  message: z.string().trim().min(1).max(4000),
  storeId: z.string().trim().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string(),
      })
    )
    .max(20)
    .optional(),
});

const agentConfirmBodySchema = z.object({
  confirmationId: z.string().trim().min(1),
  approve: z.boolean().default(true),
  storeId: z.string().trim().optional(),
});

const OWNER_PERMISSIONS: ModulePermission[] = [
  'store:read',
  'store:write',
  'catalog:read',
  'catalog:write',
  'promotions:read',
  'promotions:write',
  'orders:read',
  'orders:write',
  'caja:operate',
  'crm:read',
  'crm:write',
  'chatbot:read',
  'chatbot:write',
  'mi_web:read',
  'mi_web:write',
  'shipping:read',
  'shipping:write',
  'payments:read',
  'payments:write',
  'reports:read',
  'billing:read',
  'billing:write',
  'media:read',
  'media:write',
  'auth:read',
];

const STAFF_READONLY_PERMISSIONS: ModulePermission[] = [
  'store:read',
  'catalog:read',
  'promotions:read',
  'orders:read',
  'shipping:read',
  'chatbot:read',
  'crm:read',
  'mi_web:read',
  'reports:read',
  'auth:read',
];

export interface AgentRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (
    req: express.Request,
    res: express.Response
  ) => Promise<{
    authenticated: boolean;
    user: { id?: string; email?: string; role?: string } | null;
    dbUser?: { id: string; email: string; role: string; isActive: boolean } | null;
    isAdmin: boolean;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  }>;
  isStoreOwnerOrAdmin: (
    auth: {
      isAdmin?: boolean;
      user?: { id?: string } | null;
      dbUser?: { id?: string } | null;
      memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
    },
    ownerUserId?: string | null,
    storeId?: string | null
  ) => boolean;
  isStoreManagerOrAdmin?: (
    auth: {
      isAdmin?: boolean;
      user?: { id?: string } | null;
      dbUser?: { id?: string } | null;
      memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
    },
    ownerUserId?: string | null,
    storeId?: string | null
  ) => boolean;
  isStoreAdminSuspended: (store: {
    isDisabled?: boolean | null;
    disabledReason?: string | null;
    suspensionReason?: string | null;
  }) => boolean;
}

export function createAgentRouter(deps: AgentRouterDeps) {
  const router = express.Router();
  const requireAgentManager = deps.isStoreManagerOrAdmin || deps.isStoreOwnerOrAdmin;

  async function resolveOwnerStore(
    req: express.Request,
    res: express.Response,
    requestedStoreId?: string,
    options: { requireManager?: boolean } = {}
  ) {
    const cleanRequestedId = String(
      requestedStoreId || req.query.storeId || req.body?.storeId || ''
    ).trim();

    const [auth, prefetchedStore] = await Promise.all([
      deps.getVerifiedAuth(req, res),
      cleanRequestedId
        ? deps.prisma.store.findUnique({
            where: { id: cleanRequestedId },
            select: {
              id: true,
              userId: true,
              email: true,
              username: true,
              businessName: true,
              isDisabled: true,
              disabledReason: true,
              suspensionReason: true,
            },
          })
        : Promise.resolve(null),
    ]);

    const userId = String(auth?.dbUser?.id || auth?.user?.id || '').trim();
    const userEmail = String(auth?.dbUser?.email || auth?.user?.email || '').trim();
    if (!auth?.authenticated || !userId) {
      res.status(401).json({ ok: false, error: 'No autenticado o sesión expirada.' });
      return null;
    }

    const memberStoreIds = Object.keys(auth.memberStoreRoles || {}).filter(Boolean);
    const store = cleanRequestedId
      ? prefetchedStore
      : (await deps.prisma.store.findFirst({
          where: {
            deletedAt: null,
            OR: [
              { userId },
              ...(userEmail ? [{ email: { equals: userEmail, mode: 'insensitive' as const } }] : []),
            ],
          },
          select: {
            id: true,
            userId: true,
            email: true,
            username: true,
            businessName: true,
            isDisabled: true,
            disabledReason: true,
            suspensionReason: true,
          },
        })) ||
        (memberStoreIds.length > 0
          ? await deps.prisma.store.findFirst({
              where: {
                deletedAt: null,
                id: { in: memberStoreIds },
              },
              select: {
                id: true,
                userId: true,
                email: true,
                username: true,
                businessName: true,
                isDisabled: true,
                disabledReason: true,
                suspensionReason: true,
              },
            })
          : null);

    if (!store) {
      res.status(404).json({ ok: false, error: 'Tienda no encontrada.' });
      return null;
    }

    const canManageStore = requireAgentManager(auth, store.userId, store.id);
    const allowed = options.requireManager
      ? canManageStore
      : deps.isStoreOwnerOrAdmin(auth, store.userId, store.id);
    if (!allowed) {
      res.status(403).json({
        ok: false,
        error: options.requireManager
          ? 'Acceso denegado: Solo propietarios o administradores pueden ejecutar acciones administrativas del agente.'
          : 'No autorizado para operar el agente de esta tienda.',
      });
      return null;
    }

    if (!auth.isAdmin && deps.isStoreAdminSuspended(store)) {
      res.status(403).json({ ok: false, error: 'La tienda se encuentra suspendida administrativamente.' });
      return null;
    }

    const isSuperAdmin = Boolean(auth.isAdmin);
    const isRestrictedUser = !canManageStore;

    return {
      auth: { userId, email: userEmail },
      store,
      isSuperAdmin,
      isRestrictedUser,
      grantedPermissions: isSuperAdmin
        ? ([...OWNER_PERMISSIONS, 'admin:all'] as ModulePermission[])
        : canManageStore
          ? OWNER_PERMISSIONS
          : STAFF_READONLY_PERMISSIONS,
    };
  }

  // Lista módulos activos y catálogo dinámico de tools disponibles para la tienda
  router.get('/catalog', async (req, res) => {
    try {
      const ctx = await resolveOwnerStore(req, res);
      if (!ctx) return;
      const modeParam = req.query.mode === 'ventas' ? 'ventas' : 'administracion';
      const bridged = await buildBridgedToolsForStoreMode({
        prisma: deps.prisma,
        storeId: ctx.store.id,
        mode: modeParam,
        grantedPermissions: ctx.grantedPermissions,
      });
      return res.json({
        ok: true,
        storeId: ctx.store.id,
        mode: modeParam,
        tools: bridged.manifestEntries,
        hasHelpTool: bridged.allowedToolNames.has('platform_help_search'),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Error cargando catálogo del agente.' });
    }
  });

  // Consulta ayuda interna basada en docs/PLATAFORMA_MAPA.md + módulos activos de la tienda
  router.get('/help', async (req, res) => {
    try {
      const ctx = await resolveOwnerStore(req, res);
      if (!ctx) return;
      const query = String(req.query.q || '').trim();
      const moduleKey = req.query.moduleKey ? String(req.query.moduleKey).trim() : undefined;
      const help = await searchPlatformHelp({
        prisma: deps.prisma,
        storeId: ctx.store.id,
        query,
        moduleKey,
      });
      return res.json({ ok: true, help });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Error consultando ayuda.' });
    }
  });

  // Ejecuta turno conversacional del agente (modo administracion o simulación controlada de ventas)
  router.post('/chat', async (req, res) => {
    const parsed = agentChatBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    try {
      const ctx = await resolveOwnerStore(req, res, parsed.data.storeId);
      if (!ctx) return;

      if (parsed.data.mode === 'administracion' && ctx.isRestrictedUser) {
        return res.status(403).json({
          ok: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden usar el agente en modo administración.',
        });
      }

      const result = await runPlatformAgentTurn({
        prisma: deps.prisma,
        storeId: ctx.store.id,
        storeUsername: ctx.store.username,
        userId: ctx.auth.userId,
        actorRole: ctx.isSuperAdmin ? 'admin' : 'owner',
        actorLabel: ctx.auth.email || ctx.auth.userId,
        grantedPermissions: ctx.grantedPermissions,
        mode: parsed.data.mode,
        message: parsed.data.message,
        history: parsed.data.history,
      });

      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Error ejecutando agente.' });
    }
  });

  // Confirma o cancela una mutación pendiente generada en modo administracion
  router.post('/confirm', async (req, res) => {
    const parsed = agentConfirmBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    try {
      const ctx = await resolveOwnerStore(req, res, parsed.data.storeId, { requireManager: true });
      if (!ctx) return;

      const outcome = await confirmAndExecutePendingAction({
        prisma: deps.prisma,
        storeId: ctx.store.id,
        userId: ctx.auth.userId,
        confirmationId: parsed.data.confirmationId,
        approve: parsed.data.approve,
      });

      if (!outcome.ok) {
        return res.status(400).json({ ok: false, error: outcome.error });
      }
      return res.json(outcome);
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Error confirmando acción.' });
    }
  });

  // Revierte una acción ejecutada y registrada en ai_action_logs
  router.post('/rollback/:logId', async (req, res) => {
    try {
      const ctx = await resolveOwnerStore(req, res, undefined, { requireManager: true });
      if (!ctx) return;

      const logId = String(req.params.logId || '').trim();
      if (!logId) {
        return res.status(400).json({ ok: false, error: 'logId requerido.' });
      }

      const outcome = await rollbackAiActionLog({
        prisma: deps.prisma,
        storeId: ctx.store.id,
        userId: ctx.auth.userId,
        actorLabel: ctx.auth.email || ctx.auth.userId,
        logId,
      });

      if (!outcome.ok) {
        return res.status(400).json(outcome);
      }
      return res.json(outcome);
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Error revirtiendo acción.' });
    }
  });

  // Lista historial reciente de acciones ejecutadas por el agente IA en la tienda
  router.get('/logs', async (req, res) => {
    try {
      const ctx = await resolveOwnerStore(req, res, undefined, { requireManager: true });
      if (!ctx) return;

      const limit = Number(req.query.limit) || 40;
      const logs = await listAiActionLogsForStore(deps.prisma, ctx.store.id, limit);
      return res.json({ ok: true, logs });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Error listando logs.' });
    }
  });

  return router;
}
