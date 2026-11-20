import type { PrismaClient } from '@prisma/client';
import { mapDbPromotionRow } from '../promotions';
import { serializePublicStorefront } from '../mi_web';
import {
  normalizeServerSchedules,
  saveStoreBusinessHoursSchedule,
  saveStorePaymentConfig,
  saveStoreShippingZones,
} from '../shipping_payments';
import type { StoreSettingsUpdateProfileToolArgs } from './storeSettingsSchemas';
import {
  findActiveBusinessCategories,
  findFullStoreByOwnerRaw,
  findFullStoreBySlugPrismaFallback,
  findFullStoreBySlugRaw,
  findStoreMediaUrlsById,
  findStoreProfileSummaryById,
  findStoreSummaryBySlugOrId,
  updateStoreSettingsRecord,
} from './storeSettingsRepo';

export type CachedStoreSummary = {
  id: string;
  username: string;
  userId: string;
  isDisabled: boolean;
  disabledReason: string | null;
  expiresAt: number;
};

export type StoreSummaryInfo = {
  id: string;
  username: string;
  userId: string;
  isDisabled: boolean;
  disabledReason: string | null;
};

const STORE_LOOKUP_TTL_MS = 30_000;
const PUBLIC_CACHE_TTL_MS = 20_000;

const storeLookupCache = new Map<string, CachedStoreSummary>();
let rubrosCache: { data: any[]; expiresAt: number } | null = null;
let externalStoreCacheInvalidator: ((keyOrId?: string) => void) | null = null;

export function registerStoreCacheInvalidator(invalidator: ((keyOrId?: string) => void) | null) {
  externalStoreCacheInvalidator = invalidator;
}

export function primeStoreLookupCache(
  s:
    | {
        id: string;
        username?: string | null;
        userId: string;
        isDisabled?: boolean | null;
        disabledReason?: string | null;
      }
    | null
    | undefined,
  extraKey?: string
) {
  if (!s?.id) return;
  const entry: CachedStoreSummary = {
    id: s.id,
    username: s.username || '',
    userId: s.userId,
    isDisabled: Boolean(s.isDisabled),
    disabledReason: s.disabledReason || null,
    expiresAt: Date.now() + STORE_LOOKUP_TTL_MS,
  };
  storeLookupCache.set(s.id.toLowerCase(), entry);
  if (s.username) storeLookupCache.set(s.username.toLowerCase(), entry);
  if (extraKey) storeLookupCache.set(extraKey.toLowerCase(), entry);
}

export function invalidateStoreLookupCache(keyOrId?: string) {
  try {
    externalStoreCacheInvalidator?.(keyOrId);
  } catch {
    // ignore before initialization
  }
  if (!keyOrId) {
    storeLookupCache.clear();
    return;
  }
  const low = keyOrId.toLowerCase().trim();
  const hit = storeLookupCache.get(low);
  storeLookupCache.delete(low);
  if (hit) {
    storeLookupCache.delete(hit.id.toLowerCase());
    if (hit.username) storeLookupCache.delete(hit.username.toLowerCase());
  }
}

export function invalidateRubrosCache() {
  rubrosCache = null;
}

export async function getCachedStoreSummary(
  prisma: PrismaClient,
  slugOrId: string
): Promise<StoreSummaryInfo | null> {
  const cleanSlug = (slugOrId || '').toLowerCase().trim();
  if (!cleanSlug) return null;
  const hit = storeLookupCache.get(cleanSlug);
  if (hit && hit.expiresAt > Date.now()) {
    return hit;
  }
  const store = await findStoreSummaryBySlugOrId(prisma, cleanSlug);
  if (!store) return null;
  primeStoreLookupCache(store, cleanSlug);
  return {
    id: store.id,
    username: store.username,
    userId: store.userId,
    isDisabled: Boolean(store.isDisabled),
    disabledReason: store.disabledReason || null,
  };
}

