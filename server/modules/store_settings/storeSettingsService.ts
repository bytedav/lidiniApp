import { createHash } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { LIDINI_ROOT_DOMAIN, validarNombre } from '../../../lib/reserved';
import { invalidateDomainHostCache } from '../domains/domainsService';
import {
  findAnyStoreByUsernameInRepo,
  findStoreDomainByHostnameInRepo,
  listStoreDomainsInRepo,
  upsertStoreSubdomainInRepo,
} from '../domains/domainsRepo';
import {
  StepTimer,
  buildWeakPayloadEtag,
  bumpStoreEtagVersion,
  createDistributedCache,
  distributedPubSub,
  domainEventBus,
  invalidateStoreFeatureFlagsCache,
  notifyAuthMeStoreInvalidator,
  sanitizeIntegrationConfigForClient,
  type DistributedCacheAdapter,
} from '../../core';
import { getOrCreateChatbotConfig, updateChatbotConfig } from '../../chatbot/chatbotStoreRepo';
import { publishStoreEvent, publishStoreInvalidate, type StoreInvalidateScope } from '../../chatbot/chatbotRealtime';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import {
  cancelAllChatbotDebounceForStore,
  invalidateAllChatbotRuntimeCaches,
} from '../chatbot/chatbotRuntime';
import { mapDbPromotionRow } from '../promotions';
import { serializePublicStorefront, stripLegacyStorefrontStyle } from '../mi_web';
import {
  normalizeServerSchedules,
  normalizeShippingZonesForRead,
  saveStoreBusinessHoursSchedule,
  saveStorePaymentConfig,
  saveStoreShippingZones,
} from '../shipping_payments';
import type { StoreSettingsUpdateProfileToolArgs } from './storeSettingsSchemas';
import {
  ALL_STORE_SECTION_KEYS,
  REMOVED_INTEGRATION_PROVIDER_SET,
  createStoreInvitationInRepo,
  deleteStoreInvitationInRepo,
  findActiveBusinessCategories,
  findBusinessCategoryIdByName,
  findFullStoreByOwnerRaw,
  findFullStoreBySlugPrismaFallback,
  findFullStoreBySlugRaw,
  findPublicStorefrontBySlugPrismaFallback,
  findPublicStorefrontBySlugRaw,
  findStoreMediaUrlsById,
  findStoreProfileSummaryById,
  findStoreSectionsBySlugPrismaFallback,
  findStoreSectionsBySlugRaw,
  findStoreSummaryBySlugOrId,
  markStoreNewsSeenInRepo,
  saveWorkspaceSettingsInRepo,
  updateStoreSettingsRecord,
  type StoreSectionKey,
} from './storeSettingsRepo';
import { createStoreInviteToken } from '../auth/inviteToken';

export type CachedStoreSummary = {
  id: string;
  username: string;
  userId: string;
  isDisabled: boolean;
  disabledReason: string | null;
  suspensionReason: string | null;
};

export type StoreSummaryInfo = {
  id: string;
  username: string;
  userId: string;
  isDisabled: boolean;
  disabledReason: string | null;
  suspensionReason?: string | null;
};

const STORE_LOOKUP_TTL_MS = 30_000;
const PUBLIC_CACHE_TTL_MS = 20_000;
const FULL_STORE_CACHE_TTL_MS = 12_000;
const STORE_SECTIONS_CACHE_TTL_MS = 10_000;
const RUBROS_CACHE_TTL_MS = 5 * 60_000;
const STORE_CACHE_INVALIDATE_CHANNEL = 'lidini:store-cache:invalidate';

type StoreCacheEnvelope = { id: string; username: string; data: any; etag?: string };

const storeLookupCache = createDistributedCache<CachedStoreSummary>({
  namespace: 'store_lookup',
  max: 1000,
  ttlMs: STORE_LOOKUP_TTL_MS,
});
const publicStorefrontCache = createDistributedCache<StoreCacheEnvelope>({
  namespace: 'public_storefront',
  max: 500,
  ttlMs: PUBLIC_CACHE_TTL_MS,
});
const fullStoreCache = createDistributedCache<StoreCacheEnvelope>({
  namespace: 'full_store',
  max: 200,
  ttlMs: FULL_STORE_CACHE_TTL_MS,
});
const storeSectionsCache = createDistributedCache<StoreCacheEnvelope>({
  namespace: 'store_sections',
  max: 400,
  ttlMs: STORE_SECTIONS_CACHE_TTL_MS,
});
const rubrosSharedCache = createDistributedCache<{ data: any[]; expiresAt: number }>({
  namespace: 'rubros_catalog',
  max: 4,
  ttlMs: RUBROS_CACHE_TTL_MS,
});

const storeSummaryInFlight = new Map<string, Promise<StoreSummaryInfo | null>>();
const publicStorefrontInFlight = new Map<string, Promise<any>>();
const fullStoreInFlight = new Map<string, Promise<any>>();
const storeSectionsInFlight = new Map<string, Promise<any>>();
let rubrosInFlight: Promise<any[]> | null = null;
let rubrosCache: { data: any[]; expiresAt: number } | null = null;
const categoryIdByNameCache = new Map<string, { id: string | null; expiresAt: number }>();
let externalStoreCacheInvalidator: ((keyOrId?: string) => void) | null = null;

export function registerStoreCacheInvalidator(invalidator: ((keyOrId?: string) => void) | null) {
  externalStoreCacheInvalidator = invalidator;
}

function primeCategoryIdCacheFromRubros(rubros: any[]) {
  if (!Array.isArray(rubros)) return;
  const expiresAt = Date.now() + RUBROS_CACHE_TTL_MS;
  for (const r of rubros) {
    const clean = String(r?.name || '').trim().toLowerCase();
    if (clean && r?.id) {
      categoryIdByNameCache.set(clean, { id: String(r.id), expiresAt });
    }
  }
}

async function resolveBusinessCategoryIdCached(
  prisma: PrismaClient,
  categoryName: string
): Promise<string | null> {
  const clean = String(categoryName || '').trim();
  if (!clean) return null;
  const low = clean.toLowerCase();
  const cached = categoryIdByNameCache.get(low);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.id;
  }
  const id = await findBusinessCategoryIdByName(prisma, clean);
  categoryIdByNameCache.set(low, { id, expiresAt: Date.now() + RUBROS_CACHE_TTL_MS });
  return id;
}

function primePublicStorefrontCache(store: any, extraKey?: string): StoreCacheEnvelope | null {
  if (!store?.id) return null;
  const entry: StoreCacheEnvelope = {
    id: String(store.id),
    username: String(store.username || ''),
    data: store,
    etag: buildWeakPayloadEtag({ success: true, store }),
  };
  publicStorefrontCache.setSync(String(store.id).toLowerCase(), entry);
  if (store.username) publicStorefrontCache.setSync(String(store.username).toLowerCase(), entry);
  if (extraKey) publicStorefrontCache.setSync(extraKey.toLowerCase(), entry);
  return entry;
}

function primeFullStoreCache(store: any, extraKey?: string): StoreCacheEnvelope | null {
  if (!store?.id) return null;
  const entry: StoreCacheEnvelope = {
    id: String(store.id),
    username: String(store.username || ''),
    data: store,
    etag: buildWeakPayloadEtag(store),
  };
  fullStoreCache.setSync(String(store.id).toLowerCase(), entry);
  if (store.username) fullStoreCache.setSync(String(store.username).toLowerCase(), entry);
  if (extraKey) fullStoreCache.setSync(extraKey.toLowerCase(), entry);
  return entry;
}

export function primeStoreLookupCache(
  s:
    | {
        id: string;
        username?: string | null;
        userId: string;
        isDisabled?: boolean | null;
        disabledReason?: string | null;
        suspensionReason?: string | null;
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
    suspensionReason: s.suspensionReason || null,
  };
  storeLookupCache.setSync(s.id.toLowerCase(), entry);
  if (s.username) storeLookupCache.setSync(s.username.toLowerCase(), entry);
  if (extraKey) storeLookupCache.setSync(extraKey.toLowerCase(), entry);
}

function evictStoreEnvelopeCache(
  cache: DistributedCacheAdapter<StoreCacheEnvelope>,
  aliases: Set<string>,
  sectionFilter?: Set<string>
): string[] {
  const keysToDelete: string[] = [];
  for (const alias of aliases) {
    const direct = cache.getSync(alias);
    if (direct) {
      if (direct.id) aliases.add(direct.id.toLowerCase());
      if (direct.username) aliases.add(direct.username.toLowerCase());
    }
    if (!sectionFilter) {
      keysToDelete.push(alias);
    }
  }
  for (const [k, v] of cache.entries()) {
    const vId = v.id.toLowerCase();
    const vUser = v.username.toLowerCase();
    const matchesStore = aliases.has(vId) || (Boolean(vUser) && aliases.has(vUser));
    if (!matchesStore) continue;

    if (sectionFilter) {
      const sepIdx = k.indexOf('::');
      if (sepIdx !== -1) {
        const cachedSections = k.slice(sepIdx + 2).split(',');
        const hasOverlap = cachedSections.some((sec) => sectionFilter.has(sec));
        if (!hasOverlap) continue;
      }
    }
    keysToDelete.push(k);
  }

  for (const k of keysToDelete) {
    cache.deleteSync(k);
  }
  return keysToDelete;
}

const PUBLIC_STOREFRONT_SCOPES = new Set<string>([
  'all',
  'core',
  'settings',
  'shipping',
  'payment',
  'catalog',
  'promotions',
]);

const CHATBOT_CONTEXT_SCOPES = new Set<string>([
  'all',
  'core',
  'settings',
  'shipping',
  'payment',
  'catalog',
  'promotions',
  'workspace',
]);

