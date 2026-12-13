import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { BillingCycle, PrismaClient } from '@prisma/client';
import { invalidateStoreFeatureFlagsCache } from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import { enforceCustomDomainPlanEntitlementForStore } from '../domains';
import {
  decryptMpToken,
  encryptMpToken,
} from '../shipping_payments/mercadoPagoCrypto';
import { verifyMercadoPagoWebhookSignature } from '../shipping_payments/mercadoPagoWebhookService';
import { syncStoreProductLimitsInTx } from './plansBillingRepo';

const PLATFORM_CRYPTO_SCOPE_ID = 'platform_saas';
const MP_API_BASE = 'https://api.mercadopago.com';
const MP_TIMEOUT_MS = 10_000;

export type PlatformMpEnvironment = 'production' | 'sandbox';

export interface AdminPlatformMpConfigDTO {
  enabled: boolean;
  environment: PlatformMpEnvironment;
  publicKey: string;
  hasAccessToken: boolean;
  accessTokenPreview: string;
  hasWebhookSecret: boolean;
  webhookSecretPreview: string;
  collectorId: string | null;
  accountLabel: string;
  lastVerifiedAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
}

export interface PublicPlatformMpStatus {
  mpSubscriptionsEnabled: boolean;
  mpEnvironment: PlatformMpEnvironment;
  mpPublicKey: string;
}

function maskSecretPreview(raw: string | null | undefined): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 6) return '••••••';
  return `••••••••${trimmed.slice(-4)}`;
}

function safeDecryptPlatformSecret(
  encrypted: string | null | undefined,
  kind: 'access' | 'refresh'
): string | null {
  if (!encrypted || !String(encrypted).trim()) return null;
  try {
    return decryptMpToken({
      storeId: PLATFORM_CRYPTO_SCOPE_ID,
      tokenKind: kind,
      encrypted,
    }).plaintext;
  } catch {
    return null;
  }
}

export async function getPublicPlatformMpStatus(
  prisma: PrismaClient
): Promise<PublicPlatformMpStatus> {
  try {
    const row = await (prisma as any).platformMercadoPagoConfig?.findUnique?.({
      where: { id: 'default' },
      select: {
        enabled: true,
        environment: true,
        publicKey: true,
        accessTokenEnc: true,
      },
    });
    if (!row) {
      return {
        mpSubscriptionsEnabled: false,
        mpEnvironment: 'production',
        mpPublicKey: '',
      };
    }
    return {
      mpSubscriptionsEnabled: Boolean(row.enabled && row.accessTokenEnc),
      mpEnvironment: row.environment === 'sandbox' ? 'sandbox' : 'production',
      mpPublicKey: String(row.publicKey || '').trim(),
    };
  } catch {
    return {
      mpSubscriptionsEnabled: false,
      mpEnvironment: 'production',
      mpPublicKey: '',
    };
  }
}