export async function getActiveRubros(prisma: PrismaClient, forceFresh = false) {
  if (!forceFresh && rubrosCache && rubrosCache.expiresAt > Date.now()) {
    return rubrosCache.data;
  }
  const rubros = await findActiveBusinessCategories(prisma);
  rubrosCache = { data: rubros, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
  return rubros;
}

export function mapSqlRowToFullStore(r: any) {
  if (!r || !r.store) return null;
  return {
    ...r.store,
    products: r.products || [],
    categories: r.categories || [],
    schedules: normalizeServerSchedules(r.schedules || []),
    promotions: Array.isArray(r.promotions)
      ? r.promotions.map(mapDbPromotionRow).filter(Boolean)
      : [],
    subscription: r.subscription || null,
    transactions: r.transactions || [],
    orders: r.orders || [],
    visits: r.visits || [],
    customers: r.customers || [],
    shippingZones: r.shippingZones || [],
    paymentConfig: r.paymentConfig || null,
  };
}

export async function fetchFullStoreBySlug(prisma: PrismaClient, cleanSlug: string) {
  if (!process.env.DATABASE_URL) return null;
  try {
    const row = await findFullStoreBySlugRaw(prisma, cleanSlug);
    return mapSqlRowToFullStore(row);
  } catch (err) {
    console.warn('SQL fullStore lookup failed, using Prisma fallback:', err);
    const fallbackStore = await findFullStoreBySlugPrismaFallback(prisma, cleanSlug);
    if (!fallbackStore) return null;
    const { adminNotes: _omitAdminNotes, ...safeFallbackStore } = fallbackStore as any;
    return {
      ...safeFallbackStore,
      schedules: normalizeServerSchedules(fallbackStore.schedules || []),
      products: fallbackStore.products.map((pr: any) => ({
        ...pr,
        categoryName: pr.category?.name || 'General',
      })),
      promotions: Array.isArray((fallbackStore as any).promotions)
        ? (fallbackStore as any).promotions.map(mapDbPromotionRow).filter(Boolean)
        : [],
      subscription: fallbackStore.subscription
        ? {
            ...fallbackStore.subscription,
            planName: `PLAN_${String(fallbackStore.subscription.planConfig?.planKey || 'gratuito').toUpperCase()}`,
            productLimit: fallbackStore.subscription.planConfig?.productLimit ?? null,
            planConfigName: fallbackStore.subscription.planConfig?.name,
            planKey: fallbackStore.subscription.planConfig?.planKey,
          }
        : null,
    };
  }
}

export async function fetchFullStoreByOwner(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  extraUserId?: string
) {
  if (!process.env.DATABASE_URL) return null;
  try {
    const row = await findFullStoreByOwnerRaw(prisma, userId, cleanEmail, extraUserId);
    return mapSqlRowToFullStore(row);
  } catch (err) {
    console.warn('SQL fullStore owner lookup failed, using Prisma fallback:', err);
    return null;
  }
}

export function buildStorefrontGetResponse(
  store: any | null,
  auth: { authenticated: boolean; user?: any; isAdmin?: boolean },
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean
): { status: number; body: Record<string, any> } {
  if (!store) {
    return { status: 404, body: { error: 'Tienda no encontrada' } };
  }

  const canViewPrivateData = auth.authenticated && isStoreOwnerOrAdmin(auth, store.userId);
  if (!canViewPrivateData) {
    return {
      status: 200,
      body: {
        success: true,
        store: serializePublicStorefront(store),
      },
    };
  }

  return { status: 200, body: { success: true, store } };
}

export interface UpdateStoreSettingsParams {
  prisma: PrismaClient;
  cleanSlug: string;
  store: StoreSummaryInfo | null;
  auth: { authenticated: boolean; user?: any; isAdmin?: boolean };
  updatedSettings: Record<string, any>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  selfPauseReason: string;
  deleteUnreferencedMediaUrls: (urls: string[]) => Promise<any>;
}

export async function updateStoreSettings(
  params: UpdateStoreSettingsParams
): Promise<{ status: number; body: Record<string, any> }> {
  const {
    prisma,
    cleanSlug,
    store,
    auth,
    updatedSettings,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    selfPauseReason,
    deleteUnreferencedMediaUrls,
  } = params;

  if (!store) {
    return { status: 404, body: { success: false, error: 'Tienda no encontrada' } };
  }

  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No autenticado o sesión expirada' } };
  }

  if (!isStoreOwnerOrAdmin(auth, store.userId)) {
    return {
      status: 403,
      body: {
        success: false,
        error: 'Acceso denegado: No tienes permisos para modificar esta tienda',
      },
    };
  }

  if (!auth.isAdmin && isStoreAdminSuspended(store)) {
    return {
      status: 403,
      body: {
        success: false,
        error: 'Tu cuenta está suspendida por el administrador. Contacta a soporte para reactivarla.',
      },
    };
  }

  let targetUsername = store.username;
  if (updatedSettings.username !== undefined && String(updatedSettings.username).trim() !== '') {
    const cleanNew = String(updatedSettings.username)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]/g, '');
    if (cleanNew && cleanNew !== store.username) {
      targetUsername = cleanNew;
    }
  }

  const storeUpdateData: any = {};
  if (targetUsername !== store.username) storeUpdateData.username = targetUsername;
  if (updatedSettings.businessName !== undefined) storeUpdateData.businessName = updatedSettings.businessName;
  if (updatedSettings.description !== undefined) storeUpdateData.description = updatedSettings.description;
  if (updatedSettings.category !== undefined) storeUpdateData.category = String(updatedSettings.category).trim();
  if (updatedSettings.whatsappNumber !== undefined) storeUpdateData.whatsappNumber = updatedSettings.whatsappNumber;
  if (updatedSettings.isWhatsappVerified !== undefined)
    storeUpdateData.isWhatsappVerified = updatedSettings.isWhatsappVerified;
  if (updatedSettings.personalPhone !== undefined) storeUpdateData.personalPhone = updatedSettings.personalPhone;
  if (updatedSettings.isPersonalPhoneVerified !== undefined)
    storeUpdateData.isPersonalPhoneVerified = updatedSettings.isPersonalPhoneVerified;
  if (updatedSettings.country !== undefined) storeUpdateData.country = updatedSettings.country;
  if (updatedSettings.email !== undefined) storeUpdateData.email = updatedSettings.email;
  if (updatedSettings.address !== undefined) storeUpdateData.address = updatedSettings.address;
  if (updatedSettings.highlightMessage !== undefined)
    storeUpdateData.highlightMessage = updatedSettings.highlightMessage;
  if (updatedSettings.keywords !== undefined) storeUpdateData.keywords = updatedSettings.keywords;
  if (updatedSettings.hasBusinessHours !== undefined)
    storeUpdateData.hasBusinessHours = updatedSettings.hasBusinessHours;
  if (updatedSettings.businessHoursTimezone !== undefined)
    storeUpdateData.businessHoursTimezone = updatedSettings.businessHoursTimezone;
  if (updatedSettings.facebookPage !== undefined) storeUpdateData.facebookPage = updatedSettings.facebookPage;
  if (updatedSettings.instagramUser !== undefined) storeUpdateData.instagramUser = updatedSettings.instagramUser;
  if (updatedSettings.twitterUser !== undefined) storeUpdateData.twitterUser = updatedSettings.twitterUser;
  if (updatedSettings.tiktokUser !== undefined) storeUpdateData.tiktokUser = updatedSettings.tiktokUser;
  if (updatedSettings.primaryColor !== undefined) storeUpdateData.primaryColor = updatedSettings.primaryColor;
  if (updatedSettings.isDarkMode !== undefined) storeUpdateData.isDarkMode = updatedSettings.isDarkMode;
  if (updatedSettings.hideDecimals !== undefined) storeUpdateData.hideDecimals = updatedSettings.hideDecimals;
  if (updatedSettings.groupingMode !== undefined) storeUpdateData.groupingMode = updatedSettings.groupingMode;
  if (updatedSettings.layoutBlock !== undefined) storeUpdateData.layoutBlock = updatedSettings.layoutBlock;
  if (updatedSettings.cajaAskName !== undefined) storeUpdateData.cajaAskName = Boolean(updatedSettings.cajaAskName);
  if (updatedSettings.cajaAskEmail !== undefined) storeUpdateData.cajaAskEmail = Boolean(updatedSettings.cajaAskEmail);
  if (updatedSettings.cajaAskNote !== undefined) storeUpdateData.cajaAskNote = Boolean(updatedSettings.cajaAskNote);
  if (updatedSettings.targetAudience !== undefined)
    storeUpdateData.targetAudience = String(updatedSettings.targetAudience || '').trim();
  if (updatedSettings.websiteUrl !== undefined)
    storeUpdateData.websiteUrl = String(updatedSettings.websiteUrl || '').trim();
  if (updatedSettings.lastPublishedAt !== undefined) {
    const rawPub = String(updatedSettings.lastPublishedAt || '').trim();
    if (!rawPub) {
      storeUpdateData.lastPublishedAt = null;
    } else {
      const parsed = new Date(rawPub);
      storeUpdateData.lastPublishedAt = !Number.isNaN(parsed.getTime()) ? parsed : new Date();
    }
  }
  if (updatedSettings.currency !== undefined) {
    const rawCurr = String(updatedSettings.currency || '')
      .trim()
      .split(/\s+/)[0]
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 3);
    if (rawCurr.length === 3) {
      storeUpdateData.currency = rawCurr;
    }
  }
  if (updatedSettings.webBuilderDraft !== undefined)
    storeUpdateData.webBuilderDraft = updatedSettings.webBuilderDraft ?? undefined;
  if (updatedSettings.webBuilderPublished !== undefined)
    storeUpdateData.webBuilderPublished = updatedSettings.webBuilderPublished ?? undefined;

  if (updatedSettings.isDisabled !== undefined) {
    const nextDisabled = Boolean(updatedSettings.isDisabled);
    storeUpdateData.isDisabled = nextDisabled;
    if (!auth.isAdmin) {
      // El dueño solo puede realizar pausa voluntaria temporal o reactivar esa misma pausa (nunca suspenderse)
      storeUpdateData.disabledReason = nextDisabled ? selfPauseReason : null;
    } else {
      const incomingReason =
        updatedSettings.disabledReason !== undefined
          ? String(updatedSettings.disabledReason || '').trim()
          : '';
      storeUpdateData.disabledReason = nextDisabled
        ? incomingReason ||
          (store.disabledReason && isStoreAdminSuspended(store) ? store.disabledReason : selfPauseReason)
        : null;
    }
  } else if (auth.isAdmin && updatedSettings.disabledReason !== undefined) {
    storeUpdateData.disabledReason = updatedSettings.disabledReason
      ? String(updatedSettings.disabledReason)
      : null;
  }

  const isUpdatingMedia =
    updatedSettings.logoUrl !== undefined ||
    updatedSettings.bannerUrl !== undefined ||
    updatedSettings.mobileBannerUrl !== undefined;
  let previousStoreMedia: {
    logoUrl?: string | null;
    bannerUrl?: string | null;
    mobileBannerUrl?: string | null;
  } | null = null;

  if (isUpdatingMedia && process.env.DATABASE_URL) {
    previousStoreMedia = await findStoreMediaUrlsById(prisma, store.id).catch(() => null);
  }

  if (updatedSettings.logoUrl !== undefined) {
    const clean = (updatedSettings.logoUrl || '').trim();
    storeUpdateData.logoUrl = clean.startsWith('blob:') || clean.startsWith('data:') ? '' : clean;
  }
  if (updatedSettings.bannerUrl !== undefined) {
    const clean = (updatedSettings.bannerUrl || '').trim();
    storeUpdateData.bannerUrl = clean.startsWith('blob:') || clean.startsWith('data:') ? '' : clean;
  }
  if (updatedSettings.mobileBannerUrl !== undefined) {
    const clean = (updatedSettings.mobileBannerUrl || '').trim();
    storeUpdateData.mobileBannerUrl =
      clean.startsWith('blob:') || clean.startsWith('data:') ? '' : clean;
  }

  if (updatedSettings.minOrder !== undefined) {
    if (updatedSettings.minOrder.general !== undefined) {
      storeUpdateData.minOrderGeneral =
        updatedSettings.minOrder.general != null ? Number(updatedSettings.minOrder.general) : 0;
    }
    if ('pickup' in updatedSettings.minOrder) {
      storeUpdateData.minOrderPickup =
        updatedSettings.minOrder.pickup !== undefined && updatedSettings.minOrder.pickup !== null
          ? Number(updatedSettings.minOrder.pickup)
          : null;
    }
    if ('delivery' in updatedSettings.minOrder) {
      storeUpdateData.minOrderDelivery =
        updatedSettings.minOrder.delivery !== undefined && updatedSettings.minOrder.delivery !== null
          ? Number(updatedSettings.minOrder.delivery)
          : null;
    }
  }

  const tasks: Promise<any>[] = [];

  if (Object.keys(storeUpdateData).length > 0) {
    tasks.push(updateStoreSettingsRecord(prisma, store.id, storeUpdateData, targetUsername));
  }

  const hasDatabase = Boolean(process.env.DATABASE_URL);

  // Horarios de atención (1 sola sentencia SQL CTE para los 7 días + franjas horarias)
  if (
    updatedSettings.businessHoursSchedule &&
    Array.isArray(updatedSettings.businessHoursSchedule) &&
    hasDatabase
  ) {
    tasks.push(
      saveStoreBusinessHoursSchedule(prisma, store.id, updatedSettings.businessHoursSchedule)
    );
  }

  // Zonas de envío y plazos normalizadas (Envíos y plazos)
  if (updatedSettings.shippingZones !== undefined && Array.isArray(updatedSettings.shippingZones) && hasDatabase) {
    tasks.push(
      saveStoreShippingZones(prisma, store.id, updatedSettings.shippingZones).catch((e: any) =>
        console.warn('Error saving normalized shipping_zones:', e?.message)
      )
    );
  }

  // Configuración normalizada de pagos y métodos manuales (MetodosDePagoView)
  let removedPaymentQrUrls: string[] = [];
  if (
    updatedSettings.paymentConfig !== undefined &&
    updatedSettings.paymentConfig &&
    typeof updatedSettings.paymentConfig === 'object' &&
    hasDatabase
  ) {
    tasks.push(
      saveStorePaymentConfig(prisma, store.id, updatedSettings.paymentConfig)
        .then((res) => {
          removedPaymentQrUrls = res.removedPaymentQrUrls;
        })
        .catch((e: any) => console.warn('Error saving normalized payment config:', e?.message))
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }

  if (removedPaymentQrUrls.length > 0) {
    await deleteUnreferencedMediaUrls(removedPaymentQrUrls).catch(() => {});
  }

  if (previousStoreMedia) {
    const replacedStoreUrls: string[] = [];
    if (
      updatedSettings.logoUrl !== undefined &&
      previousStoreMedia.logoUrl &&
      previousStoreMedia.logoUrl.trim() !== (storeUpdateData.logoUrl || '')
    ) {
      replacedStoreUrls.push(previousStoreMedia.logoUrl);
    }
    if (
      updatedSettings.bannerUrl !== undefined &&
      previousStoreMedia.bannerUrl &&
      previousStoreMedia.bannerUrl.trim() !== (storeUpdateData.bannerUrl || '')
    ) {
      replacedStoreUrls.push(previousStoreMedia.bannerUrl);
    }
    if (
      updatedSettings.mobileBannerUrl !== undefined &&
      previousStoreMedia.mobileBannerUrl &&
      previousStoreMedia.mobileBannerUrl.trim() !== (storeUpdateData.mobileBannerUrl || '')
    ) {
      replacedStoreUrls.push(previousStoreMedia.mobileBannerUrl);
    }
    if (replacedStoreUrls.length > 0) {
      await deleteUnreferencedMediaUrls(replacedStoreUrls).catch(() => {});
    }
  }

  if (
    storeUpdateData.username !== undefined ||
    storeUpdateData.isDisabled !== undefined ||
    storeUpdateData.disabledReason !== undefined
  ) {
    invalidateStoreLookupCache(cleanSlug);
    invalidateStoreLookupCache(store.id);
    if (targetUsername) invalidateStoreLookupCache(targetUsername);
  }

  return {
    status: 200,
    body: {
      success: true,
      newUsername: targetUsername,
      ...(storeUpdateData.isDisabled !== undefined ? { isDisabled: storeUpdateData.isDisabled } : {}),
      ...(storeUpdateData.disabledReason !== undefined
        ? { disabledReason: storeUpdateData.disabledReason || '' }
        : {}),
    },
  };
}