function applyLocalScopedCacheInvalidation(
  keyOrId?: string,
  scopes?: StoreInvalidateScope[],
  extraAliases?: string[]
) {
  const hasExplicitScopes = Array.isArray(scopes) && scopes.length > 0 && !scopes.includes('all');
  const scopeSet = hasExplicitScopes ? new Set<string>(scopes) : null;
  const shouldInvalidateChatbot =
    !scopeSet || Array.from(scopeSet).some((s) => CHATBOT_CONTEXT_SCOPES.has(s));

  if (shouldInvalidateChatbot) {
    try {
      externalStoreCacheInvalidator?.(keyOrId);
    } catch {
      // ignore before initialization
    }
  }

  if (!keyOrId && (!extraAliases || extraAliases.length === 0)) {
    storeLookupCache.clear();
    publicStorefrontCache.clear();
    fullStoreCache.clear();
    storeSectionsCache.clear();
    bumpStoreEtagVersion();
    notifyAuthMeStoreInvalidator(null);
    return;
  }

  const aliases = new Set<string>();
  if (keyOrId) {
    const low = keyOrId.toLowerCase().trim();
    if (low) aliases.add(low);
  }
  if (Array.isArray(extraAliases)) {
    for (const a of extraAliases) {
      const low = String(a || '').toLowerCase().trim();
      if (low) aliases.add(low);
    }
  }

  for (const alias of Array.from(aliases)) {
    const hit = storeLookupCache.getSync(alias);
    if (hit) {
      aliases.add(hit.id.toLowerCase());
      if (hit.username) aliases.add(hit.username.toLowerCase());
    }
  }

  // `storeLookupCache` stores lightweight identity & suspension status; only evict when core/all changes
  if (!scopeSet || scopeSet.has('core')) {
    for (const alias of aliases) {
      storeLookupCache.deleteSync(alias);
    }
  }

  // Full store cache contains aggregate sections; evict matching store aliases
  evictStoreEnvelopeCache(fullStoreCache, aliases);

  // Public storefront cache does not contain orders/visits/balance/workspace/contacts
  if (!scopeSet || Array.from(scopeSet).some((s) => PUBLIC_STOREFRONT_SCOPES.has(s))) {
    evictStoreEnvelopeCache(publicStorefrontCache, aliases);
  }

  // Section cache: evict ONLY the sections touched by the write (or all sections when unscoped)
  let sectionOverlapSet: Set<string> | undefined;
  if (scopeSet) {
    sectionOverlapSet = new Set<string>(scopeSet);
    if (scopeSet.has('core')) sectionOverlapSet.add('settings');
    if (scopeSet.has('settings')) sectionOverlapSet.add('core');
  }
  evictStoreEnvelopeCache(storeSectionsCache, aliases, sectionOverlapSet);

  if (!scopeSet || scopeSet.has('catalog')) {
    for (const alias of aliases) bumpStoreEtagVersion(`catalog:${alias}`);
  }
  if (!scopeSet || scopeSet.has('orders')) {
    for (const alias of aliases) bumpStoreEtagVersion(`orders:${alias}`);
  }
  if (!scopeSet || scopeSet.has('core') || scopeSet.has('settings') || scopeSet.has('workspace')) {
    notifyAuthMeStoreInvalidator(aliases);
  }
}

distributedPubSub.subscribe(
  STORE_CACHE_INVALIDATE_CHANNEL,
  (msg: { keyOrId?: string; scopes?: StoreInvalidateScope[]; extraAliases?: string[] }) => {
    if (!msg) return;
    applyLocalScopedCacheInvalidation(msg.keyOrId, msg.scopes, msg.extraAliases);
  }
);

export function invalidateStoreLookupCache(
  keyOrId?: string,
  scopes?: StoreInvalidateScope[],
  extraAliases?: string[]
) {
  applyLocalScopedCacheInvalidation(keyOrId, scopes, extraAliases);
  if (distributedPubSub.isRedisEnabled()) {
    void distributedPubSub.publish(STORE_CACHE_INVALIDATE_CHANNEL, {
      ...(keyOrId ? { keyOrId } : {}),
      ...(scopes ? { scopes } : {}),
      ...(extraAliases ? { extraAliases } : {}),
    });
  }
}

export function invalidateRubrosCache() {
  rubrosCache = null;
  categoryIdByNameCache.clear();
  rubrosSharedCache.deleteSync('active');
}

export async function getCachedStoreSummary(
  prisma: PrismaClient,
  slugOrId: string
): Promise<StoreSummaryInfo | null> {
  const cleanSlug = (slugOrId || '').toLowerCase().trim();
  if (!cleanSlug) return null;
  const hit = await storeLookupCache.get(cleanSlug);
  if (hit) {
    return hit;
  }
  const pending = storeSummaryInFlight.get(cleanSlug);
  if (pending) return pending;

  const task = (async (): Promise<StoreSummaryInfo | null> => {
    const store = await findStoreSummaryBySlugOrId(prisma, cleanSlug);
    if (!store) return null;
    primeStoreLookupCache(store, cleanSlug);
    return {
      id: store.id,
      username: store.username,
      userId: store.userId,
      isDisabled: Boolean(store.isDisabled),
      disabledReason: store.disabledReason || null,
      suspensionReason: (store as any).suspensionReason || null,
    };
  })().finally(() => {
    storeSummaryInFlight.delete(cleanSlug);
  });

  storeSummaryInFlight.set(cleanSlug, task);
  return task;
}

export async function getActiveRubros(prisma: PrismaClient, forceFresh = false) {
  if (!forceFresh && rubrosCache && rubrosCache.expiresAt > Date.now()) {
    return rubrosCache.data;
  }
  if (!forceFresh) {
    const shared = await rubrosSharedCache.get('active');
    if (shared && shared.expiresAt > Date.now()) {
      rubrosCache = shared;
      primeCategoryIdCacheFromRubros(shared.data);
      return shared.data;
    }
  }
  if (!forceFresh && rubrosInFlight) return rubrosInFlight;
  const task = findActiveBusinessCategories(prisma)
    .then((rubros) => {
      const payload = { data: rubros, expiresAt: Date.now() + RUBROS_CACHE_TTL_MS };
      rubrosCache = payload;
      rubrosSharedCache.setSync('active', payload);
      primeCategoryIdCacheFromRubros(rubros);
      return rubros;
    })
    .finally(() => {
      rubrosInFlight = null;
    });
  rubrosInFlight = task;
  return task;
}

function filterActiveStoreIntegrations(integrations: any): any[] {
  if (!Array.isArray(integrations)) return [];
  return integrations
    .filter((item: any) => {
      const key = String(item?.providerKey || item?.provider || '')
        .trim()
        .toLowerCase();
      return (
        Boolean(key) &&
        !key.startsWith('__module:') &&
        !REMOVED_INTEGRATION_PROVIDER_SET.has(key)
      );
    })
    .map((item: any) => ({
      ...item,
      configJson: sanitizeIntegrationConfigForClient(item?.configJson),
    }));
}

export function normalizeAllowedOriginUrl(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s || s === '*' || s.includes('*')) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.protocol === 'http:') {
      const host = u.hostname.toLowerCase();
      const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
      if (!isLocal) return null;
    }
    return u.origin.toLowerCase();
  } catch {
    return null;
  }
}

function normalizeAllowedOriginsList(rawList: unknown): string[] {
  if (!Array.isArray(rawList)) return [];
  return Array.from(
    new Set(
      rawList
        .map((item) => normalizeAllowedOriginUrl(item))
        .filter((v): v is string => Boolean(v))
    )
  ).slice(0, 30);
}

function sanitizeApiKeysForRead(rawKeys: any): any[] {
  if (!Array.isArray(rawKeys)) return [];
  return rawKeys.map((ak: any) => {
    const isPublishable =
      ak?.keyType === 'publishable' || String(ak?.prefix || '').startsWith('pk_live_');
    return {
      ...ak,
      keyType: isPublishable ? 'publishable' : 'secret',
      publicKey: isPublishable ? (ak?.publicKey || null) : null,
      allowedOrigins: isPublishable ? normalizeAllowedOriginsList(ak?.allowedOrigins) : [],
    };
  });
}

const PLACEHOLDER_OWNER_EMAIL = 'contacto@lidini.com';
const GENERIC_OWNER_NAMES = new Set(['mi tienda', 'administrador', 'propietario', '']);