export async function getAdminPlatformMpConfig(
  prisma: PrismaClient
): Promise<AdminPlatformMpConfigDTO> {
  const row = await (prisma as any).platformMercadoPagoConfig?.findUnique?.({
    where: { id: 'default' },
  });

  if (!row) {
    return {
      enabled: false,
      environment: 'production',
      publicKey: '',
      hasAccessToken: false,
      accessTokenPreview: '',
      hasWebhookSecret: false,
      webhookSecretPreview: '',
      collectorId: null,
      accountLabel: '',
      lastVerifiedAt: null,
      lastError: null,
      updatedAt: null,
    };
  }

  const plainAccess = safeDecryptPlatformSecret(row.accessTokenEnc, 'access');
  const plainWebhook = safeDecryptPlatformSecret(row.webhookSecretEnc, 'refresh');

  return {
    enabled: Boolean(row.enabled),
    environment: row.environment === 'sandbox' ? 'sandbox' : 'production',
    publicKey: String(row.publicKey || ''),
    hasAccessToken: Boolean(row.accessTokenEnc),
    accessTokenPreview: plainAccess
      ? maskSecretPreview(plainAccess)
      : row.accessTokenEnc
        ? '••••••••(cifrado)'
        : '',
    hasWebhookSecret: Boolean(row.webhookSecretEnc),
    webhookSecretPreview: plainWebhook
      ? maskSecretPreview(plainWebhook)
      : row.webhookSecretEnc
        ? '••••••••(cifrado)'
        : '',
    collectorId: row.collectorId || null,
    accountLabel: String(row.accountLabel || ''),
    lastVerifiedAt: row.lastVerifiedAt ? new Date(row.lastVerifiedAt).toISOString() : null,
    lastError: row.lastError || null,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

export async function upsertAdminPlatformMpConfig(
  prisma: PrismaClient,
  input: {
    enabled?: boolean;
    environment?: PlatformMpEnvironment;
    publicKey?: string;
    accessToken?: string;
    webhookSecret?: string;
    clearAccessToken?: boolean;
    clearWebhookSecret?: boolean;
  }
): Promise<AdminPlatformMpConfigDTO> {
  const existing = await prisma.platformMercadoPagoConfig.findUnique({
    where: { id: 'default' },
  });

  const nextEnv: PlatformMpEnvironment =
    input.environment === 'sandbox'
      ? 'sandbox'
      : input.environment === 'production'
        ? 'production'
        : existing?.environment === 'sandbox'
          ? 'sandbox'
          : 'production';

  const nextPublicKey =
    input.publicKey !== undefined ? String(input.publicKey).trim() : existing?.publicKey || '';

  let nextAccessTokenEnc = existing?.accessTokenEnc || null;
  let nextKeyVersion = existing?.keyVersion || 1;
  let clearLastError = false;

  const trimmedAccess = typeof input.accessToken === 'string' ? input.accessToken.trim() : '';
  if (input.clearAccessToken) {
    nextAccessTokenEnc = null;
  } else if (trimmedAccess) {
    const encrypted = encryptMpToken({
      storeId: PLATFORM_CRYPTO_SCOPE_ID,
      tokenKind: 'access',
      plaintext: trimmedAccess,
    });
    nextAccessTokenEnc = encrypted.ciphertext;
    nextKeyVersion = encrypted.keyVersion;
    clearLastError = true;
  }

  let nextWebhookSecretEnc = existing?.webhookSecretEnc || null;
  const trimmedWebhook =
    typeof input.webhookSecret === 'string' ? input.webhookSecret.trim() : '';
  if (input.clearWebhookSecret) {
    nextWebhookSecretEnc = null;
  } else if (trimmedWebhook) {
    const encrypted = encryptMpToken({
      storeId: PLATFORM_CRYPTO_SCOPE_ID,
      tokenKind: 'refresh',
      plaintext: trimmedWebhook,
    });
    nextWebhookSecretEnc = encrypted.ciphertext;
    nextKeyVersion = encrypted.keyVersion;
  }

  const nextEnabled =
    typeof input.enabled === 'boolean' ? input.enabled : Boolean(existing?.enabled);

  if (nextEnabled && !nextAccessTokenEnc) {
    throw new Error('Debes ingresar un Access Token antes de activar Mercado Pago Suscripciones.');
  }

  await prisma.platformMercadoPagoConfig.upsert({
    where: { id: 'default' },
    update: {
      enabled: nextEnabled,
      environment: nextEnv,
      publicKey: nextPublicKey,
      accessTokenEnc: nextAccessTokenEnc,
      webhookSecretEnc: nextWebhookSecretEnc,
      keyVersion: nextKeyVersion,
      ...(clearLastError ? { lastError: null } : {}),
    },
    create: {
      id: 'default',
      enabled: nextEnabled,
      environment: nextEnv,
      publicKey: nextPublicKey,
      accessTokenEnc: nextAccessTokenEnc,
      webhookSecretEnc: nextWebhookSecretEnc,
      keyVersion: nextKeyVersion,
    },
  });

  return getAdminPlatformMpConfig(prisma);
}

export async function testAdminPlatformMpConnection(
  prisma: PrismaClient,
  overrideAccessToken?: string
): Promise<{
  ok: boolean;
  collectorId?: string;
  accountLabel?: string;
  siteId?: string;
  error?: string;
  config: AdminPlatformMpConfigDTO;
}> {
  const existing = await prisma.platformMercadoPagoConfig.findUnique({
    where: { id: 'default' },
  });

  const cleanOverride =
    typeof overrideAccessToken === 'string' && overrideAccessToken.trim()
      ? overrideAccessToken.trim()
      : null;

  const token = cleanOverride || safeDecryptPlatformSecret(existing?.accessTokenEnc, 'access');
  if (!token) {
    return {
      ok: false,
      error: 'No hay un Access Token configurado para probar la conexión.',
      config: await getAdminPlatformMpConfig(prisma),
    };
  }

  try {
    const resp = await fetch(`${MP_API_BASE}/users/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(MP_TIMEOUT_MS),
    });
    const data: any = await resp.json().catch(() => null);

    if (!resp.ok || !data?.id) {
      const msg =
        String(data?.message || data?.error || '').trim() ||
        `Mercado Pago respondió HTTP ${resp.status}`;
      if (!cleanOverride && existing) {
        await prisma.platformMercadoPagoConfig.update({
          where: { id: 'default' },
          data: { lastError: msg },
        });
      }
      return {
        ok: false,
        error: msg,
        config: await getAdminPlatformMpConfig(prisma),
      };
    }

    const collectorId = String(data.id);
    const siteId = String(data.site_id || 'MPE');
    const displayIdent = String(data.nickname || data.email || collectorId).trim();
    const accountLabel = `${displayIdent} (${siteId})`;

    if (!cleanOverride && existing) {
      await prisma.platformMercadoPagoConfig.update({
        where: { id: 'default' },
        data: {
          collectorId,
          accountLabel,
          lastVerifiedAt: new Date(),
          lastError: null,
        },
      });
    }

    return {
      ok: true,
      collectorId,
      accountLabel,
      siteId,
      config: await getAdminPlatformMpConfig(prisma),
    };
  } catch (err: any) {
    const msg =
      err?.name === 'TimeoutError'
        ? 'Tiempo de espera agotado al conectar con Mercado Pago.'
        : String(err?.message || 'Error de red conectando con Mercado Pago.');
    if (!cleanOverride && existing) {
      await prisma.platformMercadoPagoConfig.update({
        where: { id: 'default' },
        data: { lastError: msg },
      });
    }
    return {
      ok: false,
      error: msg,
      config: await getAdminPlatformMpConfig(prisma),
    };
  }
}

function normalizePlanKey(rawPlan: string): 'gratuito' | 'inicial' | 'comercial' | 'premium' {
  const lower = String(rawPlan || '').toLowerCase();
  if (lower.includes('premium')) return 'premium';
  if (lower.includes('comercial')) return 'comercial';
  if (lower.includes('inicial')) return 'inicial';
  return 'gratuito';
}

function normalizeCycle(rawCycle: string): BillingCycle {
  if (rawCycle === 'anual') return 'anual';
  if (rawCycle === 'trimestral') return 'trimestral';
  return 'mensual';
}

function monthsForCycle(cycle: BillingCycle): number {
  if (cycle === 'anual') return 12;
  if (cycle === 'trimestral') return 3;
  return 1;
}

function computeNextCycleDate(cycle: BillingCycle, from: Date = new Date()): Date {
  const dt = new Date(from.getTime());
  dt.setMonth(dt.getMonth() + monthsForCycle(cycle));
  return dt;
}

function toCents(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function sanitizeOrigin(rawOrigin: string | undefined): string {
  const candidate = String(rawOrigin || '').trim().replace(/\/+$/, '');
  if (!candidate) return '';
  try {
    const u = new URL(candidate);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return `${u.protocol}//${u.host}`;
    }
  } catch {
    // Ignore malformed origin
  }
  return '';
}

function isPublicHttpsOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && !host.endsWith('.local');
  } catch {
    return false;
  }
}