export async function getStoreProfileSummary(prisma: PrismaClient, storeId: string) {
  return findStoreProfileSummaryById(prisma, storeId);
}

export async function updateStoreProfileForAgent(
  prisma: PrismaClient,
  storeId: string,
  input: StoreSettingsUpdateProfileToolArgs
) {
  const existing = await findStoreProfileSummaryById(prisma, storeId);
  if (!existing) return null;

  const updateData: Record<string, any> = {};
  if (input.businessName !== undefined) updateData.businessName = input.businessName;
  if (input.description !== undefined) updateData.description = input.description;
  if (input.category !== undefined) updateData.category = input.category;
  if (input.whatsappNumber !== undefined) updateData.whatsappNumber = input.whatsappNumber;
  if (input.address !== undefined) updateData.address = input.address;
  if (input.highlightMessage !== undefined) updateData.highlightMessage = input.highlightMessage;
  if (input.primaryColor !== undefined) updateData.primaryColor = input.primaryColor;
  if (input.isDarkMode !== undefined) updateData.isDarkMode = input.isDarkMode;
  if (input.hideDecimals !== undefined) updateData.hideDecimals = input.hideDecimals;

  if (Object.keys(updateData).length > 0) {
    await updateStoreSettingsRecord(prisma, storeId, updateData, existing.username);
    invalidateStoreLookupCache(storeId);
    invalidateStoreLookupCache(existing.username);
  }

  return findStoreProfileSummaryById(prisma, storeId);
}
