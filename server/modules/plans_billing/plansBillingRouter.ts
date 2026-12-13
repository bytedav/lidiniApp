import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { sendWithConditionalEtag } from '../../core';
import {
  cancelSubscriptionToFreePlan,
  createBalanceTransaction,
  getStoreBalanceAndTransactions,
  listActivePlans,
  payPlanWithBalance,
  syncStoreProductLimits,
} from './plansBillingService';
import {
  createBalanceTransactionRequestSchema,
  createMercadoPagoSubscriptionSchema,
  payPlanWithBalanceRequestSchema,
  storeSlugActionRequestSchema,
  syncMercadoPagoSubscriptionSchema,
} from './plansBillingSchemas';
import {
  createPlatformMpSubscription,
  getStoreSubscriptionDetails,
  syncPlatformMpSubscriptionForStore,
} from './platformMercadoPagoService';
import { invalidateStoreLookupCache } from '../store_settings';

export interface PlansBillingRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: Request, res: Response) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    dbUser?: { id: string } | null;
    isAdmin: boolean;
    memberStoreRoles?: Record<string, 'Admin' | 'Usuario'>;
  }>;
  getCachedStoreSummary: (slug: string) => Promise<{
    id: string;
    userId: string;
    username: string;
    isDisabled?: boolean;
    disabledReason?: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  isValidPrivateMediaUrl: (url: string) => boolean;
}