export async function getStoreSubscriptionDetails(prisma: PrismaClient, storeId: string) {
  const [subscription, payments, mpStatus] = await Promise.all([
    prisma.subscription.findUnique({
      where: { storeId },
      include: {
        planConfig: {
          select: {
            id: true,
            planKey: true,
            name: true,
            productLimit: true,
          },
        },
      },
    }),
    prisma.subscriptionPayment.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        planConfig: {
          select: { planKey: true, name: true },
        },
      },
    }),
    getPublicPlatformMpStatus(prisma),
  ]);

  const planKey = String(subscription?.planConfig?.planKey || 'gratuito').toLowerCase();
  const isFree =
    planKey === 'gratuito' || !subscription || subscription.isCancelled || subscription.planIsActive === false;

  return {
    subscription: subscription
      ? {
          id: subscription.id,
          storeId: subscription.storeId,
          planName: `PLAN_${planKey.toUpperCase()}`,
          planKey,
          planConfigId: subscription.planConfigId,
          planConfigName: subscription.planConfig?.name || `PLAN ${planKey.toUpperCase()}`,
          productLimit: subscription.planConfig?.productLimit ?? (isFree ? 25 : null),
          billingCycle: subscription.billingCycle,
          planExpiryDate:
            isFree || !subscription.planExpiryDate
              ? null
              : subscription.planExpiryDate.toISOString(),
          planIsActive: subscription.planIsActive,
          isCancelled: subscription.isCancelled,
          paymentProvider: subscription.paymentProvider || (isFree ? 'free' : 'balance'),
          mpPreapprovalId: subscription.mpPreapprovalId || null,
          mpStatus: subscription.mpStatus || null,
          mpNextPaymentDate: subscription.mpNextPaymentDate
            ? subscription.mpNextPaymentDate.toISOString()
            : null,
          autoRenew: Boolean(subscription.autoRenew),
          lastPaymentAt: subscription.lastPaymentAt ? subscription.lastPaymentAt.toISOString() : null,
        }
      : {
          planName: 'PLAN_GRATUITO',
          planKey: 'gratuito',
          planConfigId: 'plan_gratuito',
          planConfigName: 'PLAN GRATUITO',
          productLimit: 25,
          billingCycle: 'mensual',
          planExpiryDate: null,
          planIsActive: true,
          isCancelled: false,
          paymentProvider: 'free',
          mpPreapprovalId: null,
          mpStatus: null,
          mpNextPaymentDate: null,
          autoRenew: false,
          lastPaymentAt: null,
        },
    payments: payments.map((p) => ({
      id: p.id,
      planKey: p.planConfig?.planKey || 'inicial',
      planName: p.planConfig?.name || 'Plan LIDINI',
      billingCycle: p.billingCycle,
      provider: p.provider,
      externalReference: p.externalReference,
      mpPreapprovalId: p.mpPreapprovalId,
      mpAuthorizedPaymentId: p.mpAuthorizedPaymentId,
      amount: Number(p.amount) || 0,
      currency: p.currency,
      status: p.status,
      statusDetail: p.statusDetail,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    mpSubscriptionsEnabled: mpStatus.mpSubscriptionsEnabled,
    mpEnvironment: mpStatus.mpEnvironment,
  };
}

export async function createPlatformMpSubscription(
  prisma: PrismaClient,
  params: {
    storeId: string;
    storeSlug: string;
    userEmail?: string;
    planName: string;
    billingCycle: string;
    returnOrigin?: string;
  }
): Promise<
  | {
      ok: true;
      initPoint: string;
      preapprovalId: string;
      externalReference: string;
      paymentId: string;
      environment: PlatformMpEnvironment;
    }
  | { ok: false; statusCode: number; error: string }
> {
  const planKey = normalizePlanKey(params.planName);
  if (planKey === 'gratuito') {
    return {
      ok: false,
      statusCode: 400,
      error: 'El plan gratuito no requiere checkout ni suscripción paga.',
    };
  }
  const cycle = normalizeCycle(params.billingCycle);

  const [mpCfg, dbPlan, store, existingSub] = await Promise.all([
    prisma.platformMercadoPagoConfig.findUnique({ where: { id: 'default' } }),
    prisma.planConfig.findFirst({
      where: { planKey: { equals: planKey, mode: 'insensitive' }, isActive: true },
    }),
    prisma.store.findUnique({
      where: { id: params.storeId },
      select: {
        id: true,
        businessName: true,
        email: true,
        user: { select: { email: true } },
      },
    }),
    prisma.subscription.findUnique({ where: { storeId: params.storeId } }),
  ]);

  if (!mpCfg || !mpCfg.enabled || !mpCfg.accessTokenEnc) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Mercado Pago Suscripciones no está habilitado por el administrador en este momento.',
    };
  }

  const accessToken = safeDecryptPlatformSecret(mpCfg.accessTokenEnc, 'access');
  if (!accessToken) {
    return {
      ok: false,
      statusCode: 500,
      error: 'No se pudo descifrar la credencial de Mercado Pago de la plataforma.',
    };
  }

  if (!dbPlan) {
    return { ok: false, statusCode: 404, error: 'El plan seleccionado no está disponible.' };
  }

  const authoritativeAmount =
    cycle === 'anual'
      ? Number(dbPlan.anualTotalPricePEN || 0)
      : cycle === 'trimestral'
        ? Number(dbPlan.trimestralTotalPricePEN || 0)
        : Number(dbPlan.monthlyRatePEN || 0);

  if (!Number.isFinite(authoritativeAmount) || authoritativeAmount <= 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'El monto configurado para este plan no es válido.',
    };
  }

  if (!store) {
    return { ok: false, statusCode: 404, error: 'Tienda no encontrada.' };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const candidateEmails = [params.userEmail, store.user?.email, store.email]
    .map((e) => String(e || '').trim().toLowerCase())
    .filter((e) => emailRegex.test(e));
  const payerEmail = candidateEmails[0];
  if (!payerEmail) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Tu cuenta o negocio necesita un correo válido para crear la suscripción en Mercado Pago.',
    };
  }

  let ensuredSub = existingSub;
  if (!ensuredSub) {
    const freePlan = await prisma.planConfig.findFirst({
      where: { planKey: { equals: 'gratuito', mode: 'insensitive' } },
      select: { id: true },
    });
    ensuredSub = await prisma.subscription.create({
      data: {
        storeId: params.storeId,
        planConfigId: freePlan?.id || 'plan_gratuito',
        billingCycle: 'mensual',
        planIsActive: true,
        isCancelled: false,
        paymentProvider: 'free',
      },
    });
  }

  const externalReference = `LIDINI_SUB_${params.storeId}_${crypto.randomUUID().slice(0, 12)}`;
  const cleanOrigin = sanitizeOrigin(params.returnOrigin);
  const backUrl = cleanOrigin
    ? `${cleanOrigin}/panel/planes?mp_sub_ref=${encodeURIComponent(externalReference)}`
    : undefined;
  const notificationUrl =
    cleanOrigin && isPublicHttpsOrigin(cleanOrigin)
      ? `${cleanOrigin}/api/webhooks/mercadopago/subscriptions?source_news=webhooks`
      : undefined;

  const cycleLabel =
    cycle === 'anual' ? 'Anual' : cycle === 'trimestral' ? 'Trimestral' : 'Mensual';

  const bodyPayload: Record<string, any> = {
    reason: `LIDINI ${dbPlan.name} (${cycleLabel})`,
    external_reference: externalReference,
    payer_email: payerEmail,
    auto_recurring: {
      frequency: monthsForCycle(cycle),
      frequency_type: 'months',
      transaction_amount: Number(authoritativeAmount.toFixed(2)),
      currency_id: 'PEN',
    },
    ...(backUrl ? { back_url: backUrl } : {}),
    ...(notificationUrl ? { notification_url: notificationUrl } : {}),
  };

  let mpResp: globalThis.Response;
  let mpData: any = null;
  try {
    mpResp = await fetch(`${MP_API_BASE}/preapproval`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Idempotency-Key': externalReference,
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(MP_TIMEOUT_MS),
    });
    mpData = await mpResp.json().catch(() => null);
  } catch (err: any) {
    return {
      ok: false,
      statusCode: 502,
      error:
        err?.name === 'TimeoutError'
          ? 'Mercado Pago tardó demasiado en responder. Intenta nuevamente.'
          : 'No se pudo conectar con Mercado Pago para generar la suscripción.',
    };
  }

  if (!mpResp.ok || !mpData?.id) {
    const mpMessage =
      String(mpData?.message || mpData?.error || '').trim() ||
      `Error Mercado Pago HTTP ${mpResp.status}`;
    return {
      ok: false,
      statusCode: mpResp.status >= 400 && mpResp.status < 500 ? 400 : 502,
      error: mpMessage,
    };
  }

  const environment: PlatformMpEnvironment =
    mpCfg.environment === 'sandbox' ? 'sandbox' : 'production';
  const initPoint = String(
    (environment === 'sandbox'
      ? mpData.sandbox_init_point || mpData.init_point
      : mpData.init_point || mpData.sandbox_init_point) || ''
  ).trim();

  if (!initPoint) {
    return {
      ok: false,
      statusCode: 502,
      error: 'Mercado Pago no devolvió un enlace de checkout válido.',
    };
  }

  const payment = await prisma.subscriptionPayment.create({
    data: {
      storeId: params.storeId,
      subscriptionId: ensuredSub.id,
      planConfigId: dbPlan.id,
      billingCycle: cycle,
      provider: 'mercadopago',
      externalReference,
      mpPreapprovalId: String(mpData.id),
      checkoutUrl: initPoint,
      amount: Number(authoritativeAmount.toFixed(2)),
      currency: 'PEN',
      status: 'pending',
      statusDetail: String(mpData.status || 'pending'),
    },
  });

  return {
    ok: true,
    initPoint,
    preapprovalId: String(mpData.id),
    externalReference,
    paymentId: payment.id,
    environment,
  };
}