function normalizeWorkspaceMembersForRead(
  rawMembers: any[] | undefined | null,
  storeInfo: {
    id?: string | null;
    userId?: string | null;
    businessName?: string | null;
    email?: string | null;
    personalPhone?: string | null;
    whatsappNumber?: string | null;
  },
  ownerUser?: {
    id?: string | null;
    email?: string | null;
    fullName?: string | null;
    phone?: string | null;
  } | null
): any[] {
  const realOwnerEmail = String(ownerUser?.email || storeInfo.email || '')
    .trim()
    .toLowerCase();
  const ownerFullName = String(ownerUser?.fullName || '').trim();
  const storeBusinessName = String(storeInfo.businessName || '').trim();
  const resolvedOwnerName =
    ownerFullName ||
    storeBusinessName ||
    (realOwnerEmail ? realOwnerEmail.split('@')[0] : 'Propietario');
  const resolvedOwnerPhone = String(
    ownerUser?.phone || storeInfo.personalPhone || storeInfo.whatsappNumber || ''
  ).trim();

  const membersList = Array.isArray(rawMembers) ? rawMembers : [];
  const normalized: any[] = [];
  const seenEmails = new Set<string>();

  for (const raw of membersList) {
    if (!raw || typeof raw !== 'object') continue;
    const cleanEmail = String(raw.email || '').trim().toLowerCase();
    if (!cleanEmail) continue;

    if (
      cleanEmail === PLACEHOLDER_OWNER_EMAIL &&
      realOwnerEmail &&
      realOwnerEmail !== PLACEHOLDER_OWNER_EMAIL
    ) {
      continue;
    }

    const isOwnerByEmail = Boolean(realOwnerEmail && cleanEmail === realOwnerEmail);
    const isOwnerRow = isOwnerByEmail || (Boolean(raw.isOwner) && !realOwnerEmail);
    if (seenEmails.has(cleanEmail)) continue;
    seenEmails.add(cleanEmail);

    const userFullName = String(raw.userFullName || raw.user?.fullName || '').trim();
    const userPhone = String(raw.userPhone || raw.user?.phone || '').trim();
    const rawName = String(raw.name || '').trim();
    const cleanName = isOwnerRow
      ? ownerFullName ||
        (rawName && !GENERIC_OWNER_NAMES.has(rawName.toLowerCase()) ? rawName : resolvedOwnerName)
      : userFullName || rawName || cleanEmail.split('@')[0];
    const cleanPhone = String(
      raw.phone || userPhone || (isOwnerRow ? resolvedOwnerPhone : '') || ''
    ).trim();

    const { userFullName: _ufn, userPhone: _up, user: _u, ...rest } = raw;
    const resolvedRole: 'Admin' | 'Usuario' = isOwnerRow
      ? 'Admin'
      : raw.role === 'Admin'
        ? 'Admin'
        : 'Usuario';
    const resolvedStatus: 'active' | 'pending' = isOwnerRow
      ? 'active'
      : raw.status === 'pending'
        ? 'pending'
        : 'active';
    const resolvedInviteToken =
      resolvedStatus === 'pending' && storeInfo.id && raw.id
        ? createStoreInviteToken({
            memberId: String(raw.id),
            storeId: String(storeInfo.id),
            email: cleanEmail,
            role: resolvedRole,
            invitedAt: raw.invitedAt || null,
          })
        : undefined;
    normalized.push({
      ...rest,
      userId: raw.userId || (isOwnerRow ? ownerUser?.id || storeInfo.userId || null : null),
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      role: resolvedRole,
      status: resolvedStatus,
      isOwner: isOwnerRow,
      ...(resolvedInviteToken ? { inviteToken: resolvedInviteToken } : {}),
    });
  }

  if (realOwnerEmail && !seenEmails.has(realOwnerEmail)) {
    normalized.unshift({
      id: `owner-${ownerUser?.id || storeInfo.userId || realOwnerEmail}`,
      userId: ownerUser?.id || storeInfo.userId || null,
      grantedByUserId: null,
      name: resolvedOwnerName,
      email: realOwnerEmail,
      phone: resolvedOwnerPhone,
      role: 'Admin',
      status: 'active',
      isOwner: true,
      invitedAt: null,
      acceptedAt: null,
      createdAt: null,
    });
  }

  normalized.sort((a, b) => Number(Boolean(b.isOwner)) - Number(Boolean(a.isOwner)));
  return normalized;
}

export function mapSqlRowToPublicStorefront(r: any) {
  if (!r || !r.store) return null;
  const isStoreUnavailable = Boolean(r.store.isDisabled);
  const rawPaymentConfig = r.paymentConfig;
  const sanitizedPaymentConfig = rawPaymentConfig
    ? {
        onlinePaymentEnabled: Boolean(rawPaymentConfig.onlinePaymentEnabled),
        mercadoPagoConnected: Boolean(rawPaymentConfig.mercadoPagoConnected),
        qrAttachmentEnabled: Boolean(rawPaymentConfig.qrAttachmentEnabled),
        qrImages: Array.isArray(rawPaymentConfig.qrImages) ? rawPaymentConfig.qrImages : [],
        manualMethods: Array.isArray(rawPaymentConfig.manualMethods)
          ? rawPaymentConfig.manualMethods
              .filter((m: any) => m && m.isActive !== false)
              .map((m: any) => ({
                ...m,
                qrAttachmentEnabled: Boolean(m.qrAttachmentEnabled),
                qrImages: Array.isArray(m.qrImages) ? m.qrImages : [],
              }))
          : [],
      }
    : null;

  return {
    ...r.store,
    products: isStoreUnavailable ? [] : r.products || [],
    categories: isStoreUnavailable ? [] : r.categories || [],
    brands: isStoreUnavailable ? [] : r.brands || [],
    schedules: normalizeServerSchedules(r.schedules || []),
    promotions:
      isStoreUnavailable || !Array.isArray(r.promotions)
        ? []
        : r.promotions.map(mapDbPromotionRow).filter((p: any) => p && p.isActive !== false),
    subscription: r.subscription || null,
    webBuilderPublished: stripLegacyStorefrontStyle(r.store.webBuilderPublished) || null,
    shippingZones: normalizeShippingZonesForRead(r.shippingZones || []),
    paymentConfig: sanitizedPaymentConfig,
    transactions: [],
    orders: [],
    visits: [],
    customers: [],
    members: [],
    mayaNumbers: [],
    billingCards: [],
    apiKeys: [],
    integrations: [],
  };
}

export async function fetchPublicStorefrontEnvelopeBySlug(
  prisma: PrismaClient,
  cleanSlug: string
): Promise<{ store: any; etag?: string } | null> {
  const key = (cleanSlug || '').toLowerCase().trim();
  if (!key) return null;
  const hit = await publicStorefrontCache.get(key);
  if (hit) {
    return { store: hit.data, etag: hit.etag };
  }
  const pending = publicStorefrontInFlight.get(key);
  if (pending) return pending;

  const task = (async () => {
    if (!process.env.DATABASE_URL) return null;
    try {
      const row = await findPublicStorefrontBySlugRaw(prisma, key);
      const mapped = mapSqlRowToPublicStorefront(row);
      if (!mapped) return null;
      const entry = primePublicStorefrontCache(mapped, key);
      return { store: mapped, etag: entry?.etag };
    } catch (err) {
      console.warn('SQL publicStorefront lookup failed, using Prisma fallback:', err);
      const fallbackStore = await findPublicStorefrontBySlugPrismaFallback(prisma, key);
      if (!fallbackStore) return null;
      const mpCred = (fallbackStore as any).mercadoPagoCredential;
      const hasActiveMpCred = Boolean(mpCred && mpCred.status === 'active');
      const { mercadoPagoCredential: _omitMp, ...safeFallbackStore } = fallbackStore as any;
      const serialized = serializePublicStorefront({
        ...safeFallbackStore,
        paymentConfig: safeFallbackStore.paymentConfig
          ? {
              ...safeFallbackStore.paymentConfig,
              onlinePaymentEnabled:
                hasActiveMpCred && Boolean(safeFallbackStore.paymentConfig.onlinePaymentEnabled),
              mercadoPagoConnected: hasActiveMpCred,
            }
          : null,
        schedules: normalizeServerSchedules(fallbackStore.schedules || []),
        products: (fallbackStore.products || []).map((pr: any) => {
          const primaryName = pr.category?.name || 'General';
          const links = Array.isArray(pr.productCategories) ? pr.productCategories : [];
          return {
            ...pr,
            categoryName: primaryName,
            brandId: pr.brandId ? String(pr.brandId) : null,
            brandName: pr.brand?.name || null,
            categoryIds: Array.from(
              new Set([pr.categoryId, ...links.map((l: any) => l?.categoryId)].filter(Boolean))
            ),
            categoryNames: Array.from(
              new Set([primaryName, ...links.map((l: any) => l?.category?.name)].filter(Boolean))
            ),
          };
        }),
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
      });
      const entry = primePublicStorefrontCache(serialized, key);
      return { store: serialized, etag: entry?.etag };
    }
  })().finally(() => {
    publicStorefrontInFlight.delete(key);
  });

  publicStorefrontInFlight.set(key, task);
  return task;
}

export async function fetchPublicStorefrontBySlug(prisma: PrismaClient, cleanSlug: string) {
  const env = await fetchPublicStorefrontEnvelopeBySlug(prisma, cleanSlug);
  return env?.store ?? null;
}

export function mapSqlRowToFullStore(r: any) {
  if (!r || !r.store) return null;
  return {
    ...r.store,
    products: r.products || [],
    categories: r.categories || [],
    brands: r.brands || [],
    schedules: normalizeServerSchedules(r.schedules || []),
    promotions: Array.isArray(r.promotions)
      ? r.promotions.map(mapDbPromotionRow).filter(Boolean)
      : [],
    subscription: r.subscription || null,
    transactions: r.transactions || [],
    orders: r.orders || [],
    visits: r.visits || [],
    customers: r.customers || [],
    shippingZones: normalizeShippingZonesForRead(r.shippingZones || []),
    paymentConfig: r.paymentConfig || null,
    members: normalizeWorkspaceMembersForRead(r.members, r.store, r.ownerUser),
    mayaNumbers: Array.isArray(r.mayaNumbers) ? r.mayaNumbers : [],
    billingCards: Array.isArray(r.billingCards) ? r.billingCards : [],
    apiKeys: sanitizeApiKeysForRead(r.apiKeys),
    integrations: filterActiveStoreIntegrations(r.integrations),
    domains: Array.isArray(r.domains) ? r.domains : [],
  };
}