export function createPlansBillingRouter(deps: PlansBillingRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    isValidPrivateMediaUrl,
  } = deps;

  const router = express.Router();

  async function resolveStoreAndAuth(
    req: Request,
    res: Response,
    rawSlug: unknown,
    options: { checkSuspension?: boolean; unauthMsg?: string; requireManager?: boolean } = {}
  ) {
    const cleanSlug = String(rawSlug || '').toLowerCase().trim();
    const [auth, store] = await Promise.all([
      getVerifiedAuth(req, res),
      cleanSlug ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
    ]);
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: options.unauthMsg || 'No autenticado' });
      return null;
    }

    if (!cleanSlug) {
      res.status(400).json({ success: false, error: 'Falta storeSlug' });
      return null;
    }

    if (!store) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }
    const checkFn = options.requireManager
      ? isStoreManagerOrAdmin || isStoreOwnerOrAdmin
      : isStoreOwnerOrAdmin;
    if (!checkFn(auth, store.userId, store.id)) {
      res.status(403).json({
        success: false,
        error: options.requireManager
          ? 'Acceso denegado: Solo propietarios o administradores pueden gestionar planes o pagos'
          : 'Acceso denegado',
      });
      return null;
    }
    if (options.checkSuspension && !auth.isAdmin && isStoreAdminSuspended(store)) {
      res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      return null;
    }
    return { store, auth, cleanSlug };
  }

  // API: Lista global de planes vigentes desde PostgreSQL (con cache en memoria de 20s)
  router.get('/api/plans', async (req: Request, res: Response) => {
    try {
      const forceFresh = req.query.fresh === '1';
      const plans = await listActivePlans(prisma, forceFresh);
      return sendWithConditionalEtag(
        req,
        res,
        { success: true, plans },
        {
          cacheControl: forceFresh ? 'no-store' : 'public, max-age=15, stale-while-revalidate=30',
          vary: 'Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/plans:', err);
      return res
        .status(500)
        .json({ success: false, plans: [], error: err?.message || 'Error al obtener planes' });
    }
  });

  // API: Consulta ligera de saldo y últimos 50 movimientos en 1 sola consulta SQL
  router.get('/api/store/:slug/balance', async (req: Request, res: Response) => {
    try {
      const rawSlug = req.params.slug;
      if (!rawSlug) return res.status(400).json({ success: false, error: 'Falta slug' });
      const cleanSlug = String(rawSlug).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');

      const [auth, row] = await Promise.all([
        getVerifiedAuth(req, res),
        getStoreBalanceAndTransactions(prisma, cleanSlug),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }
      if (!row) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      }

      if (!(isStoreManagerOrAdmin || isStoreOwnerOrAdmin)(auth, row.userId, row.storeId)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden consultar el saldo',
        });
      }

      return sendWithConditionalEtag(
        req,
        res,
        {
          success: true,
          storeId: row.storeId,
          balance: row.balance,
          transactions: row.transactions,
        },
        {
          cacheControl: 'private, no-cache',
          vary: 'Authorization, Cookie, Accept-Encoding',
        }
      );
    } catch (err: any) {
      console.error('Error in GET /api/store/:slug/balance:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al obtener saldo' });
    }
  });

  router.post('/api/balance/transactions', async (req: Request, res: Response) => {
    try {
      const parsed = createBalanceTransactionRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Parámetros de transacción inválidos' });
      }

      const { storeSlug, transaction } = parsed.data;
      const cleanSlug = String(storeSlug || '').toLowerCase().trim();
      const validTxParams = Boolean(cleanSlug && transaction && transaction.id && transaction.type);

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        validTxParams ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!validTxParams || !transaction) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!(isStoreManagerOrAdmin || isStoreOwnerOrAdmin)(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden registrar transacciones',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const result = await createBalanceTransaction(prisma, {
        storeId: store.id,
        isAdmin: auth.isAdmin,
        transaction,
        isValidPrivateMediaUrl,
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ success: false, error: result.error });
      }
      return res.json({ success: true, transaction: result.transaction });
    } catch (err: any) {
      console.error('Error in POST /api/balance/transactions:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al registrar transacción' });
    }
  });

  router.post('/api/plans/pay-balance', async (req: Request, res: Response) => {
    try {
      const parsed = payPlanWithBalanceRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Parámetros de pago inválidos' });
      }

      const { storeSlug, amountPEN, planName, billingCycle, txId } = parsed.data;
      const cleanSlug = String(storeSlug || '').toLowerCase().trim();
      const validPlanParams = Boolean(cleanSlug && planName && billingCycle);

      const [auth, store] = await Promise.all([
        getVerifiedAuth(req, res),
        validPlanParams ? getCachedStoreSummary(cleanSlug) : Promise.resolve(null),
      ]);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
      }
      if (!validPlanParams) {
        return res.status(400).json({ success: false, error: 'Faltan parámetros requeridos' });
      }
      if (!store) return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      if (!(isStoreManagerOrAdmin || isStoreOwnerOrAdmin)(auth, store.userId, store.id)) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden activar planes',
        });
      }
      if (!auth.isAdmin && isStoreAdminSuspended(store)) {
        return res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      }

      const isDirectOwner = store.userId === auth.user.id || store.userId === auth.dbUser?.id;
      const verifiedCallerId = isDirectOwner ? auth.dbUser?.id || auth.user.id : store.userId;
      const result = await payPlanWithBalance(prisma, {
        storeId: store.id,
        storeUsername: store.username,
        cleanSlug,
        verifiedCallerId,
        amountPEN,
        planName,
        billingCycle,
        txId,
      });

      if (!result.ok) {
        return res.status(result.statusCode).json({ success: false, error: result.error });
      }
      return res.json({
        success: true,
        newBalance: result.newBalance,
        txId: result.txId,
        expiryDate: result.expiryDate,
      });
    } catch (err: any) {
      console.error('Error in POST /api/plans/pay-balance:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al procesar pago del plan' });
    }
  });

  router.post('/api/plans/cancel', async (req: Request, res: Response) => {
    try {
      const parsed = storeSlugActionRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos inválidos' });
      }
      const ctx = await resolveStoreAndAuth(req, res, parsed.data.storeSlug, {
        requireManager: true,
      });
      if (!ctx) return;

      const isDirectOwner =
        ctx.store.userId === ctx.auth.user!.id || ctx.store.userId === ctx.auth.dbUser?.id;
      const verifiedCallerId = isDirectOwner
        ? ctx.auth.dbUser?.id || ctx.auth.user!.id
        : ctx.store.userId;
      const subscription = await cancelSubscriptionToFreePlan(
        prisma,
        ctx.store.id,
        verifiedCallerId
      );
      return res.json({ success: true, subscription });
    } catch (err: any) {
      console.error('Error in POST /api/plans/cancel:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cancelar plan' });
    }
  });

  router.post('/api/store/sync-limits', async (req: Request, res: Response) => {
    try {
      const parsed = storeSlugActionRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos inválidos' });
      }
      const ctx = await resolveStoreAndAuth(req, res, parsed.data.storeSlug, {
        requireManager: true,
      });
      if (!ctx) return;

      const syncResult = await syncStoreProductLimits(prisma, ctx.store.id);
      return res.json({ success: true, result: syncResult });
    } catch (err: any) {
      console.error('Error in POST /api/store/sync-limits:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al sincronizar límites' });
    }
  });

  // API: Estado actual de suscripción + historial de pagos de suscripción
  router.get('/api/plans/subscription-details', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, req.query.storeSlug, {
        requireManager: true,
      });
      if (!ctx) return;

      const details = await getStoreSubscriptionDetails(prisma, ctx.store.id);
      return res.json({
        success: true,
        ...details,
      });
    } catch (err: any) {
      console.error('Error in GET /api/plans/subscription-details:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al consultar el detalle de suscripción',
      });
    }
  });

  // API: Iniciar checkout de suscripción recurrente en Mercado Pago de la plataforma LIDINI
  router.post('/api/plans/mercadopago/subscribe', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, req.body?.storeSlug, {
        checkSuspension: true,
        requireManager: true,
      });
      if (!ctx) return;

      const parsed = createMercadoPagoSubscriptionSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Parámetros de suscripción inválidos',
        });
      }

      const headerOrigin =
        typeof req.headers.origin === 'string' && req.headers.origin.trim()
          ? req.headers.origin.trim()
          : req.get('host')
            ? `${req.protocol}://${req.get('host')}`
            : '';

      const result = await createPlatformMpSubscription(prisma, {
        storeId: ctx.store.id,
        storeSlug: ctx.cleanSlug,
        userEmail: ctx.auth.user?.email,
        planName: parsed.data.planName,
        billingCycle: parsed.data.billingCycle,
        returnOrigin: parsed.data.returnOrigin || headerOrigin,
      });

      if (!result.ok) {
        return res.status(result.statusCode).json({
          success: false,
          error: result.error,
        });
      }

      return res.json({
        success: true,
        initPoint: result.initPoint,
        preapprovalId: result.preapprovalId,
        externalReference: result.externalReference,
        paymentId: result.paymentId,
        environment: result.environment,
      });
    } catch (err: any) {
      console.error('Error in POST /api/plans/mercadopago/subscribe:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al iniciar la suscripción con Mercado Pago',
      });
    }
  });

  // API: Verificar y sincronizar estado de suscripción de Mercado Pago al volver del checkout
  router.post('/api/plans/mercadopago/sync', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, req.body?.storeSlug, {
        requireManager: true,
      });
      if (!ctx) return;

      const parsed = syncMercadoPagoSubscriptionSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Parámetros de verificación inválidos',
        });
      }

      const result = await syncPlatformMpSubscriptionForStore(prisma, {
        storeId: ctx.store.id,
        preapprovalId: parsed.data.preapprovalId,
        externalReference: parsed.data.externalReference,
        invalidateStoreLookupCache,
      });

      if (!result.ok) {
        return res.status(result.statusCode).json({
          success: false,
          error: result.error,
        });
      }

      return res.json({
        success: true,
        mpStatus: result.mpStatus,
        action: result.action,
        ...result.details,
      });
    } catch (err: any) {
      console.error('Error in POST /api/plans/mercadopago/sync:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error al verificar la suscripción con Mercado Pago',
      });
    }
  });

  return router;
}