async function applyMpPreapprovalState(
  prisma: PrismaClient,
  params: {
    mpPreapproval: any;
    paymentRow: {
      id: string;
      storeId: string;
      subscriptionId: string;
      planConfigId: string;
      billingCycle: BillingCycle;
      externalReference: string;
      amount: any;
      status: string;
      paidAt: Date | null;
    };
    authorizedPayment?: {
      id: string;
      status: string;
      amount?: number;
      paidAt?: Date | null;
      statusDetail?: string | null;
    };
    invalidateStoreLookupCache?: (keyOrId?: string) => void;
  }
) {
  const { mpPreapproval, paymentRow, authorizedPayment, invalidateStoreLookupCache } = params;

  const mpId = String(mpPreapproval.id || '').trim();
  const mpStatus = String(mpPreapproval.status || '').trim().toLowerCase();
  const mpCurrency = String(mpPreapproval?.auto_recurring?.currency_id || 'PEN').toUpperCase();
  const mpAmountCents = toCents(mpPreapproval?.auto_recurring?.transaction_amount);
  const expectedCents = toCents(paymentRow.amount);

  if (mpCurrency !== 'PEN' || (mpAmountCents > 0 && mpAmountCents !== expectedCents)) {
    return { ok: false as const, statusCode: 400, error: 'Monto o moneda inconsistente con el plan.' };
  }

  const mpNextDateRaw = mpPreapproval.next_payment_date;
  const parsedNextDate =
    mpNextDateRaw && !Number.isNaN(Date.parse(String(mpNextDateRaw)))
      ? new Date(String(mpNextDateRaw))
      : null;

  const storeId = paymentRow.storeId;
  const now = new Date();
  const authPayStatus = String(authorizedPayment?.status || '').toLowerCase();
  const isAuthorized = mpStatus === 'authorized' || authPayStatus === 'processed' || authPayStatus === 'approved';
  const isCancelledOnMp = mpStatus === 'cancelled';

  const result = await prisma.$transaction(async (tx) => {
    if (isAuthorized) {
      const nextExpiry = parsedNextDate || computeNextCycleDate(paymentRow.billingCycle, now);
      const updatedSub = await tx.subscription.update({
        where: { id: paymentRow.subscriptionId },
        data: {
          planConfigId: paymentRow.planConfigId,
          billingCycle: paymentRow.billingCycle,
          planExpiryDate: nextExpiry,
          planIsActive: true,
          isCancelled: false,
          paymentProvider: 'mercadopago',
          mpPreapprovalId: mpId,
          mpStatus: mpStatus || 'authorized',
          mpPayerEmail: mpPreapproval.payer_email ? String(mpPreapproval.payer_email) : undefined,
          mpNextPaymentDate: parsedNextDate || nextExpiry,
          autoRenew: true,
          lastPaymentAt: authorizedPayment?.paidAt || now,
          cancelledAt: null,
        },
        include: {
          planConfig: { select: { id: true, planKey: true, name: true, productLimit: true } },
        },
      });

      if (authorizedPayment?.id) {
        await tx.subscriptionPayment.upsert({
          where: { mpAuthorizedPaymentId: authorizedPayment.id },
          update: {
            status:
              authPayStatus === 'rejected'
                ? 'rejected'
                : authPayStatus === 'refunded'
                  ? 'refunded'
                  : 'approved',
            statusDetail: authorizedPayment.statusDetail || authPayStatus || 'authorized',
            paidAt: authorizedPayment.paidAt || now,
          },
          create: {
            storeId,
            subscriptionId: paymentRow.subscriptionId,
            planConfigId: paymentRow.planConfigId,
            billingCycle: paymentRow.billingCycle,
            provider: 'mercadopago',
            externalReference: `${paymentRow.externalReference}_AUTH_${authorizedPayment.id}`,
            mpPreapprovalId: mpId,
            mpAuthorizedPaymentId: authorizedPayment.id,
            amount: authorizedPayment.amount ?? paymentRow.amount,
            currency: 'PEN',
            status: 'approved',
            statusDetail: authorizedPayment.statusDetail || authPayStatus || 'authorized',
            paidAt: authorizedPayment.paidAt || now,
          },
        });
      }

      if (paymentRow.status !== 'approved') {
        await tx.subscriptionPayment.update({
          where: { id: paymentRow.id },
          data: {
            mpPreapprovalId: mpId,
            status: 'approved',
            statusDetail: mpStatus || 'authorized',
            paidAt: paymentRow.paidAt || now,
          },
        });
      }

      await syncStoreProductLimitsInTx(tx, storeId);
      return { action: 'activated' as const, subscription: updatedSub };
    }

    if (isCancelledOnMp) {
      if (paymentRow.status === 'pending') {
        await tx.subscriptionPayment.update({
          where: { id: paymentRow.id },
          data: {
            status: 'cancelled',
            statusDetail: 'cancelled',
          },
        });
      }

      const currentSub = await tx.subscription.findUnique({
        where: { id: paymentRow.subscriptionId },
        select: { mpPreapprovalId: true },
      });

      if (currentSub?.mpPreapprovalId === mpId) {
        const freePlan = await tx.planConfig.findFirst({
          where: { planKey: { equals: 'gratuito', mode: 'insensitive' } },
          select: { id: true, planKey: true, name: true, productLimit: true },
        });
        const downgraded = await tx.subscription.update({
          where: { id: paymentRow.subscriptionId },
          data: {
            planConfigId: freePlan?.id || 'plan_gratuito',
            billingCycle: 'mensual',
            planExpiryDate: null,
            planIsActive: true,
            isCancelled: true,
            paymentProvider: 'free',
            mpStatus: 'cancelled',
            mpNextPaymentDate: null,
            autoRenew: false,
            cancelledAt: now,
          },
          include: {
            planConfig: { select: { id: true, planKey: true, name: true, productLimit: true } },
          },
        });
        await syncStoreProductLimitsInTx(tx, storeId);
        return { action: 'cancelled' as const, subscription: downgraded };
      }

      return { action: 'ignored_inactive_cancel' as const, subscription: null };
    }

    if (mpStatus === 'paused') {
      const currentSub = await tx.subscription.findUnique({
        where: { id: paymentRow.subscriptionId },
        select: { mpPreapprovalId: true },
      });
      if (currentSub?.mpPreapprovalId === mpId) {
        await tx.subscription.update({
          where: { id: paymentRow.subscriptionId },
          data: {
            mpStatus: 'paused',
            autoRenew: false,
          },
        });
      }
    }

    return { action: 'pending' as const, subscription: null };
  });

  if (result.action === 'activated' || result.action === 'cancelled') {
    await enforceCustomDomainPlanEntitlementForStore(prisma, storeId).catch((err) => {
      console.warn('[PlatformMP] Error enforcing domain entitlement:', err?.message || err);
    });
    invalidateStoreFeatureFlagsCache(storeId);
    invalidateStoreLookupCache?.(storeId);
    publishStoreInvalidate(storeId, ['balance', 'core', 'settings']);
  }

  return {
    ok: true as const,
    mpStatus,
    action: result.action,
    subscription: result.subscription,
  };
}