export async function fetchFullStoreEnvelopeBySlug(
  prisma: PrismaClient,
  cleanSlug: string
): Promise<{ store: any; etag?: string } | null> {
  if (!process.env.DATABASE_URL) return null;
  const key = (cleanSlug || '').toLowerCase().trim();
  if (!key) return null;
  const cached = await fullStoreCache.get(key);
  if (cached) return { store: cached.data, etag: cached.etag };
  const pending = fullStoreInFlight.get(key);
  if (pending) return pending;

  const task = (async () => {
    try {
      const row = await findFullStoreBySlugRaw(prisma, key);
      const mapped = mapSqlRowToFullStore(row);
      if (!mapped) return null;
      const entry = primeFullStoreCache(mapped, key);
      return { store: mapped, etag: entry?.etag };
    } catch (err) {
      console.warn('SQL fullStore lookup failed, using Prisma fallback:', err);
      const fallbackStore = await findFullStoreBySlugPrismaFallback(prisma, key);
    if (!fallbackStore) return null;
    const {
      adminNotes: _omitAdminNotes,
      mercadoPagoCredential: mpCred,
      user: ownerUser,
      ...safeFallbackStore
    } = fallbackStore as any;
    const hasActiveMpCred = Boolean(mpCred && mpCred.status === 'active');
    const normalizedFallbackPaymentConfig = safeFallbackStore.paymentConfig
      ? {
          ...safeFallbackStore.paymentConfig,
          onlinePaymentEnabled:
            hasActiveMpCred && Boolean(safeFallbackStore.paymentConfig.onlinePaymentEnabled),
          mercadoPagoConnected: hasActiveMpCred,
          mercadoPagoAccountLabel: hasActiveMpCred ? String(mpCred.accountLabel || '') : '',
          mercadoPagoConnectedAt: hasActiveMpCred && mpCred.connectedAt ? mpCred.connectedAt : null,
        }
      : null;
    const storeTz =
      String((safeFallbackStore as any).businessHoursTimezone || '').trim() || 'America/Lima';
    const formatVisitDay = (dt: Date) => {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: storeTz,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(dt);
      } catch {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Lima',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(dt);
      }
    };
    const visitDayCounts = new Map<string, number>();
    for (const v of fallbackStore.visits || []) {
      const dt = v.visitedAt instanceof Date ? v.visitedAt : new Date(String(v.visitedAt));
      if (!Number.isNaN(dt.getTime())) {
        const dayStr = formatVisitDay(dt);
        visitDayCounts.set(dayStr, (visitDayCounts.get(dayStr) || 0) + 1);
      }
    }
    const aggregatedVisits = Array.from(visitDayCounts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([dayStr, count]) => ({
        id: `day_${dayStr}`,
        day: dayStr,
        visitedAt: `${dayStr}T12:00:00.000Z`,
        count,
      }));
    const result = {
      ...safeFallbackStore,
      shippingZones: normalizeShippingZonesForRead((safeFallbackStore as any).shippingZones || []),
      paymentConfig: normalizedFallbackPaymentConfig,
      visits: aggregatedVisits,
      customers: [],
      schedules: normalizeServerSchedules(fallbackStore.schedules || []),
      products: fallbackStore.products.map((pr: any) => {
        const primaryName = pr.category?.name || 'General';
        const links = Array.isArray(pr.productCategories) ? pr.productCategories : [];
        return {
          ...pr,
          categoryName: primaryName,
          brandId: pr.brandId ? String(pr.brandId) : null,
          brandName: pr.brand?.name || null,
          categoryIds: Array.from(
            new Set([pr.categoryId, ...links.map((l: any) => l?.categoryId)].filter(Boolean))
          ),
          categoryNames: Array.from(
            new Set([primaryName, ...links.map((l: any) => l?.category?.name)].filter(Boolean))
          ),
        };
      }),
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
      members: normalizeWorkspaceMembersForRead((fallbackStore as any).members, fallbackStore, ownerUser),
      apiKeys: sanitizeApiKeysForRead((fallbackStore as any).apiKeys),
      integrations: filterActiveStoreIntegrations((fallbackStore as any).integrations),
    };
    const entry = primeFullStoreCache(result, key);
    return { store: result, etag: entry?.etag };
    }
  })().finally(() => {
    fullStoreInFlight.delete(key);
  });

  fullStoreInFlight.set(key, task);
  return task;
}

export async function fetchFullStoreBySlug(prisma: PrismaClient, cleanSlug: string) {
  const env = await fetchFullStoreEnvelopeBySlug(prisma, cleanSlug);
  return env?.store ?? null;
}

const VALID_STORE_SECTION_SET = new Set<string>(ALL_STORE_SECTION_KEYS);

export function parseRequestedStoreSections(raw: unknown): StoreSectionKey[] {
  if (!raw) return [];
  const rawList = Array.isArray(raw)
    ? raw.flatMap((v) => String(v || '').split(','))
    : String(raw).split(',');
  const deduped = new Set<StoreSectionKey>();
  for (const token of rawList) {
    const clean = token.trim().toLowerCase();
    if (VALID_STORE_SECTION_SET.has(clean)) {
      deduped.add(clean as StoreSectionKey);
    }
  }
  return Array.from(deduped).sort();
}