export async function syncPlatformMpSubscriptionForStore(
  prisma: PrismaClient,
  params: {
    storeId: string;
    preapprovalId?: string;
    externalReference?: string;
    invalidateStoreLookupCache?: (keyOrId?: string) => void;
  }
) {
  const cleanPreapprovalId = String(params.preapprovalId || '').trim();
  const cleanExtRef = String(params.externalReference || '').trim();

  const paymentRow = await prisma.subscriptionPayment.findFirst({
    where: {
      storeId: params.storeId,
      provider: 'mercadopago',
      ...(cleanPreapprovalId
        ? { mpPreapprovalId: cleanPreapprovalId }
        : cleanExtRef
          ? { externalReference: cleanExtRef }
          : {}),
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!paymentRow || !paymentRow.mpPreapprovalId) {
    return {
      ok: false as const,
      statusCode: 404,
      error: 'No se encontró un intento de suscripción de Mercado Pago para verificar.',
    };
  }

  const mpCfg = await prisma.platformMercadoPagoConfig.findUnique({ where: { id: 'default' } });
  const accessToken = safeDecryptPlatformSecret(mpCfg?.accessTokenEnc, 'access');
  if (!accessToken) {
    return {
      ok: false as const,
      statusCode: 500,
      error: 'Mercado Pago Suscripciones no tiene Access Token configurado.',
    };
  }

  let mpResp: globalThis.Response;
  let mpPreapproval: any = null;
  try {
    mpResp = await fetch(
      `${MP_API_BASE}/preapproval/${encodeURIComponent(paymentRow.mpPreapprovalId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(MP_TIMEOUT_MS),
      }
    );
    mpPreapproval = await mpResp.json().catch(() => null);
  } catch (err: any) {
    return {
      ok: false as const,
      statusCode: 502,
      error:
        err?.name === 'TimeoutError'
          ? 'Mercado Pago tardó demasiado en responder al verificar la suscripción.'
          : 'Error consultando el estado de la suscripción en Mercado Pago.',
    };
  }

  if (!mpResp.ok || !mpPreapproval?.id) {
    return {
      ok: false as const,
      statusCode: 502,
      error: String(mpPreapproval?.message || 'No se pudo consultar la suscripción en Mercado Pago.'),
    };
  }

  if (
    mpPreapproval.external_reference &&
    String(mpPreapproval.external_reference) !== paymentRow.externalReference
  ) {
    return {
      ok: false as const,
      statusCode: 403,
      error: 'La referencia de suscripción no coincide con este comercio.',
    };
  }

  const applied = await applyMpPreapprovalState(prisma, {
    mpPreapproval,
    paymentRow,
    invalidateStoreLookupCache: params.invalidateStoreLookupCache,
  });

  if (!applied.ok) {
    return { ok: false as const, statusCode: applied.statusCode, error: applied.error };
  }

  const details = await getStoreSubscriptionDetails(prisma, params.storeId);
  return {
    ok: true as const,
    mpStatus: applied.mpStatus,
    action: applied.action,
    details,
  };
}

export async function cancelActivePlatformMpPreapproval(
  prisma: PrismaClient,
  storeId: string
): Promise<void> {
  const sub = await prisma.subscription.findUnique({
    where: { storeId },
    select: { mpPreapprovalId: true, paymentProvider: true },
  });

  if (!sub?.mpPreapprovalId || sub.paymentProvider !== 'mercadopago') {
    return;
  }

  const mpCfg = await prisma.platformMercadoPagoConfig.findUnique({ where: { id: 'default' } });
  const accessToken = safeDecryptPlatformSecret(mpCfg?.accessTokenEnc, 'access');
  if (!accessToken) return;

  try {
    const resp = await fetch(
      `${MP_API_BASE}/preapproval/${encodeURIComponent(sub.mpPreapprovalId)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ status: 'cancelled' }),
        signal: AbortSignal.timeout(MP_TIMEOUT_MS),
      }
    );
    if (!resp.ok && resp.status !== 404) {
      const errJson = await resp.json().catch(() => null);
      console.warn('[PlatformMP] No se pudo cancelar preapproval en MP (se continúa con baja local):', {
        storeId,
        preapprovalId: sub.mpPreapprovalId,
        status: resp.status,
        message: errJson?.message,
      });
    }
  } catch (err: any) {
    console.warn('[PlatformMP] Error cancelando preapproval en MP:', err?.message || err);
  }
}