export async function fetchStoreSectionsEnvelopeBySlug(
  prisma: PrismaClient,
  cleanSlug: string,
  sections: StoreSectionKey[]
): Promise<{ store: any; etag?: string } | null> {
  if (!process.env.DATABASE_URL || sections.length === 0) return null;
  const key = (cleanSlug || '').toLowerCase().trim();
  if (!key) return null;

  const fullCached = await fullStoreCache.get(key);
  if (fullCached) {
    return { store: fullCached.data, etag: fullCached.etag };
  }

  const normalizedSections = [...sections].sort();
  const cacheKey = `${key}::${normalizedSections.join(',')}`;
  const sectionHit = await storeSectionsCache.get(cacheKey);
  if (sectionHit) {
    return { store: sectionHit.data, etag: sectionHit.etag };
  }
  const pending = storeSectionsInFlight.get(cacheKey);
  if (pending) return pending;

  const sectionSet = new Set<StoreSectionKey>(normalizedSections);

  const task = (async () => {
    try {
      const r = await findStoreSectionsBySlugRaw(prisma, key, normalizedSections);
      if (!r || !r._store_id) return null;
      const partial: Record<string, any> = r.store
        ? { ...r.store }
        : {
            id: r._store_id,
            username: r._store_username,
            userId: r._store_user_id,
            balance: r._store_balance,
            isDisabled: Boolean(r._store_is_disabled),
            disabledReason: r._store_disabled_reason ?? null,
            suspensionReason: r._store_suspension_reason ?? null,
          };
      if (sectionSet.has('core') || sectionSet.has('settings')) {
        partial.subscription = r.subscription || null;
        partial.domains = Array.isArray(r.domains) ? r.domains : [];
      }
      if (sectionSet.has('catalog')) {
        partial.products = r.products || [];
        partial.categories = r.categories || [];
        partial.brands = r.brands || [];
      }
      if (sectionSet.has('settings')) {
        partial.schedules = normalizeServerSchedules(r.schedules || []);
      }
      if (sectionSet.has('promotions')) {
        partial.promotions = Array.isArray(r.promotions)
          ? r.promotions.map(mapDbPromotionRow).filter(Boolean)
          : [];
      }
      if (sectionSet.has('balance')) {
        partial.transactions = r.transactions || [];
      }
      if (sectionSet.has('orders')) {
        partial.orders = r.orders || [];
      }
      if (sectionSet.has('visits')) {
        partial.visits = r.visits || [];
      }
      if (sectionSet.has('shipping')) {
        partial.shippingZones = normalizeShippingZonesForRead(r.shippingZones || []);
      }
      if (sectionSet.has('payment')) {
        partial.paymentConfig = r.paymentConfig || null;
      }
      if (sectionSet.has('workspace')) {
        const storeInfoForMembers = r.store || {
          id: r._store_id,
          userId: r._store_user_id,
          businessName: r._store_business_name,
          email: r._store_email,
          personalPhone: r._store_personal_phone,
          whatsappNumber: r._store_whatsapp_number,
        };
        partial.members = normalizeWorkspaceMembersForRead(
          r.members,
          storeInfoForMembers,
          r.ownerUser
        );
        partial.mayaNumbers = Array.isArray(r.mayaNumbers) ? r.mayaNumbers : [];
        partial.billingCards = Array.isArray(r.billingCards) ? r.billingCards : [];
        partial.apiKeys = sanitizeApiKeysForRead(r.apiKeys);
        partial.integrations = filterActiveStoreIntegrations(r.integrations);
      }

      const etag = buildWeakPayloadEtag(partial);
      storeSectionsCache.setSync(cacheKey, {
        id: String(partial.id),
        username: String(partial.username || ''),
        data: partial,
        etag,
      });
      return { store: partial, etag };
    } catch (err) {
      console.warn('SQL partitioned store lookup failed, using Prisma fallback:', err);
      const fb = await findStoreSectionsBySlugPrismaFallback(prisma, key, normalizedSections);
      if (!fb) return null;
      const {
        adminNotes: _omitNotes,
        mercadoPagoCredential: mpCred,
        user: ownerUser,
        ...safeFb
      } = fb as any;
      const partial: Record<string, any> =
        sectionSet.has('core') || sectionSet.has('settings')
          ? { ...safeFb }
          : {
              id: safeFb.id,
              username: safeFb.username,
              userId: safeFb.userId,
              balance: safeFb.balance,
              isDisabled: Boolean(safeFb.isDisabled),
              disabledReason: safeFb.disabledReason ?? null,
              suspensionReason: safeFb.suspensionReason ?? null,
            };

      if (sectionSet.has('core') || sectionSet.has('settings')) {
        partial.subscription = fb.subscription
          ? {
              ...fb.subscription,
              planName: `PLAN_${String(fb.subscription.planConfig?.planKey || 'gratuito').toUpperCase()}`,
              productLimit: fb.subscription.planConfig?.productLimit ?? null,
              planConfigName: fb.subscription.planConfig?.name,
              planKey: fb.subscription.planConfig?.planKey,
            }
          : null;
      }
      if (sectionSet.has('catalog')) {
        partial.products = (fb.products || []).map((pr: any) => {
          const primaryName = pr.category?.name || 'General';
          const links = Array.isArray(pr.productCategories) ? pr.productCategories : [];
          return {
            ...pr,
            categoryName: primaryName,
            brandId: pr.brandId ? String(pr.brandId) : null,
            brandName: pr.brand?.name || null,
            categoryIds: Array.from(
              new Set([pr.categoryId, ...links.map((l: any) => l?.categoryId)].filter(Boolean))
            ),
            categoryNames: Array.from(
              new Set([primaryName, ...links.map((l: any) => l?.category?.name)].filter(Boolean))
            ),
          };
        });
        partial.categories = fb.categories || [];
        partial.brands = fb.brands || [];
      }
      if (sectionSet.has('settings')) {
        partial.schedules = normalizeServerSchedules(fb.schedules || []);
      }
      if (sectionSet.has('promotions')) {
        partial.promotions = Array.isArray((fb as any).promotions)
          ? (fb as any).promotions.map(mapDbPromotionRow).filter(Boolean)
          : [];
      }
      if (sectionSet.has('balance')) {
        partial.transactions = fb.transactions || [];
      }
      if (sectionSet.has('orders')) {
        partial.orders = fb.orders || [];
      }
      if (sectionSet.has('visits')) {
        const storeTz =
          String((safeFb as any).businessHoursTimezone || '').trim() || 'America/Lima';
        const formatVisitDay = (dt: Date) => {
          try {
            return new Intl.DateTimeFormat('en-CA', {
              timeZone: storeTz,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(dt);
          } catch {
            return new Intl.DateTimeFormat('en-CA', {
              timeZone: 'America/Lima',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(dt);
          }
        };
        const visitDayCounts = new Map<string, number>();
        for (const v of fb.visits || []) {
          const dt = v.visitedAt instanceof Date ? v.visitedAt : new Date(String(v.visitedAt));
          if (!Number.isNaN(dt.getTime())) {
            const dayStr = formatVisitDay(dt);
            visitDayCounts.set(dayStr, (visitDayCounts.get(dayStr) || 0) + 1);
          }
        }
        partial.visits = Array.from(visitDayCounts.entries())
          .sort((a, b) => b[0].localeCompare(a[0]))
          .map(([dayStr, count]) => ({
            id: `day_${dayStr}`,
            day: dayStr,
            visitedAt: `${dayStr}T12:00:00.000Z`,
            count,
          }));
      }
      if (sectionSet.has('shipping')) {
        partial.shippingZones = normalizeShippingZonesForRead((safeFb as any).shippingZones || []);
      }
      if (sectionSet.has('payment')) {
        const hasActiveMpCred = Boolean(mpCred && mpCred.status === 'active');
        partial.paymentConfig = safeFb.paymentConfig
          ? {
              ...safeFb.paymentConfig,
              onlinePaymentEnabled:
                hasActiveMpCred && Boolean(safeFb.paymentConfig.onlinePaymentEnabled),
              mercadoPagoConnected: hasActiveMpCred,
              mercadoPagoAccountLabel: hasActiveMpCred ? String(mpCred.accountLabel || '') : '',
              mercadoPagoConnectedAt: hasActiveMpCred && mpCred.connectedAt ? mpCred.connectedAt : null,
            }
          : null;
      }
      if (sectionSet.has('workspace')) {
        partial.members = normalizeWorkspaceMembersForRead(safeFb.members, safeFb, ownerUser);
        partial.mayaNumbers = Array.isArray(safeFb.mayaNumbers) ? safeFb.mayaNumbers : [];
        partial.billingCards = Array.isArray(safeFb.billingCards) ? safeFb.billingCards : [];
        partial.apiKeys = sanitizeApiKeysForRead(safeFb.apiKeys);
        partial.integrations = filterActiveStoreIntegrations(safeFb.integrations);
      }

      const etag = buildWeakPayloadEtag(partial);
      storeSectionsCache.setSync(cacheKey, {
        id: String(partial.id),
        username: String(partial.username || ''),
        data: partial,
        etag,
      });
      return { store: partial, etag };
    }
  })().finally(() => {
    storeSectionsInFlight.delete(cacheKey);
  });

  storeSectionsInFlight.set(cacheKey, task);
  return task;
}

export async function fetchStoreSectionsBySlug(
  prisma: PrismaClient,
  cleanSlug: string,
  sections: StoreSectionKey[]
) {
  const env = await fetchStoreSectionsEnvelopeBySlug(prisma, cleanSlug, sections);
  return env?.store ?? null;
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
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean
): { status: number; body: Record<string, any> } {
  if (!store) {
    return { status: 404, body: { error: 'Tienda no encontrada' } };
  }

  const canViewPrivateData =
    auth.authenticated && isStoreOwnerOrAdmin(auth, store.userId, store.id);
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
  originClientId?: string | null;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreOwnerOnly?: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  selfPauseReason: string;
  deleteUnreferencedMediaUrls: (urls: string[]) => Promise<any>;
}

const storeSettingsWriteQueueByStoreId = new Map<string, Promise<unknown>>();

function enqueueStoreSettingsWrite<T>(storeId: string, task: () => Promise<T>): Promise<T> {
  const previous = storeSettingsWriteQueueByStoreId.get(storeId) || Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const cleanup = next.finally(() => {
    if (storeSettingsWriteQueueByStoreId.get(storeId) === cleanup) {
      storeSettingsWriteQueueByStoreId.delete(storeId);
    }
  });
  storeSettingsWriteQueueByStoreId.set(storeId, cleanup);
  return next;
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
      originClientId,
      isStoreOwnerOrAdmin,
      isStoreManagerOrAdmin,
      isStoreOwnerOnly,
      isStoreAdminSuspended,
      deleteUnreferencedMediaUrls,
    } = params;

  const timer = new StepTimer('updateStoreSettings');

  try {
    if (!store) {
      return { status: 404, body: { success: false, error: 'Tienda no encontrada' } };
    }

    if (!auth.authenticated || !auth.user) {
      return { status: 401, body: { success: false, error: 'No autenticado o sesión expirada' } };
    }

    const canManageStore = (isStoreManagerOrAdmin || isStoreOwnerOrAdmin)(
      auth,
      store.userId,
      store.id
    );
    if (!canManageStore) {
      return {
        status: 403,
        body: {
          success: false,
          error: 'Acceso denegado: Solo propietarios o administradores pueden modificar esta configuración',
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

    const isOwnerOrPlatformAdmin = isStoreOwnerOnly
      ? isStoreOwnerOnly(auth, store.userId)
      : Boolean(
          auth.isAdmin || store.userId === auth.user?.id || store.userId === (auth as any).dbUser?.id
        );

    let targetUsername = store.username;
    if (updatedSettings.username !== undefined && String(updatedSettings.username).trim() !== '') {
      const slugCheck = validarNombre(String(updatedSettings.username));
      if (slugCheck.normalized !== store.username) {
        if (!isOwnerOrPlatformAdmin) {
          return {
            status: 403,
            body: {
              success: false,
              error: 'Solo el propietario puede modificar el enlace o usuario de la tienda.',
            },
          };
        }
        if (!slugCheck.valid) {
          return {
            status: 400,
            body: {
              success: false,
              error: slugCheck.error || 'El enlace de la tienda no es válido.',
            },
          };
        }
        if (process.env.DATABASE_URL) {
          const [conflictingStore, conflictingDomain] = await Promise.all([
            findAnyStoreByUsernameInRepo(prisma, slugCheck.normalized, store.id).catch(() => null),
            findStoreDomainByHostnameInRepo(
              prisma,
              `${slugCheck.normalized}.${LIDINI_ROOT_DOMAIN}`
            ).catch(() => null),
          ]);
          if (conflictingStore) {
            return {
              status: 409,
              body: {
                success: false,
                error: `El enlace "${slugCheck.normalized}" ya está en uso por otra tienda.`,
              },
            };
          }
          if (conflictingDomain && conflictingDomain.storeId !== store.id) {
            return {
              status: 409,
              body: {
                success: false,
                error: `El subdominio ${slugCheck.normalized}.${LIDINI_ROOT_DOMAIN} ya está en uso por otra tienda.`,
              },
            };
          }
        }
        targetUsername = slugCheck.normalized;
      }
    }

    const storeUpdateData: any = {};
    if (targetUsername !== store.username) storeUpdateData.username = targetUsername;
    if (updatedSettings.businessName !== undefined) storeUpdateData.businessName = updatedSettings.businessName;
    if (updatedSettings.description !== undefined) storeUpdateData.description = updatedSettings.description;
    if (updatedSettings.showMiWebModule !== undefined) {
      storeUpdateData.showMiWebModule = Boolean(updatedSettings.showMiWebModule);
    }
    if (updatedSettings.whatsappNumber !== undefined) storeUpdateData.whatsappNumber = updatedSettings.whatsappNumber;
    if (updatedSettings.isWhatsappVerified !== undefined)
      storeUpdateData.isWhatsappVerified = updatedSettings.isWhatsappVerified;
    if (updatedSettings.personalPhone !== undefined) storeUpdateData.personalPhone = updatedSettings.personalPhone;
    if (updatedSettings.isPersonalPhoneVerified !== undefined)
      storeUpdateData.isPersonalPhoneVerified = updatedSettings.isPersonalPhoneVerified;
    if (updatedSettings.country !== undefined) storeUpdateData.country = updatedSettings.country;
    if (updatedSettings.email !== undefined) {
      const incomingEmailNorm = String(updatedSettings.email || '').trim().toLowerCase();
      if (!isOwnerOrPlatformAdmin) {
        const currentProfile = await findStoreProfileSummaryById(prisma, store.id).catch(() => null);
        const currentEmailNorm = String(currentProfile?.email || '').trim().toLowerCase();
        if (incomingEmailNorm !== currentEmailNorm) {
          return {
            status: 403,
            body: {
              success: false,
              error: 'Solo el propietario puede modificar el correo de acceso de la tienda.',
            },
          };
        }
      } else {
        storeUpdateData.email = updatedSettings.email;
        storeUpdateData.emailNormalized = incomingEmailNorm;
      }
    }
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
      storeUpdateData.webBuilderDraft = updatedSettings.webBuilderDraft
        ? stripLegacyStorefrontStyle(updatedSettings.webBuilderDraft)
        : undefined;
    if (updatedSettings.webBuilderPublished !== undefined)
      storeUpdateData.webBuilderPublished = updatedSettings.webBuilderPublished
        ? stripLegacyStorefrontStyle(updatedSettings.webBuilderPublished)
        : undefined;

    const touchesSuspensionFields =
      updatedSettings.isDisabled !== undefined ||
      updatedSettings.disabledReason !== undefined ||
      updatedSettings.suspensionReason !== undefined;

    const requestedSuspensionReason =
      typeof updatedSettings.suspensionReason === 'string'
        ? updatedSettings.suspensionReason.trim()
        : '';

    if (
      !auth.isAdmin &&
      (requestedSuspensionReason === 'admin_suspension' || requestedSuspensionReason === 'admin_deleted')
    ) {
      return {
        status: 403,
        body: {
          success: false,
          error: 'Acción denegada: la suspensión de cuentas es exclusiva del administrador.',
        },
      };
    }

    if (touchesSuspensionFields) {
      const disabledChanged =
        updatedSettings.isDisabled !== undefined &&
        Boolean(updatedSettings.isDisabled) !== Boolean(store.isDisabled);
      const reasonChanged =
        updatedSettings.disabledReason !== undefined &&
        String(updatedSettings.disabledReason || '').trim() !==
          String(store.disabledReason || '').trim();
      const suspensionReasonChanged =
        updatedSettings.suspensionReason !== undefined &&
        requestedSuspensionReason !== String(store.suspensionReason || '').trim();

      if (!isOwnerOrPlatformAdmin && (disabledChanged || reasonChanged || suspensionReasonChanged)) {
        return {
          status: 403,
          body: {
            success: false,
            error: 'Solo el propietario puede pausar o reactivar la tienda.',
          },
        };
      }

      if (isOwnerOrPlatformAdmin && updatedSettings.isDisabled !== undefined) {
        const nextDisabled = Boolean(updatedSettings.isDisabled);
        storeUpdateData.isDisabled = nextDisabled;
        const incomingReason =
          updatedSettings.disabledReason !== undefined
            ? String(updatedSettings.disabledReason || '').trim()
            : '';
        if (nextDisabled) {
          const useAdminReason =
            auth.isAdmin &&
            (requestedSuspensionReason === 'admin_suspension' ||
              requestedSuspensionReason === 'admin_deleted');
          storeUpdateData.suspensionReason = useAdminReason
            ? requestedSuspensionReason
            : 'owner_pause';
          storeUpdateData.disabledReason =
            incomingReason ||
            (useAdminReason
              ? store.disabledReason && isStoreAdminSuspended(store)
                ? store.disabledReason
                : 'Cuenta suspendida por administración'
              : params.selfPauseReason);
        } else {
          storeUpdateData.disabledReason = null;
          storeUpdateData.suspensionReason = null;
        }
      } else if (isOwnerOrPlatformAdmin && updatedSettings.disabledReason !== undefined) {
        const cleanReason = String(updatedSettings.disabledReason || '').trim();
        if (auth.isAdmin || !isStoreAdminSuspended(store)) {
          storeUpdateData.disabledReason = cleanReason || null;
        }
      }
    }

    const hasDatabase = Boolean(process.env.DATABASE_URL);
    const hasCategoryUpdate = updatedSettings.category !== undefined;
    const cleanCat = hasCategoryUpdate ? String(updatedSettings.category).trim() : '';
    const isUpdatingMedia =
      updatedSettings.logoUrl !== undefined ||
      updatedSettings.bannerUrl !== undefined ||
      updatedSettings.mobileBannerUrl !== undefined;

    // Consultas previas independientes en paralelo (solo si realmente son necesarias)
    const [resolvedCategoryId, previousStoreMedia] = await timer.measure('pre_queries', () =>
      Promise.all([
        hasCategoryUpdate && hasDatabase
          ? resolveBusinessCategoryIdCached(prisma, cleanCat)
          : Promise.resolve<string | null>(null),
        isUpdatingMedia && hasDatabase
          ? findStoreMediaUrlsById(prisma, store.id).catch(() => null)
          : Promise.resolve<{
              logoUrl?: string | null;
              bannerUrl?: string | null;
              mobileBannerUrl?: string | null;
            } | null>(null),
      ])
    );

    if (hasCategoryUpdate) {
      storeUpdateData.category = cleanCat;
      if (hasDatabase) {
        storeUpdateData.businessCategoryId = resolvedCategoryId;
      }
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

    let savedSchedules: any[] | undefined;
    let savedShippingZones: any[] | undefined;
    let savedPaymentConfig: Record<string, any> | undefined;
    let removedPaymentQrUrls: string[] = [];

    const isRenamingUsername = storeUpdateData.username !== undefined && hasDatabase;
    const prevSubHosts = isRenamingUsername
      ? (await listStoreDomainsInRepo(prisma, store.id).catch(() => []))
          .filter((r) => r.tipo === 'subdominio')
          .map((r) => r.hostname)
      : [];

    await enqueueStoreSettingsWrite(store.id, async () => {
      const tasks: Promise<any>[] = [];

      if (Object.keys(storeUpdateData).length > 0) {
        tasks.push(
          timer.measure('db_store_update', async () => {
            if (isRenamingUsername) {
              return prisma.$transaction(async (tx) => {
                const updated = await updateStoreSettingsRecord(
                  tx,
                  store.id,
                  storeUpdateData,
                  targetUsername
                );
                await upsertStoreSubdomainInRepo(tx, {
                  storeId: store.id,
                  hostname: `${targetUsername}.${LIDINI_ROOT_DOMAIN}`,
                  enabled: true,
                });
                return updated;
              });
            }
            return updateStoreSettingsRecord(prisma, store.id, storeUpdateData, targetUsername);
          })
        );
      }

      // Horarios de atención (1 sola sentencia SQL CTE para los 7 días + franjas horarias)
      if (
        updatedSettings.businessHoursSchedule &&
        Array.isArray(updatedSettings.businessHoursSchedule) &&
        hasDatabase
      ) {
        savedSchedules = normalizeServerSchedules(updatedSettings.businessHoursSchedule);
        tasks.push(
          timer.measure('db_business_hours', () =>
            saveStoreBusinessHoursSchedule(prisma, store.id, updatedSettings.businessHoursSchedule)
          )
        );
      }

      // Zonas de envío y plazos normalizadas (Envíos y plazos)
      if (updatedSettings.shippingZones !== undefined && Array.isArray(updatedSettings.shippingZones) && hasDatabase) {
        tasks.push(
          timer.measure('db_shipping_zones', () =>
            saveStoreShippingZones(prisma, store.id, updatedSettings.shippingZones).then((zones) => {
              savedShippingZones = zones;
            })
          )
        );
      }

      // Configuración normalizada de pagos y métodos manuales (MetodosDePagoView)
      if (
        updatedSettings.paymentConfig !== undefined &&
        updatedSettings.paymentConfig &&
        typeof updatedSettings.paymentConfig === 'object' &&
        hasDatabase
      ) {
        tasks.push(
          timer.measure('db_payment_config', () =>
            saveStorePaymentConfig(prisma, store.id, updatedSettings.paymentConfig).then((res) => {
              removedPaymentQrUrls = res.removedPaymentQrUrls;
              savedPaymentConfig = res.paymentConfig;
            })
          )
        );
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
    });

    if (removedPaymentQrUrls.length > 0) {
      setImmediate(() => {
        void deleteUnreferencedMediaUrls(removedPaymentQrUrls).catch(() => {});
      });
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
        setImmediate(() => {
          void deleteUnreferencedMediaUrls(replacedStoreUrls).catch(() => {});
        });
      }
    }

    if (storeUpdateData.username !== undefined && process.env.DATABASE_URL) {
      const oldSubHost = `${store.username}.${LIDINI_ROOT_DOMAIN}`;
      const newSubHost = `${targetUsername}.${LIDINI_ROOT_DOMAIN}`;
      for (const prevHost of prevSubHosts) {
        invalidateDomainHostCache(prevHost);
      }
      invalidateDomainHostCache(oldSubHost);
      invalidateDomainHostCache(newSubHost);
      invalidateStoreContextCache(store.id);
    }

    if (storeUpdateData.showMiWebModule !== undefined) {
      invalidateStoreFeatureFlagsCache(store.id);
    }

    const touchedIdentityOrSuspension =
      storeUpdateData.username !== undefined ||
      storeUpdateData.isDisabled !== undefined ||
      storeUpdateData.disabledReason !== undefined ||
      storeUpdateData.suspensionReason !== undefined ||
      storeUpdateData.businessName !== undefined ||
      storeUpdateData.currency !== undefined ||
      storeUpdateData.country !== undefined ||
      storeUpdateData.showMiWebModule !== undefined;

    const invalidateScopes: StoreInvalidateScope[] = [];
    if (touchedIdentityOrSuspension) {
      invalidateScopes.push('core');
    }
    if (Object.keys(storeUpdateData).length > 0 || Boolean(updatedSettings.businessHoursSchedule)) {
      invalidateScopes.push('settings');
    }
    if (updatedSettings.shippingZones !== undefined) invalidateScopes.push('shipping');
    if (updatedSettings.paymentConfig !== undefined) invalidateScopes.push('payment');

    const effectiveScopes: StoreInvalidateScope[] =
      invalidateScopes.length > 0 ? invalidateScopes : ['settings'];

    timer.measureSync('cache_invalidate', () => {
      invalidateStoreLookupCache(store.id, effectiveScopes, [
        cleanSlug,
        store.username,
        targetUsername,
      ]);
      publishStoreInvalidate(store.id, effectiveScopes, null, originClientId || null);
    });

    const storePatchResponse: Record<string, any> = {};
    for (const [k, v] of Object.entries(storeUpdateData)) {
      if (k === 'emailNormalized' || k === 'businessCategoryId') continue;
      if (k === 'lastPublishedAt') {
        storePatchResponse.lastPublishedAt = v instanceof Date ? v.toISOString() : '';
        continue;
      }
      if (k === 'minOrderGeneral' || k === 'minOrderPickup' || k === 'minOrderDelivery') continue;
      storePatchResponse[k] = v;
    }
    if (updatedSettings.minOrder !== undefined) {
      storePatchResponse.minOrder = {
        general:
          storeUpdateData.minOrderGeneral !== undefined
            ? Number(storeUpdateData.minOrderGeneral)
            : Number(updatedSettings.minOrder.general || 0),
        pickup:
          storeUpdateData.minOrderPickup !== undefined
            ? storeUpdateData.minOrderPickup
            : updatedSettings.minOrder.pickup,
        delivery:
          storeUpdateData.minOrderDelivery !== undefined
            ? storeUpdateData.minOrderDelivery
            : updatedSettings.minOrder.delivery,
      };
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
        ...(storeUpdateData.suspensionReason !== undefined
          ? { suspensionReason: storeUpdateData.suspensionReason || null }
          : {}),
        updatedFields: {
          ...(Object.keys(storePatchResponse).length > 0 ? { store: storePatchResponse } : {}),
          ...(savedSchedules ? { businessHoursSchedule: savedSchedules } : {}),
          ...(savedShippingZones ? { shippingZones: savedShippingZones } : {}),
          ...(savedPaymentConfig ? { paymentConfig: savedPaymentConfig } : {}),
        },
      },
    };
  } finally {
    timer.finish({ storeId: store?.id, slug: cleanSlug });
  }
}

export async function saveStoreWorkspaceSettings(params: {
  prisma: PrismaClient;
  cleanSlug: string;
  store: StoreSummaryInfo | null;
  auth: { authenticated: boolean; user?: any; dbUser?: { id?: string } | null; isAdmin?: boolean };
  payload: Record<string, any>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreManagerOrAdmin?: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateMemberUserCaches?: (targets: { userIds?: string[]; emails?: string[] }) => Promise<any>;
}): Promise<{ status: number; body: Record<string, any> }> {
  const {
    prisma,
    cleanSlug,
    store,
    auth,
    payload,
    isStoreOwnerOrAdmin,
    isStoreManagerOrAdmin,
    isStoreAdminSuspended,
    invalidateMemberUserCaches,
  } = params;
  if (!store) {
    return { status: 404, body: { success: false, error: 'Tienda no encontrada' } };
  }
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No autenticado o sesión expirada' } };
  }
  if (!(isStoreManagerOrAdmin || isStoreOwnerOrAdmin)(auth, store.userId, store.id)) {
    return {
      status: 403,
      body: {
        success: false,
        error: 'Acceso denegado: Solo propietarios o administradores pueden modificar el workspace',
      },
    };
  }
  if (!auth.isAdmin && isStoreAdminSuspended(store)) {
    return {
      status: 403,
      body: { success: false, error: 'Tu cuenta está suspendida por el administrador.' },
    };
  }

  const storePatch: Record<string, any> = {};
  if (typeof payload.moduleMayoristas === 'boolean') {
    storePatch.moduleMayoristas = payload.moduleMayoristas;
  }
  if (typeof payload.moduleAsesores === 'boolean') {
    storePatch.moduleAsesores = payload.moduleAsesores;
  }
  if (typeof payload.currency === 'string' && payload.currency.trim()) {
    const cleanCurr = payload.currency
      .trim()
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 3);
    if (cleanCurr.length === 3) {
      storePatch.currency = cleanCurr;
    }
  }
  if (typeof payload.country === 'string' && payload.country.trim()) {
    storePatch.country = payload.country.trim().slice(0, 80);
  }
  if (typeof payload.notifySoundEnabled === 'boolean') {
    storePatch.notifySoundEnabled = payload.notifySoundEnabled;
  }
  if (typeof payload.notifyEmailNewOrder === 'boolean') {
    storePatch.notifyEmailNewOrder = payload.notifyEmailNewOrder;
  }
  if (typeof payload.notifyEmailLowStock === 'boolean') {
    storePatch.notifyEmailLowStock = payload.notifyEmailLowStock;
  }
  if (typeof payload.notifyEmailDailySummary === 'boolean') {
    storePatch.notifyEmailDailySummary = payload.notifyEmailDailySummary;
  }
  if (Array.isArray(payload.notifyRecipientEmails)) {
    storePatch.notifyRecipientEmails = Array.from(
      new Set(
        payload.notifyRecipientEmails
          .map((e: any) => String(e || '').trim().toLowerCase())
          .filter((e: string) => Boolean(e) && e.includes('@'))
      )
    ).slice(0, 20);
  }
  if (payload.metricsConfigJson !== undefined) {
    storePatch.metricsConfigJson = payload.metricsConfigJson ?? null;
  }

  const members = Array.isArray(payload.members)
    ? payload.members
        .map((m: any) => ({
          id: typeof m?.id === 'string' && m.id.trim() ? m.id.trim() : undefined,
          name: String(m?.name || '').trim().slice(0, 120),
          email: String(m?.email || '').trim().toLowerCase().slice(0, 160),
          phone: String(m?.phone || '').trim().slice(0, 40),
          role: String(m?.role || 'Usuario').trim().slice(0, 60),
          status: String(m?.status || 'active').trim().slice(0, 40),
          isOwner: Boolean(m?.isOwner),
          invitedAt: m?.invitedAt ? new Date(m.invitedAt) : undefined,
        }))
        .filter((m: any) => Boolean(m.name && m.email))
    : undefined;

  const mayaNumbers = Array.isArray(payload.mayaNumbers)
    ? payload.mayaNumbers
        .map((mn: any) => {
          const perms = Array.isArray(mn?.permissions)
            ? mn.permissions.map((p: any) => String(p || '').trim()).filter(Boolean)
            : typeof mn?.permissions === 'string' && mn.permissions.trim()
              ? [mn.permissions.trim()]
              : [];
          return {
            id: typeof mn?.id === 'string' && mn.id.trim() ? mn.id.trim() : undefined,
            label: String(mn?.label || '').trim().slice(0, 80) || 'Número',
            phone: String(mn?.phone || '').trim().slice(0, 40),
            permissions: perms,
            active: mn?.active !== undefined ? Boolean(mn.active) : mn?.isActive !== false,
          };
        })
        .filter((mn: any) => Boolean(mn.phone))
    : undefined;

  // Enforce strict metadata-only persistence for billing cards (never store full PAN or CVV)
  const billingCards = Array.isArray(payload.billingCards)
    ? payload.billingCards
        .map((bc: any) => {
          const digits = String(bc?.last4 || '').replace(/\D/g, '');
          const last4 = digits.slice(-4);
          return {
            id: typeof bc?.id === 'string' && bc.id.trim() ? bc.id.trim() : undefined,
            brand: String(bc?.brand || 'Visa').trim().slice(0, 40),
            last4,
            expiry: String(bc?.expiry || '').trim().slice(0, 10),
            holderName: String(bc?.holderName || '').trim().slice(0, 120),
            isDefault: Boolean(bc?.isDefault),
          };
        })
        .filter((bc: any) => bc.last4.length === 4 && Boolean(bc.expiry))
    : undefined;

  const apiKeys = Array.isArray(payload.apiKeys)
    ? payload.apiKeys
        .map((ak: any) => {
          const rawSecret = String(ak?.rawKey || ak?.secret || ak?.key || '').trim();
          const candidatePub =
            typeof ak?.publicKey === 'string' && ak.publicKey.trim().startsWith('pk_live_')
              ? ak.publicKey.trim()
              : '';
          const isPublishable =
            ak?.keyType === 'publishable' ||
            rawSecret.startsWith('pk_live_') ||
            String(ak?.prefix || ak?.keyPrefix || '').startsWith('pk_live_') ||
            Boolean(candidatePub);
          const keyType: 'secret' | 'publishable' = isPublishable ? 'publishable' : 'secret';
          const effectiveRawForHash =
            rawSecret || (isPublishable && candidatePub ? candidatePub : '');
          const keyHash = effectiveRawForHash
            ? createHash('sha256').update(effectiveRawForHash).digest('hex')
            : '';
          const derivedPrefix = effectiveRawForHash
            ? effectiveRawForHash.slice(0, 12)
            : String(ak?.prefix || ak?.keyPrefix || (isPublishable ? 'pk_live_' : 'sk_live_'))
                .trim()
                .slice(0, 20);
          const derivedPreview = effectiveRawForHash
            ? `${effectiveRawForHash.slice(0, 10)}...${effectiveRawForHash.slice(-4)}`
            : String(ak?.secretPreview || `${derivedPrefix}...****`).trim().slice(0, 40);
          const publicKey =
            keyType === 'publishable'
              ? rawSecret.startsWith('pk_live_')
                ? rawSecret
                : candidatePub || undefined
              : null;
          const allowedOrigins =
            keyType === 'publishable'
              ? ak?.allowedOrigins !== undefined
                ? normalizeAllowedOriginsList(ak.allowedOrigins)
                : undefined
              : [];
          const parsedLastUsed = ak?.lastUsedAt ? new Date(ak.lastUsedAt) : null;
          const validLastUsed =
            parsedLastUsed && !Number.isNaN(parsedLastUsed.getTime()) ? parsedLastUsed : null;
          return {
            id: typeof ak?.id === 'string' && ak.id.trim() ? ak.id.trim() : undefined,
            name: String(ak?.name || (isPublishable ? 'Storefront Headless' : 'API Key')).trim().slice(0, 80),
            prefix: derivedPrefix || (isPublishable ? 'pk_live_' : 'sk_live_'),
            secretPreview: derivedPreview,
            keyHash,
            keyType,
            ...(publicKey !== undefined ? { publicKey } : {}),
            ...(allowedOrigins !== undefined ? { allowedOrigins } : {}),
            scope: String(
              ak?.scope || (isPublishable ? 'Storefront público' : 'Lectura y escritura')
            )
              .trim()
              .slice(0, 60),
            active: ak?.active !== undefined ? Boolean(ak.active) : ak?.isActive !== false,
            lastUsedAt: validLastUsed,
          };
        })
        .filter((ak: any) => Boolean(ak.name && (ak.keyHash || ak.secretPreview || ak.id)))
    : undefined;

  const integrations = Array.isArray(payload.integrations)
    ? payload.integrations
        .map((si: any) => {
          const providerKey = String(si?.providerKey || si?.provider || '')
            .trim()
            .toLowerCase()
            .slice(0, 60);
          const isConnected =
            typeof si?.isConnected === 'boolean'
              ? si.isConnected
              : String(si?.status || '').toLowerCase() === 'connected';
          const parsedConnectedAt = si?.connectedAt ? new Date(si.connectedAt) : null;
          const validConnectedAt =
            parsedConnectedAt && !Number.isNaN(parsedConnectedAt.getTime())
              ? parsedConnectedAt
              : isConnected
                ? new Date()
                : null;
          return {
            id: typeof si?.id === 'string' && si.id.trim() ? si.id.trim() : undefined,
            providerKey,
            isConnected,
            externalLabel: si?.externalLabel ? String(si.externalLabel).trim().slice(0, 120) : null,
            configJson: si?.configJson ?? null,
            connectedAt: validConnectedAt,
          };
        })
        .filter(
          (si: any) =>
            Boolean(si.providerKey) &&
            !si.providerKey.startsWith('__module:') &&
            si.providerKey !== 'webhook_automation' &&
            !REMOVED_INTEGRATION_PROVIDER_SET.has(si.providerKey)
        )
    : undefined;

  const syncRes = await saveWorkspaceSettingsInRepo(prisma, {
    storeId: store.id,
    actorUserId: auth.dbUser?.id || auth.user?.id || null,
    storePatch,
    members,
    mayaNumbers,
    billingCards,
    apiKeys,
    integrations,
  });

  if (
    invalidateMemberUserCaches &&
    (syncRes.affectedUserIds.length > 0 || syncRes.affectedEmails.length > 0)
  ) {
    await invalidateMemberUserCaches({
      userIds: syncRes.affectedUserIds,
      emails: syncRes.affectedEmails,
    }).catch(() => {});
  }

  invalidateStoreLookupCache(cleanSlug);
  invalidateStoreLookupCache(store.id);
  publishStoreInvalidate(store.id, ['workspace', 'settings', 'core']);

  return { status: 200, body: { success: true } };
}

export async function createStoreInvitationForStore(params: {
  prisma: PrismaClient;
  cleanSlug: string;
  store: StoreSummaryInfo | null;
  auth: {
    authenticated: boolean;
    user?: any;
    dbUser?: { id?: string } | null;
    isAdmin?: boolean;
  };
  email: string;
  role: 'Admin' | 'Usuario';
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateMemberUserCaches?: (targets: { userIds?: string[]; emails?: string[] }) => Promise<any>;
}): Promise<{ status: number; body: Record<string, any> }> {
  const {
    prisma,
    cleanSlug,
    store,
    auth,
    email,
    role,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    invalidateMemberUserCaches,
  } = params;

  if (!store) {
    return { status: 404, body: { success: false, error: 'Tienda no encontrada' } };
  }
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No autenticado o sesión expirada' } };
  }
  if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
    return {
      status: 403,
      body: { success: false, error: 'Solo propietarios o administradores pueden invitar miembros.' },
    };
  }
  if (!auth.isAdmin && isStoreAdminSuspended(store)) {
    return { status: 403, body: { success: false, error: 'Cuenta suspendida por el administrador.' } };
  }

  const repoRes = await createStoreInvitationInRepo(prisma, {
    storeId: store.id,
    actorUserId: auth.dbUser?.id || auth.user?.id || null,
    email,
    role,
  });
  if (!repoRes.ok) {
    return { status: repoRes.status, body: { success: false, error: repoRes.error } };
  }

  if (invalidateMemberUserCaches) {
    await invalidateMemberUserCaches({
      userIds: repoRes.member.userId ? [repoRes.member.userId] : [],
      emails: [repoRes.member.email],
    }).catch(() => {});
  }

  invalidateStoreLookupCache(cleanSlug);
  invalidateStoreLookupCache(store.id);
  publishStoreInvalidate(store.id, ['workspace', 'settings', 'core']);

  const inviteToken = createStoreInviteToken({
    memberId: repoRes.member.id,
    storeId: store.id,
    email: repoRes.member.email,
    role: repoRes.member.role,
    invitedAt: repoRes.member.invitedAt,
  });

  return {
    status: 200,
    body: {
      success: true,
      invite: {
        id: repoRes.member.id,
        email: repoRes.member.email,
        role: repoRes.member.role,
        sentAt: repoRes.member.invitedAt.toLocaleDateString('es-PE'),
        invitedAt: repoRes.member.invitedAt.toISOString(),
        inviteToken,
      },
    },
  };
}

export async function revokeStoreInvitationForStore(params: {
  prisma: PrismaClient;
  cleanSlug: string;
  store: StoreSummaryInfo | null;
  auth: {
    authenticated: boolean;
    user?: any;
    dbUser?: { id?: string } | null;
    isAdmin?: boolean;
  };
  memberId: string;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  invalidateMemberUserCaches?: (targets: { userIds?: string[]; emails?: string[] }) => Promise<any>;
}): Promise<{ status: number; body: Record<string, any> }> {
  const {
    prisma,
    cleanSlug,
    store,
    auth,
    memberId,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    invalidateMemberUserCaches,
  } = params;

  if (!store) {
    return { status: 404, body: { success: false, error: 'Tienda no encontrada' } };
  }
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No autenticado o sesión expirada' } };
  }
  if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
    return {
      status: 403,
      body: { success: false, error: 'Solo propietarios o administradores pueden revocar invitaciones.' },
    };
  }
  if (!auth.isAdmin && isStoreAdminSuspended(store)) {
    return { status: 403, body: { success: false, error: 'Cuenta suspendida por el administrador.' } };
  }

  const repoRes = await deleteStoreInvitationInRepo(prisma, {
    storeId: store.id,
    memberId,
  });
  if (!repoRes.ok) {
    return { status: repoRes.status, body: { success: false, error: repoRes.error } };
  }

  if (invalidateMemberUserCaches) {
    await invalidateMemberUserCaches({
      userIds: repoRes.userId ? [repoRes.userId] : [],
      emails: [repoRes.email],
    }).catch(() => {});
  }

  invalidateStoreLookupCache(cleanSlug);
  invalidateStoreLookupCache(store.id);
  publishStoreInvalidate(store.id, ['workspace', 'settings', 'core']);

  return { status: 200, body: { success: true } };
}