function extractWebhookTopicAndId(req: Request) {
  const topic = String(
    req.body?.type || req.body?.topic || req.query?.type || req.query?.topic || ''
  )
    .trim()
    .toLowerCase();
  const dataId = String(
    (req.query as any)?.['data.id'] ||
      (req.query as any)?.data?.id ||
      req.query?.id ||
      req.body?.data?.id ||
      req.body?.id ||
      ''
  ).trim();
  return { topic, dataId };
}

export function createPlatformMpSubscriptionWebhookHandler(deps: {
  prisma: PrismaClient;
  invalidateStoreLookupCache?: (keyOrId?: string) => void;
}) {
  const { prisma, invalidateStoreLookupCache } = deps;

  return async (req: Request, res: Response) => {
    try {
      const mpCfg = await prisma.platformMercadoPagoConfig.findUnique({
        where: { id: 'default' },
      });

      const webhookSecret = safeDecryptPlatformSecret(mpCfg?.webhookSecretEnc, 'refresh');
      if (!webhookSecret) {
        console.warn('[PlatformMP Webhook] Webhook recibido sin Webhook Secret configurado.');
        return res.status(401).json({
          success: false,
          error: 'Secret Firma Webhook no configurado.',
        });
      }

      const sig = verifyMercadoPagoWebhookSignature(req, webhookSecret);
      if (!sig.valid) {
        console.warn('[PlatformMP Webhook] Firma inválida:', sig.reason);
        return res.status(401).json({ success: false, error: 'Firma de webhook inválida.' });
      }

      const accessToken = safeDecryptPlatformSecret(mpCfg?.accessTokenEnc, 'access');
      if (!accessToken) {
        return res.status(503).json({ received: false, error: 'Credencial MP no disponible.' });
      }

      const { topic, dataId } = extractWebhookTopicAndId(req);
      if (!dataId) {
        return res.status(200).json({ received: true, ignored: 'missing_data_id' });
      }

      if (topic === 'subscription_preapproval' || topic === 'preapproval') {
        const resp = await fetch(`${MP_API_BASE}/preapproval/${encodeURIComponent(dataId)}`, {
          headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(MP_TIMEOUT_MS),
        });
        const preapproval: any = await resp.json().catch(() => null);
        if (!resp.ok || !preapproval?.id) {
          return res.status(resp.status >= 500 ? 500 : 200).json({ received: true, outcome: 'mp_not_found' });
        }

        const paymentRow = await prisma.subscriptionPayment.findFirst({
          where: {
            provider: 'mercadopago',
            OR: [
              { mpPreapprovalId: String(preapproval.id) },
              ...(preapproval.external_reference
                ? [{ externalReference: String(preapproval.external_reference) }]
                : []),
            ],
          },
          orderBy: { createdAt: 'desc' },
        });

        if (!paymentRow) {
          return res.status(200).json({ received: true, outcome: 'unknown_preapproval' });
        }

        const applied = await applyMpPreapprovalState(prisma, {
          mpPreapproval: preapproval,
          paymentRow,
          invalidateStoreLookupCache,
        });
        return res.status(200).json({
          received: true,
          outcome: applied.ok ? applied.action : 'rejected',
        });
      }

      if (topic === 'subscription_authorized_payment') {
        const authResp = await fetch(
          `${MP_API_BASE}/authorized_payments/${encodeURIComponent(dataId)}`,
          {
            headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
            signal: AbortSignal.timeout(MP_TIMEOUT_MS),
          }
        );
        const authPayment: any = await authResp.json().catch(() => null);
        if (!authResp.ok || !authPayment?.preapproval_id) {
          return res.status(authResp.status >= 500 ? 500 : 200).json({
            received: true,
            outcome: 'authorized_payment_not_found',
          });
        }

        const preapprovalId = String(authPayment.preapproval_id);
        const [preResp, paymentRow] = await Promise.all([
          fetch(`${MP_API_BASE}/preapproval/${encodeURIComponent(preapprovalId)}`, {
            headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
            signal: AbortSignal.timeout(MP_TIMEOUT_MS),
          }),
          prisma.subscriptionPayment.findFirst({
            where: { provider: 'mercadopago', mpPreapprovalId: preapprovalId },
            orderBy: { createdAt: 'desc' },
          }),
        ]);
        const preapproval: any = await preResp.json().catch(() => null);
        if (!preResp.ok || !preapproval?.id || !paymentRow) {
          return res.status(200).json({ received: true, outcome: 'unknown_preapproval' });
        }

        const paidAt =
          authPayment.date_approved && !Number.isNaN(Date.parse(String(authPayment.date_approved)))
            ? new Date(String(authPayment.date_approved))
            : new Date();

        const applied = await applyMpPreapprovalState(prisma, {
          mpPreapproval: preapproval,
          paymentRow,
          authorizedPayment: {
            id: String(authPayment.id || dataId),
            status: String(authPayment.status || authPayment.payment?.status || 'processed'),
            amount: Number(authPayment.transaction_amount || paymentRow.amount),
            paidAt,
            statusDetail: authPayment.payment?.status_detail || authPayment.status || null,
          },
          invalidateStoreLookupCache,
        });

        return res.status(200).json({
          received: true,
          outcome: applied.ok ? applied.action : 'rejected',
        });
      }

      return res.status(200).json({ received: true, ignored: 'unsupported_topic' });
    } catch (err: any) {
      console.error('[PlatformMP Webhook] Error:', err?.message || err);
      return res.status(500).json({ received: false, error: 'Error temporal procesando webhook.' });
    }
  };
}