export async function markStoreNewsSeen(params: {
  prisma: PrismaClient;
  cleanSlug: string;
  store: StoreSummaryInfo | null;
  auth: { authenticated: boolean; user?: any; isAdmin?: boolean };
  seenAt?: string | null;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string, storeId?: string) => boolean;
}): Promise<{ status: number; body: Record<string, any> }> {
  const { prisma, cleanSlug, store, auth, seenAt, isStoreOwnerOrAdmin } = params;
  if (!store) {
    return { status: 404, body: { success: false, error: 'Tienda no encontrada' } };
  }
  if (!auth.authenticated || !auth.user) {
    return { status: 401, body: { success: false, error: 'No autenticado' } };
  }
  if (!isStoreOwnerOrAdmin(auth, store.userId, store.id)) {
    return { status: 403, body: { success: false, error: 'Acceso denegado' } };
  }

  const parsed = seenAt ? new Date(seenAt) : new Date();
  const effectiveDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const updated = await markStoreNewsSeenInRepo(prisma, store.id, effectiveDate);
  invalidateStoreLookupCache(cleanSlug);
  invalidateStoreLookupCache(store.id);

  return {
    status: 200,
    body: {
      success: true,
      lastSeenNewsAt: updated.lastSeenNewsAt ? updated.lastSeenNewsAt.toISOString() : effectiveDate.toISOString(),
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
  if (input.category !== undefined) {
    const cleanCat = String(input.category).trim();
    updateData.category = cleanCat;
    updateData.businessCategoryId = await findBusinessCategoryIdByName(prisma, cleanCat);
  }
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
    publishStoreInvalidate(storeId, ['core', 'settings']);
  }

  return findStoreProfileSummaryById(prisma, storeId);
}

export async function getTeamModulesState(prisma: PrismaClient, storeId: string) {
  const [cfg, storeFlags] = await Promise.all([
    getOrCreateChatbotConfig(prisma, storeId),
    prisma.store.findUnique({
      where: { id: storeId },
      select: { showMiWebModule: true },
    }),
  ]);
  return {
    sellerActive: cfg?.sellerActive ?? true,
    showMiWebModule: storeFlags?.showMiWebModule ?? true,
  };
}

export async function updateTeamModulesState(
  prisma: PrismaClient,
  storeId: string,
  patch: {
    sellerActive?: boolean;
    showMiWebModule?: boolean;
  },
  actor = 'owner'
) {
  const [cfg, currentStoreFlags] = await Promise.all([
    getOrCreateChatbotConfig(prisma, storeId),
    prisma.store.findUnique({
      where: { id: storeId },
      select: { showMiWebModule: true },
    }),
  ]);

  const storePatch: { showMiWebModule?: boolean } = {};
  if (typeof patch.showMiWebModule === 'boolean') {
    storePatch.showMiWebModule = patch.showMiWebModule;
  }

  const [updatedCfg, updatedStore] = await Promise.all([
    typeof patch.sellerActive === 'boolean'
      ? updateChatbotConfig(prisma, storeId, { sellerActive: patch.sellerActive })
      : Promise.resolve(cfg),
    Object.keys(storePatch).length > 0
      ? prisma.store.update({
          where: { id: storeId },
          data: storePatch,
          select: { showMiWebModule: true },
        })
      : Promise.resolve(currentStoreFlags),
  ]);

  invalidateStoreFeatureFlagsCache(storeId);
  invalidateStoreLookupCache(storeId);
  publishStoreInvalidate(storeId, ['workspace', 'core']);

  const nextSellerActive = updatedCfg?.sellerActive ?? cfg.sellerActive;
  if (typeof patch.sellerActive === 'boolean') {
    invalidateAllChatbotRuntimeCaches(storeId);
    invalidateStoreContextCache(storeId);
    if (!nextSellerActive) {
      cancelAllChatbotDebounceForStore(storeId);
    }
    publishStoreEvent({
      type: 'config:updated',
      storeId,
      config: updatedCfg,
    });
  }

  if (typeof patch.sellerActive === 'boolean' && nextSellerActive !== cfg.sellerActive) {
    await domainEventBus.emit(
      'agent.config_changed',
      {
        storeId,
        scope: 'seller_config',
        sellerActive: nextSellerActive,
        actor,
        changedAt: new Date().toISOString(),
      },
      'store_settings'
    );
  }

  return {
    sellerActive: nextSellerActive,
    showMiWebModule: updatedStore?.showMiWebModule ?? currentStoreFlags?.showMiWebModule ?? true,
  };
}

