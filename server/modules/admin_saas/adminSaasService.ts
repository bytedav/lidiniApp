import type { AdminAuditAction, AdminAuditTargetEntity, PrismaClient } from '@prisma/client';
import { LRUCache } from 'lru-cache';
import { invalidateStoreFeatureFlagsCache } from '../../core';
import { broadcastGlobalRealtimeEvent, publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import { deletedProductIds } from '../catalog';
import { enforceCustomDomainPlanEntitlementForStore } from '../domains';
import { invalidatePlansCache } from '../plans_billing';
import { invalidateStoreLookupCache } from '../store_settings';
import {
  deleteEvolutionInstance,
  getEvolutionConfig,
  listAllEvolutionGoInstances,
  normalizeEvolutionInstanceName,
} from '../../chatbot/evolutionClient';
import {
  extractAgentConfigMediaUrls,
  extractOwnedStorageKey,
  normalizeMaintenanceStorageKey,
  runDatabaseOrphansAudit,
  runR2AndMediaAudit,
} from '../../maintenanceAudit';
import {
  adjustStoreBalanceInTransaction,
  approveRechargeTransaction,
  bulkUpdateStoresDisabledStatus,
  createAdminAnnouncementRecord,
  createBlogPostRecord,
  createFeedbackRecord,
  createNewsItemRecord,
  createTargetedNewsBatch,
  createTutorialRecord,
  deleteAdminAnnouncementById,
  deleteBlogPostById,
  deleteBusinessCategoryById,
  deleteFeedbackRecord,
  deleteNewsItemById,
  deleteStoreMemberByAdmin,
  deleteTutorialById,
  findAdminAnnouncementById,
  findAdminAuditLogs,
  findAdminFeedbacks,
  findAdminMetricsSnapshot,
  findAdminRecharges,
  findAdminStoresWithPlanCounts,
  findAdminUsers,
  findAllAdminAnnouncements,
  findAllAdminBlogPosts,
  findAllAdminNewsItems,
  findAllAdminTutorials,
  findAllBusinessCategories,
  findAllPlanConfigs,
  findBlogPostById,
  findBlogPostBySlug,
  findBusinessCategoryById,
  findChatbotMessagesMediaByStore,
  findDuplicateBusinessCategory,
  findFeedbackById,
  findNewsItemById,
  findPlanConfigByKey,
  findPublicAnnouncements,
  findPublicBlogPostBySlug,
  findPublicBlogPosts,
  findPublicNewsItems,
  findPublicTutorials,
  findRechargeForReview,
  findSaasSettingDefault,
  findSharedUrlsAcrossOtherStores,
  findStoreForDelete,
  findStoreForSubscription,
  findStoreHistorySnapshot,
  findStoreOwnerAndMembers,
  findTutorialById,
  findUserByEmailInsensitive,
  findUserRoleRecord,
  hardDeleteStoreGraphInTransaction,
  insertAdminAuditLog,
  rejectRechargeTransaction,
  softDeleteStoreRecord,
  updateAdminAnnouncementRecord,
  updateBlogPostRecord,
  updateNewsItemRecord,
  updatePlanConfigById,
  updateStoreAdminNotesRecord,
  updateStoreDisabledStatus,
  updateStoreModulesRecord,
  updateTutorialRecord,
  updateUserRoleRecord,
  upsertBusinessCategory,
  upsertSaasSettingDefault,
  upsertStoreMemberByAdmin,
  upsertStoreSubscription,
} from './adminSaasRepo';

export {
  extractOwnedStorageKey,
  normalizeMaintenanceStorageKey,
  runDatabaseOrphansAudit,
  runR2AndMediaAudit,
};

export interface AdminAuditContext {
  adminUserId?: string;
  adminEmail?: string;
  ip?: string;
  userAgent?: string;
}

const PUBLIC_CACHE_TTL_MS = 20_000;
const NEWS_GLOBAL_CACHE_TTL_MS = 15_000;
const ADMIN_METRICS_CACHE_TTL_MS = 15_000;

let saasConfigCache: { data: any; expiresAt: number } | null = null;
let saasConfigInFlight: Promise<any> | null = null;
let newsGlobalCache: { data: any[]; expiresAt: number } | null = null;
let newsGlobalInFlight: Promise<any[]> | null = null;
let announcementsGlobalCache: { data: any[]; expiresAt: number } | null = null;
let announcementsGlobalInFlight: Promise<any[]> | null = null;
let blogGlobalCache: { data: any[]; expiresAt: number } | null = null;
let blogGlobalInFlight: Promise<any[]> | null = null;
let tutorialsGlobalCache: { data: any[]; expiresAt: number } | null = null;
let tutorialsGlobalInFlight: Promise<any[]> | null = null;
const adminMetricsCache = new LRUCache<string, any>({
  max: 5,
  ttl: ADMIN_METRICS_CACHE_TTL_MS,
});
let adminMetricsInFlight: Promise<any> | null = null;

export function invalidateAdminMetricsCache() {
  adminMetricsCache.clear();
}

export function invalidateNewsGlobalCache() {
  newsGlobalCache = null;
}

export function invalidateAnnouncementsGlobalCache() {
  announcementsGlobalCache = null;
}

export function invalidateBlogGlobalCache() {
  blogGlobalCache = null;
}

export function invalidateTutorialsGlobalCache() {
  tutorialsGlobalCache = null;
}

export function invalidateSaasConfigCache() {
  saasConfigCache = null;
}

export const DEFAULT_SAAS_CONFIG = {
  id: 'default',
  welcomeBonusPEN: 15,
  yapeHolderName: '',
  yapePhone: '',
  yapeEnabled: false,
  bankName: '',
  bankAccountTitle: '',
  bankAccountNumber: '',
  bankCci: '',
  bankCurrencyLabel: 'Soles',
  transferEnabled: false,
  rechargeTiers: [
    { amount: 20, bonus: 0, label: 'Básico', isPopular: false },
    { amount: 50, bonus: 3, label: 'Popular', isPopular: true },
    { amount: 100, bonus: 10, label: 'Mejor Bono (+10%)', isPopular: false },
  ],
  customTier50Bonus: 3,
  customTier100Pct: 10,
  supportWhatsapp: '',
};

export function serializeSaasConfig(row: any) {
  if (!row) return DEFAULT_SAAS_CONFIG;
  const tiers = Array.isArray(row.rechargeTiers)
    ? row.rechargeTiers.map((t: any) => ({
        amount: Number(t?.amount) || 0,
        bonus: Number(t?.bonus) || 0,
        label: String(t?.label || ''),
        isPopular: Boolean(t?.isPopular),
      }))
    : DEFAULT_SAAS_CONFIG.rechargeTiers;
  return {
    id: row.id || 'default',
    welcomeBonusPEN: Number(row.welcomeBonusPEN ?? 15),
    yapeHolderName: row.yapeHolderName ?? '',
    yapePhone: row.yapePhone ?? '',
    yapeEnabled: Boolean(row.yapeEnabled) && Boolean(String(row.yapePhone || '').trim()),
    bankName: row.bankName ?? '',
    bankAccountTitle: row.bankAccountTitle ?? '',
    bankAccountNumber: row.bankAccountNumber ?? '',
    bankCci: row.bankCci ?? '',
    bankCurrencyLabel: row.bankCurrencyLabel ?? DEFAULT_SAAS_CONFIG.bankCurrencyLabel,
    transferEnabled:
      Boolean(row.transferEnabled) && Boolean(String(row.bankAccountNumber || '').trim()),
    rechargeTiers: tiers,
    customTier50Bonus: Number(row.customTier50Bonus ?? 3),
    customTier100Pct: Number(row.customTier100Pct ?? 10),
    supportWhatsapp: row.supportWhatsapp ?? '',
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
  };
}

export function recordAdminAuditLog(
  prisma: PrismaClient,
  params: {
    audit?: AdminAuditContext;
    action: AdminAuditAction;
    targetEntity: AdminAuditTargetEntity;
    targetId?: string | null;
    targetName?: string | null;
    details?: any;
  }
) {
  void insertAdminAuditLog(prisma, {
    adminUserId: params.audit?.adminUserId,
    action: params.action,
    targetEntity: params.targetEntity,
    targetId: params.targetId ?? undefined,
    targetName: params.targetName ?? undefined,
    details: params.details,
    ip: params.audit?.ip || '127.0.0.1',
    userAgent: params.audit?.userAgent || undefined,
  }).catch((e: any) => console.warn('Could not record audit log:', e?.message));
}

export async function getPublicSaasConfig(prisma: PrismaClient, forceFresh = false) {
  try {
    if (!forceFresh && saasConfigCache && saasConfigCache.expiresAt > Date.now()) {
      return saasConfigCache.data;
    }
    if (!forceFresh && saasConfigInFlight) {
      return saasConfigInFlight;
    }
    const task = findSaasSettingDefault(prisma)
      .then((row) => {
        const serialized = serializeSaasConfig(row);
        saasConfigCache = { data: serialized, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
        return serialized;
      })
      .finally(() => {
        saasConfigInFlight = null;
      });
    saasConfigInFlight = task;
    return await task;
  } catch (err: any) {
    console.warn('Error in GET /api/saas/config:', err?.message);
    return DEFAULT_SAAS_CONFIG;
  }
}

export async function updateAdminSaasConfig(
  prisma: PrismaClient,
  body: Record<string, any>,
  audit?: AdminAuditContext
) {
  const cleanTiers = Array.isArray(body?.rechargeTiers)
    ? body.rechargeTiers
        .map((t: any) => ({
          amount: Math.max(1, Number(t?.amount) || 0),
          bonus: Math.max(0, Number(t?.bonus) || 0),
          label: String(t?.label || '').trim() || `S/ ${Number(t?.amount) || 0}`,
          isPopular: Boolean(t?.isPopular),
        }))
        .filter((t: any) => t.amount > 0)
    : DEFAULT_SAAS_CONFIG.rechargeTiers;

  const data = {
    welcomeBonusPEN: Math.max(0, Number(body?.welcomeBonusPEN ?? 15)),
    yapeHolderName: String(body?.yapeHolderName ?? '').trim(),
    yapePhone: String(body?.yapePhone ?? '').trim(),
    yapeEnabled: Boolean(body?.yapeEnabled),
    bankName: String(body?.bankName ?? '').trim(),
    bankAccountTitle: String(body?.bankAccountTitle ?? '').trim(),
    bankAccountNumber: String(body?.bankAccountNumber ?? '').trim(),
    bankCci: String(body?.bankCci ?? '').trim(),
    bankCurrencyLabel: String(body?.bankCurrencyLabel ?? '').trim() || 'Soles',
    transferEnabled: Boolean(body?.transferEnabled),
    rechargeTiers: cleanTiers,
    customTier50Bonus: Math.max(0, Number(body?.customTier50Bonus ?? 3)),
    customTier100Pct: Math.max(0, Math.min(100, Number(body?.customTier100Pct ?? 10))),
    supportWhatsapp: String(body?.supportWhatsapp ?? '').trim(),
  };

  const saved = await upsertSaasSettingDefault(prisma, data);

  const serialized = serializeSaasConfig(saved);
  saasConfigCache = { data: serialized, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
  invalidateStoreFeatureFlagsCache();
  broadcastGlobalRealtimeEvent('saas_config');

  recordAdminAuditLog(prisma, {
    audit,
    action: 'EDITAR_CONFIG_SAAS',
    targetEntity: 'SaasSetting',
    targetId: 'default',
    targetName: 'Configuración SaaS',
    details: data,
  });

  return serialized;
}

export async function createStoreFeedback(
  prisma: PrismaClient,
  params: { storeId: string | null; userId: string; message: string }
) {
  return createFeedbackRecord(prisma, {
    storeId: params.storeId,
    userId: params.userId,
    message: params.message,
  });
}

export async function getPublicNews(
  prisma: PrismaClient,
  params: { targetStoreId: string | null; forceFresh: boolean }
) {
  if (!params.targetStoreId) {
    if (!params.forceFresh && newsGlobalCache && newsGlobalCache.expiresAt > Date.now()) {
      return newsGlobalCache.data;
    }
    if (!params.forceFresh && newsGlobalInFlight) {
      return newsGlobalInFlight;
    }
    const task = findPublicNewsItems(prisma, null)
      .then((news) => {
        newsGlobalCache = { data: news, expiresAt: Date.now() + NEWS_GLOBAL_CACHE_TTL_MS };
        return news;
      })
      .finally(() => {
        newsGlobalInFlight = null;
      });
    newsGlobalInFlight = task;
    return task;
  }

  return findPublicNewsItems(prisma, params.targetStoreId);
}

export async function listAdminNews(prisma: PrismaClient) {
  const newsRows = await findAllAdminNewsItems(prisma);

  const defaultBadges = ['NUEVO', 'MEJORA', 'ACTUALIZACION'];
  const badges = Array.from(
    new Set([...defaultBadges, ...newsRows.map((n) => String(n.badge)).filter(Boolean)])
  );

  const news = newsRows.map((n) => ({
    id: n.id,
    badge: n.badge || 'NUEVO',
    version: n.version || null,
    category: n.category || 'SOFTWARE',
    dateStr: n.createdAt ? new Date(n.createdAt).toLocaleDateString('es-PE') : '',
    title: n.title,
    description: n.description,
    targetAudience: n.targetAudience || 'todos',
    isPublished: n.isPublished ?? true,
    authorId: n.authorId,
    storeId: null,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  }));

  return { badges, news };
}

export async function upsertAdminNews(
  prisma: PrismaClient,
  body: {
    id?: string;
    badge?: string;
    version?: string | null;
    category?: string | null;
    title: string;
    description: string;
    targetAudience?: string;
    isPublished?: boolean;
    storeId?: string | null;
  },
  audit?: AdminAuditContext
) {
  const payload: any = {
    badge: String(body.badge || 'NUEVO').toUpperCase() as any,
    version: body.version ? String(body.version).trim() : null,
    category: body.category ? String(body.category).trim() : 'SOFTWARE',
    title: body.title,
    description: body.description,
    targetAudience: String(body.targetAudience || 'todos'),
    isPublished: body.isPublished !== false,
    storeId: null,
    authorId: audit?.adminUserId || null,
  };

  const saved = body.id
    ? await updateNewsItemRecord(prisma, String(body.id), payload)
    : await createNewsItemRecord(prisma, payload);

  newsGlobalCache = null;
  invalidateAdminMetricsCache();
  broadcastGlobalRealtimeEvent('news');

  recordAdminAuditLog(prisma, {
    audit,
    action: body.id ? 'EDITAR_NOVEDAD' : 'CREAR_NOVEDAD',
    targetEntity: 'News',
    targetId: saved.id,
    targetName: saved.title,
    details: {
      badge: saved.badge,
      version: saved.version,
      category: saved.category,
      targetAudience: saved.targetAudience,
    },
  });

  return {
    id: saved.id,
    badge: saved.badge,
    version: saved.version || null,
    category: saved.category || 'SOFTWARE',
    dateStr: saved.createdAt
      ? new Date(saved.createdAt).toLocaleDateString('es-PE')
      : new Date().toLocaleDateString('es-PE'),
    title: saved.title,
    description: saved.description,
    targetAudience: saved.targetAudience,
    isPublished: saved.isPublished,
    storeId: null,
    createdAt: saved.createdAt,
  };
}

export async function deleteAdminNews(
  prisma: PrismaClient,
  newsId: string,
  audit?: AdminAuditContext
) {
  const newsItem = await findNewsItemById(prisma, newsId);
  if (newsItem) {
    await deleteNewsItemById(prisma, newsId);
    newsGlobalCache = null;
    invalidateAdminMetricsCache();
    broadcastGlobalRealtimeEvent('news', newsItem.storeId || undefined);

    recordAdminAuditLog(prisma, {
      audit,
      action: 'ELIMINAR_NOVEDAD',
      targetEntity: 'News',
      targetId: newsId,
      targetName: newsItem.title,
      details: { deletedId: newsId, title: newsItem.title, deletedBy: audit?.adminEmail },
    });
  }
  return { deleted: true, newsId };
}

// ---------------------------------------------------------------------------
// Anuncios y Notificaciones del Superadministrador (separados de Novedades)
// ---------------------------------------------------------------------------

function serializeAdminAnnouncementRow(a: any) {
  return {
    id: a.id,
    badge: a.badge || 'AVISO',
    title: a.title,
    description: a.description,
    targetAudience: a.targetAudience || 'todos',
    ctaLabel: a.ctaLabel || null,
    ctaUrl: a.ctaUrl || null,
    expiresAt: a.expiresAt ? new Date(a.expiresAt).toISOString() : null,
    isPublished: a.isPublished ?? true,
    authorId: a.authorId || null,
    storeId: a.storeId || null,
    storeName: a.store?.businessName || (a.store?.username ? `/${a.store.username}` : undefined),
    storeUsername: a.store?.username,
    dateStr: a.createdAt ? new Date(a.createdAt).toLocaleDateString('es-PE') : '',
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

export async function getPublicAnnouncements(
  prisma: PrismaClient,
  params: { targetStoreId: string | null; forceFresh: boolean }
) {
  if (!params.targetStoreId) {
    if (
      !params.forceFresh &&
      announcementsGlobalCache &&
      announcementsGlobalCache.expiresAt > Date.now()
    ) {
      return announcementsGlobalCache.data;
    }
    if (!params.forceFresh && announcementsGlobalInFlight) {
      return announcementsGlobalInFlight;
    }
    const task = findPublicAnnouncements(prisma, null)
      .then((rows) => {
        const list = rows.map(serializeAdminAnnouncementRow);
        announcementsGlobalCache = {
          data: list,
          expiresAt: Date.now() + NEWS_GLOBAL_CACHE_TTL_MS,
        };
        return list;
      })
      .finally(() => {
        announcementsGlobalInFlight = null;
      });
    announcementsGlobalInFlight = task;
    return task;
  }

  const rows = await findPublicAnnouncements(prisma, params.targetStoreId);
  return rows.map(serializeAdminAnnouncementRow);
}

export async function listAdminAnnouncements(prisma: PrismaClient) {
  const rows = await findAllAdminAnnouncements(prisma);
  const defaultBadges = ['AVISO', 'PROMO', 'IMPORTANTE', 'MANTENIMIENTO'];
  const badges = Array.from(
    new Set([...defaultBadges, ...rows.map((r: any) => String(r.badge)).filter(Boolean)])
  );
  return {
    badges,
    announcements: rows.map(serializeAdminAnnouncementRow),
  };
}

export async function upsertAdminAnnouncement(
  prisma: PrismaClient,
  body: {
    id?: string;
    badge?: string;
    title: string;
    description: string;
    targetAudience?: string;
    ctaLabel?: string | null;
    ctaUrl?: string | null;
    expiresAt?: string | null;
    isPublished?: boolean;
    storeId?: string | null;
  },
  audit?: AdminAuditContext
) {
  let parsedExpiresAt: Date | null = null;
  if (body.expiresAt && String(body.expiresAt).trim()) {
    const dt = new Date(String(body.expiresAt).trim());
    if (!Number.isNaN(dt.getTime())) {
      parsedExpiresAt = dt;
    }
  }

  const payload: any = {
    badge: String(body.badge || 'AVISO').toUpperCase() as any,
    title: body.title,
    description: body.description,
    targetAudience: String(body.targetAudience || 'todos'),
    ctaLabel: body.ctaLabel ? String(body.ctaLabel).trim() : null,
    ctaUrl: body.ctaUrl ? String(body.ctaUrl).trim() : null,
    expiresAt: parsedExpiresAt,
    isPublished: body.isPublished !== false,
    storeId: body.storeId || null,
    authorId: audit?.adminUserId || null,
  };

  const saved = body.id
    ? await updateAdminAnnouncementRecord(prisma, String(body.id), payload)
    : await createAdminAnnouncementRecord(prisma, payload);

  announcementsGlobalCache = null;
  invalidateAdminMetricsCache();
  broadcastGlobalRealtimeEvent('announcements', saved.storeId || undefined);

  recordAdminAuditLog(prisma, {
    audit,
    action: body.id ? 'EDITAR_ANUNCIO' : 'CREAR_ANUNCIO',
    targetEntity: 'Announcement',
    targetId: saved.id,
    targetName: saved.title,
    details: {
      badge: saved.badge,
      targetAudience: saved.targetAudience,
      storeId: saved.storeId || null,
    },
  });

  return serializeAdminAnnouncementRow(saved);
}

export async function deleteAdminAnnouncement(
  prisma: PrismaClient,
  announcementId: string,
  audit?: AdminAuditContext
) {
  const existing = await findAdminAnnouncementById(prisma, announcementId);
  if (existing) {
    await deleteAdminAnnouncementById(prisma, announcementId);
    announcementsGlobalCache = null;
    invalidateAdminMetricsCache();
    broadcastGlobalRealtimeEvent('announcements', existing.storeId || undefined);

    recordAdminAuditLog(prisma, {
      audit,
      action: 'ELIMINAR_ANUNCIO',
      targetEntity: 'Announcement',
      targetId: announcementId,
      targetName: existing.title,
      details: { deletedId: announcementId, title: existing.title, deletedBy: audit?.adminEmail },
    });
  }
  return { deleted: true, announcementId };
}

// ---------------------------------------------------------------------------
// Blog del Superadministrador
// ---------------------------------------------------------------------------

function slugifyBlogTitle(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function serializeBlogPostRow(p: any) {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt || '',
    content: p.content || '',
    coverImageUrl: p.coverImageUrl || null,
    category: p.category || 'General',
    tags: Array.isArray(p.tags) ? p.tags : [],
    authorName: p.authorName || 'Equipo LIDINI',
    authorId: p.authorId || null,
    isPublished: p.isPublished ?? false,
    publishedAt: p.publishedAt ? new Date(p.publishedAt).toISOString() : null,
    createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
    updatedAt: p.updatedAt ? new Date(p.updatedAt).toISOString() : null,
  };
}

export async function listPublicBlogPosts(prisma: PrismaClient, forceFresh = false) {
  if (!forceFresh && blogGlobalCache && blogGlobalCache.expiresAt > Date.now()) {
    return blogGlobalCache.data;
  }
  if (!forceFresh && blogGlobalInFlight) {
    return blogGlobalInFlight;
  }
  const task = findPublicBlogPosts(prisma)
    .then((rows) => {
      const list = rows.map(serializeBlogPostRow);
      blogGlobalCache = { data: list, expiresAt: Date.now() + NEWS_GLOBAL_CACHE_TTL_MS };
      return list;
    })
    .finally(() => {
      blogGlobalInFlight = null;
    });
  blogGlobalInFlight = task;
  return task;
}

export async function getPublicBlogPostBySlug(prisma: PrismaClient, slug: string) {
  const row = await findPublicBlogPostBySlug(prisma, slug);
  return row ? serializeBlogPostRow(row) : null;
}

export async function listAdminBlogPosts(prisma: PrismaClient) {
  const rows = await findAllAdminBlogPosts(prisma);
  return rows.map(serializeBlogPostRow);
}

export async function upsertAdminBlogPost(
  prisma: PrismaClient,
  body: {
    id?: string;
    title: string;
    slug?: string | null;
    excerpt?: string | null;
    content: string;
    coverImageUrl?: string | null;
    category?: string | null;
    tags?: string[];
    authorName?: string | null;
    isPublished?: boolean;
  },
  audit?: AdminAuditContext
) {
  const existing = body.id ? await findBlogPostById(prisma, String(body.id)) : null;
  const baseSlug = slugifyBlogTitle(body.slug || body.title) || `articulo-${Date.now()}`;
  let uniqueSlug = baseSlug;
  const slugConflict = await findBlogPostBySlug(prisma, uniqueSlug);
  if (slugConflict && (!existing || slugConflict.id !== existing.id)) {
    uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;
  }

  const nextPublished = body.isPublished !== false;
  const publishedAt =
    nextPublished
      ? existing?.publishedAt || new Date()
      : null;

  const cleanTags = Array.isArray(body.tags)
    ? body.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 15)
    : [];

  const payload: any = {
    slug: uniqueSlug,
    title: body.title.trim(),
    excerpt: body.excerpt ? String(body.excerpt).trim() : null,
    content: body.content,
    coverImageUrl: body.coverImageUrl ? String(body.coverImageUrl).trim() : null,
    category: body.category ? String(body.category).trim() : 'General',
    tags: cleanTags,
    authorName: body.authorName ? String(body.authorName).trim() : audit?.adminEmail?.split('@')[0] || 'Equipo LIDINI',
    authorId: existing?.authorId || audit?.adminUserId || null,
    isPublished: nextPublished,
    publishedAt,
  };

  const saved = existing
    ? await updateBlogPostRecord(prisma, existing.id, payload)
    : await createBlogPostRecord(prisma, payload);

  blogGlobalCache = null;
  broadcastGlobalRealtimeEvent('blog');

  recordAdminAuditLog(prisma, {
    audit,
    action: existing ? 'EDITAR_BLOG' : 'CREAR_BLOG',
    targetEntity: 'BlogPost',
    targetId: saved.id,
    targetName: saved.title,
    details: { slug: saved.slug, category: saved.category, isPublished: saved.isPublished },
  });

  return serializeBlogPostRow(saved);
}

export async function deleteAdminBlogPost(
  prisma: PrismaClient,
  postId: string,
  audit?: AdminAuditContext
) {
  const existing = await findBlogPostById(prisma, postId);
  if (existing) {
    await deleteBlogPostById(prisma, postId);
    blogGlobalCache = null;
    broadcastGlobalRealtimeEvent('blog');

    recordAdminAuditLog(prisma, {
      audit,
      action: 'ELIMINAR_BLOG',
      targetEntity: 'BlogPost',
      targetId: postId,
      targetName: existing.title,
      details: { deletedId: postId, slug: existing.slug, deletedBy: audit?.adminEmail },
    });
  }
  return { deleted: true, postId };
}

// ---------------------------------------------------------------------------
// Tutoriales en Video del Superadministrador
// ---------------------------------------------------------------------------

function serializeTutorialRow(t: any) {
  return {
    id: t.id,
    title: t.title,
    description: t.description || '',
    category: t.category || 'Primeros pasos',
    videoUrl: t.videoUrl,
    thumbnailUrl: t.thumbnailUrl || null,
    durationLabel: t.durationLabel || null,
    level: t.level || 'Básico',
    sortOrder: Number(t.sortOrder) || 0,
    authorId: t.authorId || null,
    isPublished: t.isPublished ?? true,
    createdAt: t.createdAt ? new Date(t.createdAt).toISOString() : null,
    updatedAt: t.updatedAt ? new Date(t.updatedAt).toISOString() : null,
  };
}

export async function listPublicTutorials(prisma: PrismaClient, forceFresh = false) {
  if (!forceFresh && tutorialsGlobalCache && tutorialsGlobalCache.expiresAt > Date.now()) {
    return tutorialsGlobalCache.data;
  }
  if (!forceFresh && tutorialsGlobalInFlight) {
    return tutorialsGlobalInFlight;
  }
  const task = findPublicTutorials(prisma)
    .then((rows) => {
      const list = rows.map(serializeTutorialRow);
      tutorialsGlobalCache = { data: list, expiresAt: Date.now() + NEWS_GLOBAL_CACHE_TTL_MS };
      return list;
    })
    .finally(() => {
      tutorialsGlobalInFlight = null;
    });
  tutorialsGlobalInFlight = task;
  return task;
}

export async function listAdminTutorials(prisma: PrismaClient) {
  const rows = await findAllAdminTutorials(prisma);
  return rows.map(serializeTutorialRow);
}

export async function upsertAdminTutorial(
  prisma: PrismaClient,
  body: {
    id?: string;
    title: string;
    description?: string | null;
    category?: string | null;
    videoUrl: string;
    thumbnailUrl?: string | null;
    durationLabel?: string | null;
    level?: string | null;
    sortOrder?: number;
    isPublished?: boolean;
  },
  audit?: AdminAuditContext
) {
  const existing = body.id ? await findTutorialById(prisma, String(body.id)) : null;
  const payload: any = {
    title: body.title.trim(),
    description: body.description ? String(body.description).trim() : null,
    category: body.category ? String(body.category).trim() : 'Primeros pasos',
    videoUrl: body.videoUrl.trim(),
    thumbnailUrl: body.thumbnailUrl ? String(body.thumbnailUrl).trim() : null,
    durationLabel: body.durationLabel ? String(body.durationLabel).trim() : null,
    level: body.level ? String(body.level).trim() : 'Básico',
    sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0,
    isPublished: body.isPublished !== false,
    authorId: existing?.authorId || audit?.adminUserId || null,
  };

  const saved = existing
    ? await updateTutorialRecord(prisma, existing.id, payload)
    : await createTutorialRecord(prisma, payload);

  tutorialsGlobalCache = null;
  broadcastGlobalRealtimeEvent('tutorials');

  recordAdminAuditLog(prisma, {
    audit,
    action: existing ? 'EDITAR_TUTORIAL' : 'CREAR_TUTORIAL',
    targetEntity: 'Tutorial',
    targetId: saved.id,
    targetName: saved.title,
    details: { category: saved.category, level: saved.level, isPublished: saved.isPublished },
  });

  return serializeTutorialRow(saved);
}

export async function deleteAdminTutorial(
  prisma: PrismaClient,
  tutorialId: string,
  audit?: AdminAuditContext
) {
  const existing = await findTutorialById(prisma, tutorialId);
  if (existing) {
    await deleteTutorialById(prisma, tutorialId);
    tutorialsGlobalCache = null;
    broadcastGlobalRealtimeEvent('tutorials');

    recordAdminAuditLog(prisma, {
      audit,
      action: 'ELIMINAR_TUTORIAL',
      targetEntity: 'Tutorial',
      targetId: tutorialId,
      targetName: existing.title,
      details: { deletedId: tutorialId, title: existing.title, deletedBy: audit?.adminEmail },
    });
  }
  return { deleted: true, tutorialId };
}

export async function getAdminSaasMetrics(
  prisma: PrismaClient,
  isStoreAdminSuspended: (store: {
    isDisabled?: boolean | null;
    disabledReason?: string | null;
    suspensionReason?: string | null;
  }) => boolean
) {
  const cached = adminMetricsCache.get('default');
  if (cached) return cached;
  if (adminMetricsInFlight) return adminMetricsInFlight;

  const task = (async () => {
    const now = new Date();
    const limaParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .format(now)
      .split('-');
    const currentYear = Number(limaParts[0]);
    const currentMonth = Number(limaParts[1]);
    const lastMonthDate = new Date(Date.UTC(currentYear, currentMonth - 2, 1));
    const lastMonthYear = lastMonthDate.getUTCFullYear();
    const lastMonthNum = lastMonthDate.getUTCMonth() + 1;
    const sevenDaysAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;

    const getLimaYearMonth = (dt: Date) => {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Lima',
        year: 'numeric',
        month: '2-digit',
      })
        .format(dt)
        .split('-');
      return { y: Number(parts[0]), m: Number(parts[1]) };
    };

    const snapshot = await findAdminMetricsSnapshot(prisma);

    const buildOnboardingMetrics = (profiles: any[] = []) => {
      const acqMap = new Map<string, number>();
      const modelMap = new Map<string, number>();
      const ordersMap = new Map<string, number>();
      const otherDetails: Array<{ detail: string; storeName: string; createdAt: string }> = [];
      let completedProfiles = 0;
      let whatsappOptInCount = 0;

      for (const p of profiles) {
        if (p.completedAt) completedProfiles++;
        if (p.whatsappOnboardingOptIn) whatsappOptInCount++;
        const src = String(p.acquisitionSource || '').trim();
        if (src) acqMap.set(src, (acqMap.get(src) || 0) + 1);
        const mod = String(p.businessModel || '').trim();
        if (mod) modelMap.set(mod, (modelMap.get(mod) || 0) + 1);
        const ord = String(p.dailyOrdersRange || '').trim();
        if (ord) ordersMap.set(ord, (ordersMap.get(ord) || 0) + 1);
        const detail = String(p.acquisitionOtherDetail || '').trim();
        if (src === 'otro' && detail && otherDetails.length < 15) {
          otherDetails.push({
            detail,
            storeName: p.store?.businessName || p.store?.username || '',
            createdAt: p.createdAt ? new Date(p.createdAt).toLocaleDateString('es-PE') : '',
          });
        }
      }

      return {
        totalProfiles: profiles.length,
        completedProfiles,
        whatsappOptInCount,
        acquisitionBreakdown: Array.from(acqMap.entries())
          .map(([source, count]) => ({ source, count }))
          .sort((a, b) => b.count - a.count),
        otherAcquisitionDetails: otherDetails,
        businessModels: Array.from(modelMap.entries())
          .map(([model, count]) => ({ model, count }))
          .sort((a, b) => b.count - a.count),
        dailyOrdersBreakdown: Array.from(ordersMap.entries())
          .map(([range, count]) => ({ range, count }))
          .sort((a, b) => b.count - a.count),
      };
    };

    const onboardingMetrics = buildOnboardingMetrics((snapshot as any).onboardingProfiles);
    const MONTH_SHORT_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const buildMonthSlots = () => {
      const slots: Array<{ monthKey: string; label: string; revenue: number; planSales: number; newStores: number }> = [];
      for (let offset = 5; offset >= 0; offset--) {
        const d = new Date(Date.UTC(currentYear, currentMonth - 1 - offset, 1));
        const y = d.getUTCFullYear();
        const m = d.getUTCMonth() + 1;
        const monthKey = `${y}-${String(m).padStart(2, '0')}`;
        const label = `${MONTH_SHORT_ES[m - 1] || m} ${String(y).slice(-2)}`;
        slots.push({ monthKey, label, revenue: 0, planSales: 0, newStores: 0 });
      }
      return slots;
    };

    if (snapshot.aggregated) {
      const { storeAgg, disabledStoreRows, expiringRows, txAgg, newsCount, monthlyTxRows = [], monthlyStoreRows = [] } =
        snapshot.aggregated as any;
      const totalStores = Number(storeAgg.totalStores) || 0;
      const activeStores = Number(storeAgg.activeStores) || 0;
      let disabledStores = 0;
      let pausedStores = 0;
      for (const ds of disabledStoreRows) {
        if (isStoreAdminSuspended(ds)) disabledStores++;
        else pausedStores++;
      }
      const totalCirculatingBalance = Number(storeAgg.totalCirculatingBalance) || 0;
      const newStoresThisWeek = Number(storeAgg.newStoresThisWeek) || 0;
      const newStoresThisMonth = Number(storeAgg.newStoresThisMonth) || 0;
      const storesWithoutProducts = Number(storeAgg.storesWithoutProducts) || 0;

      const activeSubs = Number(storeAgg.activeSubs) || 0;
      const freeSubs = Number(storeAgg.freeSubs) || 0;
      const inicialSubs = Number(storeAgg.inicialSubs) || 0;
      const commercialSubs = Number(storeAgg.commercialSubs) || 0;
      const premiumSubs = Number(storeAgg.premiumSubs) || 0;

      const nowMs = now.getTime();
      const expiringSoonSubs: any[] = [];
      const expiredSubs: any[] = [];

      for (const item of expiringRows) {
        if (!item.planExpiryDate) continue;
        const expMs = new Date(item.planExpiryDate).getTime();
        if (isNaN(expMs)) continue;
        const daysRemaining = Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24));
        const formatted = {
          ...item,
          daysRemaining,
        };
        if (expMs < nowMs) expiredSubs.push(formatted);
        else expiringSoonSubs.push(formatted);
      }

      expiringSoonSubs.sort((a, b) => a.daysRemaining - b.daysRemaining);
      expiredSubs.sort((a, b) => b.daysRemaining - a.daysRemaining);

      const paidSubs = inicialSubs + commercialSubs + premiumSubs;
      const conversionRate = totalStores > 0 ? Number(((paidSubs / totalStores) * 100).toFixed(1)) : 0;

      const slots = buildMonthSlots();
      const slotMap = new Map(slots.map((s) => [s.monthKey, s]));
      for (const row of monthlyTxRows) {
        const slot = slotMap.get(String(row.monthKey || ''));
        if (slot) {
          slot.revenue = Number((Number(row.revenue) || 0).toFixed(2));
          slot.planSales = Number((Number(row.planSales) || 0).toFixed(2));
        }
      }
      for (const row of monthlyStoreRows) {
        const slot = slotMap.get(String(row.monthKey || ''));
        if (slot) {
          slot.newStores = Number(row.newStores) || 0;
        }
      }

      const result = {
        totalStores,
        activeStores,
        disabledStores,
        pausedStores,
        totalCirculatingBalance: Number(totalCirculatingBalance.toFixed(2)),
        activeSubs,
        freeSubs,
        inicialSubs,
        commercialSubs,
        premiumSubs,
        paidSubs,
        conversionRate,
        pendingRecharges: Number(txAgg.pendingRecharges) || 0,
        totalNews: newsCount,
        revenueThisMonth: Number((Number(txAgg.revenueThisMonth) || 0).toFixed(2)),
        revenueLastMonth: Number((Number(txAgg.revenueLastMonth) || 0).toFixed(2)),
        revenueLast30Days: Number((Number(txAgg.revenueLast30Days) || 0).toFixed(2)),
        revenueTotal: Number((Number(txAgg.revenueTotal) || 0).toFixed(2)),
        planSalesThisMonth: Number((Number(txAgg.planSalesThisMonth) || 0).toFixed(2)),
        bonusesGrantedTotal: Number((Number(txAgg.bonusesGrantedTotal) || 0).toFixed(2)),
        newStoresThisWeek,
        newStoresThisMonth,
        storesWithoutProducts,
        expiringSoonSubs,
        expiredSubs,
        onboardingMetrics,
        monthlySeries: slots,
        waConnected: Number((snapshot as any).waConnected) || 0,
        waWaitingQr: Number((snapshot as any).waWaitingQr) || 0,
      };
      adminMetricsCache.set('default', result);
      return result;
    }

    const { stores, txs, newsCount } = snapshot;

    const totalStores = stores.length;
    const activeStores = stores.filter((s) => !s.isDisabled).length;
    const disabledStores = stores.filter((s) => isStoreAdminSuspended(s)).length;
    const pausedStores = stores.filter((s) => s.isDisabled && !isStoreAdminSuspended(s)).length;
    const totalCirculatingBalance = stores.reduce((acc, s) => acc + (Number(s.balance) || 0), 0);
    const newStoresThisWeek = stores.filter(
      (s) => s.createdAt && new Date(s.createdAt).getTime() >= sevenDaysAgoMs
    ).length;
    const newStoresThisMonth = stores.filter((s) => {
      if (!s.createdAt) return false;
      const ym = getLimaYearMonth(new Date(s.createdAt));
      return ym.y === currentYear && ym.m === currentMonth;
    }).length;
    const storesWithoutProducts = stores.filter((s) => (s._count?.products ?? 0) === 0).length;

    const fallbackSlots = buildMonthSlots();
    const fallbackSlotMap = new Map(fallbackSlots.map((s) => [s.monthKey, s]));
    for (const s of stores) {
      if (!s.createdAt) continue;
      const ym = getLimaYearMonth(new Date(s.createdAt));
      const key = `${ym.y}-${String(ym.m).padStart(2, '0')}`;
      const slot = fallbackSlotMap.get(key);
      if (slot) slot.newStores++;
    }

  let activeSubs = 0;
  let freeSubs = 0;
  let inicialSubs = 0;
  let commercialSubs = 0;
  let premiumSubs = 0;

  const expiringSoonSubs: any[] = [];
  const expiredSubs: any[] = [];

  const nowMs = now.getTime();
  const sevenDaysAheadMs = nowMs + 7 * 24 * 60 * 60 * 1000;

  for (const s of stores) {
    const sub = s.subscription;
    const planKey = String(sub?.planConfig?.planKey || 'gratuito').toLowerCase();
    const isFree = planKey === 'gratuito' || !sub || sub.isCancelled || !sub.planIsActive;
    const planName = isFree ? 'PLAN_GRATUITO' : `PLAN_${planKey.toUpperCase()}`;

    if (sub?.planIsActive) activeSubs++;
    if (isFree) {
      freeSubs++;
    } else if (planKey === 'inicial') {
      inicialSubs++;
    } else if (planKey === 'comercial') {
      commercialSubs++;
    } else if (planKey === 'premium') {
      premiumSubs++;
    }

    if (!isFree && sub?.planExpiryDate) {
      const expMs = new Date(sub.planExpiryDate).getTime();
      if (!isNaN(expMs)) {
        const daysRemaining = Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24));
        const item = {
          storeId: s.id,
          username: s.username,
          businessName: s.businessName || s.username,
          whatsappNumber: s.whatsappNumber || '',
          email: s.email || '',
          planName,
          billingCycle: sub.billingCycle,
          planExpiryDate:
            sub.planExpiryDate instanceof Date
              ? sub.planExpiryDate.toISOString()
              : String(sub.planExpiryDate),
          daysRemaining,
        };
        if (expMs < nowMs) {
          expiredSubs.push(item);
        } else if (expMs <= sevenDaysAheadMs) {
          expiringSoonSubs.push(item);
        }
      }
    }
  }

  expiringSoonSubs.sort((a, b) => a.daysRemaining - b.daysRemaining);
  expiredSubs.sort((a, b) => b.daysRemaining - a.daysRemaining);

  const paidSubs = inicialSubs + commercialSubs + premiumSubs;
  const conversionRate = totalStores > 0 ? Number(((paidSubs / totalStores) * 100).toFixed(1)) : 0;

  let pendingRecharges = 0;
  let revenueThisMonth = 0;
  let revenueLastMonth = 0;
  let revenueTotal = 0;
  let revenueLast30Days = 0;
  let planSalesThisMonth = 0;
  let bonusesGrantedTotal = 0;

  for (const t of txs) {
    if (t.status === 'pendiente_verificacion') {
      pendingRecharges++;
    }
    if (t.status !== 'completado') continue;

    const amt = Number(t.amount) || 0;
    const bonus = Number(t.bonusAmount) || 0;
    const refDateRaw = t.approvedAt || t.createdAt;
    const refDate = refDateRaw ? new Date(refDateRaw) : new Date(t.createdAt);
    const validDate = !isNaN(refDate.getTime()) ? refDate : new Date(t.createdAt);
    const ym = getLimaYearMonth(validDate);
    const monthKey = `${ym.y}-${String(ym.m).padStart(2, '0')}`;
    const slot = fallbackSlotMap.get(monthKey);

    if (t.type === 'recarga_yape' || t.type === 'recarga_transferencia') {
      revenueTotal += amt;
      bonusesGrantedTotal += bonus;
      if (ym.y === currentYear && ym.m === currentMonth) revenueThisMonth += amt;
      if (ym.y === lastMonthYear && ym.m === lastMonthNum) revenueLastMonth += amt;
      if (validDate.getTime() >= thirtyDaysAgoMs) revenueLast30Days += amt;
      if (slot) slot.revenue = Number((slot.revenue + amt).toFixed(2));
    } else if (t.type === 'recarga_manual_admin') {
      const isWelcomeOrPromo =
        /bienvenida/i.test(t.title || '') || /^tx[-_]bono/i.test(t.id || '');
      if (isWelcomeOrPromo) {
        bonusesGrantedTotal += amt + bonus;
      } else {
        bonusesGrantedTotal += bonus;
      }
    } else if (t.type === 'pago_plan') {
      const spent = Math.abs(amt);
      if (ym.y === currentYear && ym.m === currentMonth) planSalesThisMonth += spent;
      if (slot) slot.planSales = Number((slot.planSales + spent).toFixed(2));
    }
  }

    const fallbackResult = {
      totalStores,
      activeStores,
      disabledStores,
      pausedStores,
      totalCirculatingBalance: Number(totalCirculatingBalance.toFixed(2)),
      activeSubs,
      freeSubs,
      inicialSubs,
      commercialSubs,
      premiumSubs,
      paidSubs,
      conversionRate,
      pendingRecharges,
      totalNews: newsCount,
      revenueThisMonth: Number(revenueThisMonth.toFixed(2)),
      revenueLastMonth: Number(revenueLastMonth.toFixed(2)),
      revenueLast30Days: Number(revenueLast30Days.toFixed(2)),
      revenueTotal: Number(revenueTotal.toFixed(2)),
      planSalesThisMonth: Number(planSalesThisMonth.toFixed(2)),
      bonusesGrantedTotal: Number(bonusesGrantedTotal.toFixed(2)),
      newStoresThisWeek,
      newStoresThisMonth,
      storesWithoutProducts,
      expiringSoonSubs,
      expiredSubs,
      onboardingMetrics,
      monthlySeries: fallbackSlots,
      waConnected: Number((snapshot as any).waConnected) || 0,
      waWaitingQr: Number((snapshot as any).waWaitingQr) || 0,
    };
    adminMetricsCache.set('default', fallbackResult);
    return fallbackResult;
  })().finally(() => {
    adminMetricsInFlight = null;
  });

  adminMetricsInFlight = task;
  return task;
}

export async function listAdminStores(
  prisma: PrismaClient,
  params: {
    q?: string;
    filter?: string;
    plan?: string;
    isStoreAdminSuspended: (store: {
      isDisabled?: boolean | null;
      disabledReason?: string | null;
      suspensionReason?: string | null;
    }) => boolean;
  }
) {
  const search = String(params.q || '').trim().toLowerCase();
  const statusFilter = String(params.filter || 'todas').trim();

  const { stores, plans } = await findAdminStoresWithPlanCounts(prisma, statusFilter);

  const plansLimitMap: Record<string, number | null> = {};
  for (const p of plans) {
    if (p.planKey) plansLimitMap[String(p.planKey).toLowerCase()] = p.productLimit ?? null;
  }

  let items = stores.map((st) => {
    const sub = st.subscription;
    const rawPlanKey = String(sub?.planConfig?.planKey || 'gratuito').toLowerCase();
    const isFree =
      rawPlanKey === 'gratuito' ||
      !sub ||
      sub.isCancelled ||
      sub.planIsActive === false;
    const planKey = isFree ? 'gratuito' : rawPlanKey;
    const rawPlanName = `PLAN_${planKey.toUpperCase()}`;
    const hasPlanConfig = Object.prototype.hasOwnProperty.call(plansLimitMap, planKey);
    const resolvedLimit = hasPlanConfig
      ? plansLimitMap[planKey]
      : sub?.planConfig?.productLimit ??
        (planKey === 'premium'
          ? null
          : planKey === 'comercial'
            ? 100
            : planKey === 'inicial'
              ? 50
              : 25);

    return {
      id: st.id,
      userId: st.userId,
      username: st.username,
      businessName: st.businessName || st.username,
      category: st.category || 'General',
      country: st.country || 'Perú',
      whatsappNumber: st.whatsappNumber || '',
      email: st.email || '',
      balance: Number(st.balance) || 0,
      isDisabled: Boolean(st.isDisabled),
      disabledReason: st.disabledReason || '',
      suspensionReason: st.suspensionReason || null,
      adminNotes: st.adminNotes || '',
      showMiWebModule: Boolean((st as any).showMiWebModule ?? true),
      moduleMayoristas: Boolean((st as any).moduleMayoristas),
      moduleAsesores: Boolean((st as any).moduleAsesores),
      planName: rawPlanName,
      planKey,
      planConfigId: sub?.planConfigId || `plan_${planKey}`,
      planConfigName: sub?.planConfig?.name || rawPlanName.replace('_', ' '),
      billingCycle: sub?.billingCycle || 'mensual',
      planExpiryDate:
        isFree || !sub?.planExpiryDate
          ? ''
          : sub.planExpiryDate instanceof Date
            ? sub.planExpiryDate.toISOString()
            : String(sub.planExpiryDate),
      planIsActive: sub?.planIsActive ?? true,
      productLimit: resolvedLimit,
      productCount: st._count?.products ?? 0,
      orderCount: st._count?.orders ?? 0,
      createdAt: st.createdAt ? new Date(st.createdAt).toLocaleDateString('es-PE') : '',
      onboardingProfile: (st as any).user?.onboardingProfile
        ? {
            salesChannels: (st as any).user.onboardingProfile.salesChannels || [],
            dailyOrdersRange: (st as any).user.onboardingProfile.dailyOrdersRange || '',
            businessModel: (st as any).user.onboardingProfile.businessModel || '',
            catalogSizeRange: (st as any).user.onboardingProfile.catalogSizeRange || '',
            monthlyAdSpendRange: (st as any).user.onboardingProfile.monthlyAdSpendRange || '',
            acquisitionSource: (st as any).user.onboardingProfile.acquisitionSource || '',
            acquisitionOtherDetail:
              (st as any).user.onboardingProfile.acquisitionOtherDetail || '',
            whatsappOnboardingOptIn: Boolean(
              (st as any).user.onboardingProfile.whatsappOnboardingOptIn
            ),
            completedAt: (st as any).user.onboardingProfile.completedAt
              ? new Date((st as any).user.onboardingProfile.completedAt).toISOString()
              : null,
          }
        : null,
    };
  });

  if (statusFilter === 'inactivas') {
    items = items.filter((st) => params.isStoreAdminSuspended(st));
  } else if (statusFilter === 'deshabilitadas') {
    items = items.filter((st) => st.isDisabled && !params.isStoreAdminSuspended(st));
  }

  const planFilter = String(params.plan || '').trim().toLowerCase();
  if (planFilter && planFilter !== 'todos') {
    items = items.filter((st) => st.planKey === planFilter);
  }

  if (search) {
    items = items.filter(
      (st) =>
        st.username.toLowerCase().includes(search) ||
        st.businessName.toLowerCase().includes(search) ||
        st.email.toLowerCase().includes(search) ||
        st.whatsappNumber.includes(search)
    );
  }

  return items;
}

export async function getAdminStoreHistory(prisma: PrismaClient, storeId: string) {
  const [transactions, subscription, storeDetail, orderStats] = await findStoreHistorySnapshot(
    prisma,
    storeId
  );

  return {
    transactions: transactions.map((t) => ({
      ...t,
      amount: Number(t.amount) || 0,
      bonusAmount: t.bonusAmount != null ? Number(t.bonusAmount) : 0,
    })),
    subscription,
    insight: {
      modules: {
        showMiWebModule: Boolean(storeDetail?.showMiWebModule ?? true),
        moduleMayoristas: Boolean(storeDetail?.moduleMayoristas),
        moduleAsesores: Boolean(storeDetail?.moduleAsesores),
      },
      chatbot: storeDetail?.chatbotConfig
        ? {
            connectionStatus: storeDetail.chatbotConfig.connectionStatus,
            connectedPhone: storeDetail.chatbotConfig.connectedPhone || null,
            evolutionInstanceName: storeDetail.chatbotConfig.evolutionInstanceName || null,
            isEnabled: Boolean(storeDetail.chatbotConfig.isEnabled),
            sellerActive: Boolean(storeDetail.chatbotConfig.sellerActive),
          }
        : null,
      orderStats: {
        totalOrders: orderStats?._count?._all ?? 0,
        totalSales: Number(orderStats?._sum?.amount) || 0,
        lastOrderAt: orderStats?._max?.createdAt
          ? new Date(orderStats._max.createdAt).toISOString()
          : null,
      },
    },
  };
}

export async function updateAdminStoreNotes(
  prisma: PrismaClient,
  params: { storeId: string; adminNotes: string; audit?: AdminAuditContext }
) {
  const cleanNotes = typeof params.adminNotes === 'string' ? params.adminNotes.trim() : '';
  const updated = await updateStoreAdminNotesRecord(prisma, params.storeId, cleanNotes || null);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'EDITAR_NOTAS_EMPRESA',
    targetEntity: 'Store',
    targetId: updated.id,
    targetName: updated.username,
    details: { adminNotes: updated.adminNotes },
  });

  return updated.adminNotes || '';
}

export async function adjustAdminStoreBalance(
  prisma: PrismaClient,
  params: {
    storeId: string;
    mode?: string;
    amount: number;
    bonusAmount?: number;
    reason: string;
    audit?: AdminAuditContext;
  }
) {
  const isDebit = params.mode === 'debit';
  const numericBonus = Math.max(0, Number(params.bonusAmount) || 0);
  const delta = isDebit ? -params.amount : params.amount + numericBonus;

  const result = await adjustStoreBalanceInTransaction(prisma, {
    storeId: params.storeId,
    isDebit,
    delta,
    amount: params.amount,
    numericBonus,
    reason: params.reason,
    adminUserId: params.audit?.adminUserId,
  });

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: isDebit ? 'AJUSTAR_SALDO' : 'AGREGAR_SALDO_MANUAL',
    targetEntity: 'Store',
    targetId: result.updatedStore.id,
    targetName: result.updatedStore.username,
    details: {
      mode: params.mode || 'credit',
      amount: params.amount,
      bonus: isDebit ? 0 : numericBonus,
      previousBalance: result.previousBalance,
      newBalance: result.nextBalance,
      reason: params.reason,
      transactionId: result.txRecord.id,
    },
  });

  invalidateAdminMetricsCache();
  invalidateStoreLookupCache(params.storeId);
  publishStoreInvalidate(params.storeId, ['balance', 'core']);

  return result.nextBalance;
}

export async function updateAdminStoreSubscription(
  prisma: PrismaClient,
  params: {
    storeId: string;
    normalizedPlan: string;
    normalizedCycle: string;
    planExpiryDate?: string;
    planIsActive: boolean;
    reason?: string;
    audit?: AdminAuditContext;
  }
) {
  const isFree = params.normalizedPlan === 'PLAN_GRATUITO';
  const store = await findStoreForSubscription(prisma, params.storeId);
  if (!store) return null;

  const planKey = params.normalizedPlan.replace('PLAN_', '').toLowerCase();
  const planCfg = await findPlanConfigByKey(prisma, planKey);

  let normalizedExpiry: Date | null = null;
  if (!isFree && params.planExpiryDate) {
    const dt = new Date(params.planExpiryDate);
    if (!isNaN(dt.getTime())) {
      normalizedExpiry = dt;
    }
  } else if (!isFree && !params.planExpiryDate) {
    const days =
      params.normalizedCycle === 'anual' ? 365 : params.normalizedCycle === 'trimestral' ? 90 : 30;
    normalizedExpiry = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  const sub = await upsertStoreSubscription(prisma, {
    storeId: params.storeId,
    normalizedCycle: params.normalizedCycle,
    normalizedExpiry,
    isFree,
    planIsActive: params.planIsActive,
    planConfigId: planCfg?.id,
    planKey,
  });

  await enforceCustomDomainPlanEntitlementForStore(prisma, params.storeId).catch((err) => {
    console.warn('[AdminSaas] Error enforcing custom domain entitlement after plan update:', err?.message || err);
  });

  invalidateStoreFeatureFlagsCache(params.storeId);
  invalidateStoreLookupCache(params.storeId);
  invalidateAdminMetricsCache();
  publishStoreInvalidate(params.storeId, ['core', 'settings']);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'MODIFICAR_SUSCRIPCION',
    targetEntity: 'Subscription',
    targetId: sub.id,
    targetName: store.username,
    details: {
      storeId: params.storeId,
      planName: params.normalizedPlan,
      billingCycle: params.normalizedCycle,
      planExpiryDate: normalizedExpiry ? normalizedExpiry.toISOString() : null,
      planIsActive: sub.planIsActive,
      reason: String(params.reason || '').trim() || 'Actualización manual desde SuperAdmin',
    },
  });

  return {
    ...sub,
    planExpiryDate: sub.planExpiryDate ? new Date(sub.planExpiryDate).toISOString() : null,
  };
}

export async function toggleAdminStoreStatus(
  prisma: PrismaClient,
  params: {
    storeId: string;
    isDisabled: boolean;
    reason?: string;
    invalidateStoreLookupCache: (keyOrId: string) => void;
    audit?: AdminAuditContext;
  }
) {
  const nextDisabled = Boolean(params.isDisabled);
  const cleanReason = typeof params.reason === 'string' ? params.reason.trim() : '';
  const updated = await updateStoreDisabledStatus(prisma, {
    storeId: params.storeId,
    isDisabled: nextDisabled,
    disabledReason: nextDisabled ? cleanReason || 'Desactivado por el administrador' : null,
  });

  params.invalidateStoreLookupCache(updated.id);
  params.invalidateStoreLookupCache(updated.username);
  invalidateAdminMetricsCache();
  publishStoreInvalidate(updated.id, ['core', 'settings']);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: nextDisabled ? 'DESACTIVAR_EMPRESA' : 'ACTIVAR_EMPRESA',
    targetEntity: 'Store',
    targetId: updated.id,
    targetName: updated.username,
    details: { isDisabled: nextDisabled, reason: updated.disabledReason },
  });

  return updated;
}

export async function deleteAdminStore(
  prisma: PrismaClient,
  deps: {
    invalidateStoreLookupCache: (keyOrId: string) => void;
    invalidateUserCache: (userId: string) => void;
    cleanupChatbotStoreState: (storeId: string) => void;
    deleteFromStorage: (urlOrKey: string) => Promise<boolean>;
  },
  params: {
    storeId: string;
    hardDelete: boolean;
    audit?: AdminAuditContext;
  }
): Promise<
  | { found: false }
  | { found: true; softDeleted: true; storeId: string }
  | {
      found: true;
      deleted: true;
      storeId: string;
      userDeleted: boolean;
      storageDeletedCount: number;
      evolutionInstancesDeleted: number;
    }
> {
  const store = await findStoreForDelete(prisma, params.storeId);
  if (!store) return { found: false };

  const targetUserId = store.userId;
  const targetUserEmail = (store.user?.email || store.email || '').trim().toLowerCase();
  const evolutionInstanceName = store.chatbotConfig?.evolutionInstanceName || null;
  const isOwnerAdmin =
    store.user?.role === 'admin' ||
    store.user?.role === 'superadmin' ||
    store.userId === params.audit?.adminUserId;

  const rawUrls: string[] = [];
  if (store.logoUrl) rawUrls.push(store.logoUrl);
  if (store.bannerUrl) rawUrls.push(store.bannerUrl);
  if (store.mobileBannerUrl) rawUrls.push(store.mobileBannerUrl);
  for (const cat of (store as any).categories || []) {
    if (cat?.imageUrl) rawUrls.push(cat.imageUrl);
  }
  for (const b of (store as any).brands || []) {
    if (b?.imageUrl) rawUrls.push(b.imageUrl);
  }
  for (const p of store.products) {
    if (Array.isArray(p.images)) {
      for (const img of p.images) {
        if (img) rawUrls.push(img);
      }
    }
    if (Array.isArray((p as any).variants)) {
      for (const v of (p as any).variants) {
        for (const opt of v?.options || []) {
          if (Array.isArray(opt?.images)) {
            for (const img of opt.images) {
              if (img) rawUrls.push(img);
            }
          }
          if (opt?.imageUrl) rawUrls.push(opt.imageUrl);
        }
      }
    }
    if (Array.isArray((p as any).skus)) {
      for (const sku of (p as any).skus) {
        if (sku?.imageUrl) rawUrls.push(sku.imageUrl);
        if (Array.isArray(sku?.images)) {
          for (const img of sku.images) {
            if (img) rawUrls.push(img);
          }
        }
      }
    }
  }
  for (const qr of (store as any).paymentConfig?.qrImages || []) {
    if (qr) rawUrls.push(qr);
  }
  for (const mm of (store as any).manualPaymentMethods || []) {
    for (const qr of mm?.qrImages || []) {
      if (qr) rawUrls.push(qr);
    }
  }
  for (const t of store.transactions) {
    if (t.receiptUrl) rawUrls.push(t.receiptUrl);
  }
  if ((store as any).chatbotAgentConfig) {
    rawUrls.push(...extractAgentConfigMediaUrls((store as any).chatbotAgentConfig.draftJson));
    rawUrls.push(...extractAgentConfigMediaUrls((store as any).chatbotAgentConfig.publishedJson));
  }
  for (const node of (store as any).agentFlowNodes || []) {
    for (const item of node?.mediaItems || []) {
      if (item?.url) rawUrls.push(item.url);
    }
  }
  const storeChatbotMedia = await findChatbotMessagesMediaByStore(prisma, store.id);
  for (const cm of storeChatbotMedia) {
    if (cm.mediaUrl) rawUrls.push(cm.mediaUrl);
  }

  const uniqueCandidateUrls = Array.from(
    new Set(
      rawUrls
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter((u) => Boolean(u) && !u.startsWith('data:') && !u.startsWith('blob:'))
    )
  );

  if (!params.hardDelete) {
    await softDeleteStoreRecord(prisma, store.id);
    deps.invalidateStoreLookupCache(store.id);
    deps.invalidateStoreLookupCache(store.username);
    return { found: true, softDeleted: true, storeId: store.id };
  }

  for (const p of store.products) {
    if (p.id) deletedProductIds.add(p.id);
  }

  let urlsToDelete = uniqueCandidateUrls;
  if (uniqueCandidateUrls.length > 0) {
    const {
      otherStores,
      otherCategories,
      otherBrands,
      otherProducts,
      otherVarOpts,
      otherSkus,
      otherTxs,
      otherChatbotMedia,
      otherPayConfigs,
      otherManualMethods,
      otherFlowMedia,
      otherAgentConfigs,
    } = await findSharedUrlsAcrossOtherStores(prisma, store.id, uniqueCandidateUrls);

    const sharedUrlsAndKeys = new Set<string>();
    const markShared = (raw: string | null | undefined) => {
      if (!raw || typeof raw !== 'string') return;
      const t = raw.trim();
      if (!t) return;
      sharedUrlsAndKeys.add(t);
      const nk = normalizeMaintenanceStorageKey(t);
      if (nk) sharedUrlsAndKeys.add(nk);
    };
    for (const os of otherStores) {
      markShared(os.logoUrl);
      markShared(os.bannerUrl);
      markShared(os.mobileBannerUrl);
    }
    for (const oc of otherCategories) markShared(oc.imageUrl);
    for (const ob of otherBrands) markShared(ob.imageUrl);
    for (const op of otherProducts) {
      for (const img of op.images || []) markShared(img);
    }
    for (const ovo of otherVarOpts) {
      markShared(ovo.imageUrl);
      for (const img of ovo.images || []) markShared(img);
    }
    for (const osku of otherSkus) {
      markShared(osku.imageUrl);
      for (const img of osku.images || []) markShared(img);
    }
    for (const ot of otherTxs) markShared(ot.receiptUrl);
    for (const ocm of otherChatbotMedia) markShared(ocm.mediaUrl);
    for (const opc of otherPayConfigs) {
      for (const qr of opc.qrImages || []) markShared(qr);
    }
    for (const omm of otherManualMethods) {
      for (const qr of omm.qrImages || []) markShared(qr);
    }
    for (const ofm of otherFlowMedia) markShared(ofm.url);
    for (const oac of otherAgentConfigs as Array<{ draftJson?: any; publishedJson?: any }>) {
      for (const u of extractAgentConfigMediaUrls(oac?.draftJson)) markShared(u);
      for (const u of extractAgentConfigMediaUrls(oac?.publishedJson)) markShared(u);
    }

    if (sharedUrlsAndKeys.size > 0) {
      urlsToDelete = uniqueCandidateUrls.filter((u) => {
        if (sharedUrlsAndKeys.has(u)) return false;
        const nk = normalizeMaintenanceStorageKey(u);
        return !nk || !sharedUrlsAndKeys.has(nk);
      });
    }
  }

  const userDeleted = await hardDeleteStoreGraphInTransaction(prisma, {
    storeId: store.id,
    targetUserId,
    targetUserEmail,
    isOwnerAdmin,
  });

  deps.invalidateStoreLookupCache(store.id);
  deps.invalidateStoreLookupCache(store.username);
  deps.cleanupChatbotStoreState(store.id);
  newsGlobalCache = null;
  if (targetUserId && userDeleted) {
    deps.invalidateUserCache(targetUserId);
  }

  const deletedEvolutionInstances: string[] = [];
  if (getEvolutionConfig().isConfigured) {
    try {
      const systemInstance = (process.env.EVOLUTION_SYSTEM_INSTANCE || '').trim();
      const candidateNames = new Set(
        [
          evolutionInstanceName,
          store.username ? normalizeEvolutionInstanceName(store.username) : null,
          normalizeEvolutionInstanceName(store.id),
        ].filter((v): v is string => Boolean(v && v.trim() && v !== systemInstance))
      );

      const evoList = await listAllEvolutionGoInstances().catch(() => ({ ok: false, instances: [] }));
      const targetsToDelete = new Set<string>();
      if (evoList.ok) {
        const webhookNeedle = `/api/chatbot/webhook/${store.id}`;
        for (const inst of evoList.instances) {
          if (!inst.name || (systemInstance && inst.name === systemInstance)) continue;
          if (candidateNames.has(inst.name) || (inst.webhook && inst.webhook.includes(webhookNeedle))) {
            targetsToDelete.add(inst.name);
          }
        }
      } else if (evolutionInstanceName && evolutionInstanceName !== systemInstance) {
        targetsToDelete.add(evolutionInstanceName);
      }

      if (targetsToDelete.size > 0) {
        const results = await Promise.allSettled(
          Array.from(targetsToDelete).map(async (instName) => {
            const ok = await deleteEvolutionInstance(instName);
            return { instName, ok };
          })
        );
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value.ok) {
            deletedEvolutionInstances.push(r.value.instName);
          }
        }
      }
    } catch (err) {
      console.warn(
        `[API /api/admin/stores/delete] Error limpiando instancias Evolution para tienda ${store.id}:`,
        err
      );
    }
  }

  let storageDeletedCount = 0;
  if (urlsToDelete.length > 0) {
    const storageResults = await Promise.allSettled(urlsToDelete.map((u) => deps.deleteFromStorage(u)));
    for (const r of storageResults) {
      if (r.status === 'fulfilled' && r.value) {
        storageDeletedCount += 1;
      }
    }
  }

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'ELIMINAR_EMPRESA',
    targetEntity: 'Store',
    targetId: store.id,
    targetName: store.username,
    details: {
      storeId: store.id,
      username: store.username,
      businessName: store.businessName,
      userDeleted,
      userEmail: store.user?.email || store.email,
      evolutionInstancesDeleted: deletedEvolutionInstances,
      storageUrlsFound: urlsToDelete.length,
      storageDeletedCount,
      deletedBy: params.audit?.adminEmail,
    },
  });

  console.log(
    `[API /api/admin/stores/delete] Tienda ${store.username} eliminada (userDeleted=${userDeleted}, storageFiles=${storageDeletedCount}/${urlsToDelete.length}, evolutionDeleted=${deletedEvolutionInstances.join(',') || 'none'}).`
  );

  return {
    found: true,
    deleted: true,
    storeId: store.id,
    userDeleted,
    storageDeletedCount,
    evolutionInstancesDeleted: deletedEvolutionInstances.length,
  };
}

export async function listAdminRecharges(prisma: PrismaClient, filter = 'todas') {
  const cleanFilter = String(filter || 'todas').trim();
  const txs = await findAdminRecharges(prisma, cleanFilter);

  return txs.map((t) => ({
    ...t,
    amount: Number(t.amount) || 0,
    bonusAmount: t.bonusAmount != null ? Number(t.bonusAmount) : 0,
    storeName: t.store?.businessName || t.store?.username || 'Empresa',
    storeUsername: t.store?.username || '',
    storeEmail: t.store?.email || '',
  }));
}

export async function reviewAdminRecharge(
  prisma: PrismaClient,
  params: {
    txId: string;
    newStatus: string;
    adminNotes?: string;
    badge?: string;
    audit?: AdminAuditContext;
  }
): Promise<
  | { ok: false; status: number; error: string }
  | { ok: true; status: 'completado' | 'rechazado'; newBalance: number; newsId: string | null }
> {
  const tx = await findRechargeForReview(prisma, params.txId);

  if (!tx) {
    return { ok: false, status: 404, error: 'Transacción no encontrada' };
  }

  if (tx.status !== 'pendiente_verificacion') {
    return { ok: false, status: 400, error: 'La transacción ya fue procesada anteriormente' };
  }

  const isApprove = params.newStatus === 'completado';
  const cleanNotes = (params.adminNotes || '').trim();
  const effectiveBadge = (params.badge || 'AVISO').toUpperCase();

  let newBalance = Number(tx.store.balance);
  let createdNewsId: string | null = null;

  if (isApprove) {
    const creditToAdd = Number(tx.amount) + Number(tx.bonusAmount || 0);
    newBalance = await approveRechargeTransaction(prisma, {
      txId: params.txId,
      storeId: tx.storeId,
      creditToAdd,
      cleanNotes,
      adminUserId: params.audit?.adminUserId,
    });

    recordAdminAuditLog(prisma, {
      audit: params.audit,
      action: 'APROBAR_RECARGA',
      targetEntity: 'BalanceTransaction',
      targetId: params.txId,
      targetName: tx.store.username,
      details: {
        amount: Number(tx.amount),
        bonus: tx.bonusAmount ? Number(tx.bonusAmount) : 0,
        totalCredit: creditToAdd,
        newBalance,
        notes: cleanNotes,
      },
    });
  } else {
    const formattedAmount = Number(tx.amount).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const newsDesc = cleanNotes
      ? `Tu comprobante de recarga por S/ ${formattedAmount}${tx.operationCode ? ` (Operación: ${tx.operationCode})` : ''} fue rechazado.\n\nMotivo / Observación: ${cleanNotes}\n\nPor favor verifica los datos o sube un nuevo comprobante legible desde la sección de Saldo.`
      : `Tu comprobante de recarga por S/ ${formattedAmount}${tx.operationCode ? ` (Operación: ${tx.operationCode})` : ''} fue rechazado por el administrador.\n\nPor favor verifica tus datos o envía un nuevo comprobante legible desde la sección de Saldo.`;

    createdNewsId = await rejectRechargeTransaction(prisma, {
      txId: params.txId,
      storeId: tx.storeId,
      amount: Number(tx.amount),
      cleanNotes,
      effectiveBadge,
      newsDesc,
      adminUserId: params.audit?.adminUserId,
    });

    recordAdminAuditLog(prisma, {
      audit: params.audit,
      action: 'RECHAZAR_RECARGA',
      targetEntity: 'BalanceTransaction',
      targetId: params.txId,
      targetName: tx.store.username,
      details: {
        amount: Number(tx.amount),
        notes: cleanNotes,
        storeId: tx.storeId,
        storeUsername: tx.store.username,
        createdNewsId,
      },
    });
  }

  invalidateAdminMetricsCache();
  invalidateStoreLookupCache(tx.storeId);
  publishStoreInvalidate(tx.storeId, ['balance', 'core']);
  if (!isApprove && createdNewsId) {
    announcementsGlobalCache = null;
    broadcastGlobalRealtimeEvent('announcements', tx.storeId);
  }

  return {
    ok: true,
    status: isApprove ? 'completado' : 'rechazado',
    newBalance,
    newsId: createdNewsId,
  };
}

export async function listAdminPlans(prisma: PrismaClient) {
  const plans = await findAllPlanConfigs(prisma);

  return plans.map((p) => {
    const trimTotal = Number(p.trimestralTotalPricePEN) || 0;
    const anualTotal = Number(p.anualTotalPricePEN) || 0;
    const key = String(p.planKey || '').toLowerCase();
    const canonicalName =
      key === 'premium'
        ? 'PLAN PREMIUM'
        : key === 'comercial'
        ? 'PLAN COMERCIAL'
        : key === 'inicial'
        ? 'PLAN INICIAL'
        : 'PLAN GRATUITO';
    const canonicalBadgeBg =
      key === 'premium'
        ? 'bg-[#a855f7]'
        : key === 'comercial'
        ? 'bg-[#ff7b72]'
        : key === 'gratuito'
        ? 'bg-emerald-100'
        : 'bg-[#86efac]';
    const canonicalBadgeText =
      key === 'premium' || key === 'comercial'
        ? 'text-white'
        : key === 'gratuito'
        ? 'text-emerald-800'
        : 'text-slate-800';
    return {
      id: p.id,
      planKey: p.planKey,
      name: canonicalName,
      maxProducts: p.productLimit ? `Hasta ${p.productLimit} productos.` : 'Sin límite.',
      productLimit: p.productLimit ?? null,
      storeLimit: p.storeLimit ?? null,
      badgeBg: canonicalBadgeBg,
      badgeText: canonicalBadgeText,
      monthlyRatePEN: Number(p.monthlyRatePEN) || 0,
      trimestralMonthlyRatePEN: trimTotal > 0 ? Number((trimTotal / 3).toFixed(2)) : 0,
      trimestralTotalPricePEN: trimTotal,
      trimestralOriginalPricePEN: Number(p.trimestralOriginalPricePEN) || 0,
      trimestralDiscountPercent: Number(p.trimestralDiscountPercent) || 0,
      anualMonthlyRatePEN: anualTotal > 0 ? Number((anualTotal / 12).toFixed(2)) : 0,
      anualTotalPricePEN: anualTotal,
      anualOriginalPricePEN: Number(p.anualOriginalPricePEN) || 0,
      anualDiscountPercent: Number(p.anualDiscountPercent) || 0,
      features: p.features || [],
      isActive: p.isActive ?? true,
      sortOrder: p.sortOrder ?? 0,
    };
  });
}

export async function updateAdminPlan(
  prisma: PrismaClient,
  params: { planId: string; planData: Record<string, any>; audit?: AdminAuditContext }
) {
  const { planId, planData } = params;
  const updatePayload: any = {};
  if (planData.name !== undefined) updatePayload.name = String(planData.name).trim();
  if ('productLimit' in planData) {
    updatePayload.productLimit =
      planData.productLimit === null || planData.productLimit === ''
        ? null
        : Math.max(1, Number(planData.productLimit));
  }
  if ('storeLimit' in planData) {
    updatePayload.storeLimit =
      planData.storeLimit === null || planData.storeLimit === ''
        ? null
        : Math.max(1, Number(planData.storeLimit));
  }
  if (planData.monthlyRatePEN !== undefined)
    updatePayload.monthlyRatePEN = Number(planData.monthlyRatePEN) || 0;
  if (planData.trimestralTotalPricePEN !== undefined)
    updatePayload.trimestralTotalPricePEN = Number(planData.trimestralTotalPricePEN) || 0;
  if (planData.trimestralOriginalPricePEN !== undefined)
    updatePayload.trimestralOriginalPricePEN = Number(planData.trimestralOriginalPricePEN) || 0;
  if (planData.trimestralDiscountPercent !== undefined)
    updatePayload.trimestralDiscountPercent = Number(planData.trimestralDiscountPercent) || 0;
  if (planData.anualTotalPricePEN !== undefined)
    updatePayload.anualTotalPricePEN = Number(planData.anualTotalPricePEN) || 0;
  if (planData.anualOriginalPricePEN !== undefined)
    updatePayload.anualOriginalPricePEN = Number(planData.anualOriginalPricePEN) || 0;
  if (planData.anualDiscountPercent !== undefined)
    updatePayload.anualDiscountPercent = Number(planData.anualDiscountPercent) || 0;
  if (Array.isArray(planData.features)) updatePayload.features = planData.features;
  if (planData.isActive !== undefined) updatePayload.isActive = Boolean(planData.isActive);

  const updated = await updatePlanConfigById(prisma, String(planId), updatePayload);

  invalidatePlansCache();
  invalidateStoreFeatureFlagsCache();
  broadcastGlobalRealtimeEvent('plans');

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'EDITAR_PLAN',
    targetEntity: 'Plan',
    targetId: updated.id,
    targetName: updated.name,
    details: updatePayload,
  });

  return updated;
}

export async function listAdminRubros(prisma: PrismaClient) {
  return findAllBusinessCategories(prisma);
}

export async function upsertAdminRubro(
  prisma: PrismaClient,
  params: {
    id?: string;
    name: string;
    sortOrder?: number;
    isActive?: boolean;
    invalidateRubrosCache?: () => void;
    audit?: AdminAuditContext;
  }
): Promise<{ ok: true; rubro: any } | { ok: false; status: number; error: string }> {
  const cleanName = params.name;
  const slugId =
    params.id && String(params.id).trim()
      ? String(params.id).trim()
      : `rubro_${cleanName
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')}`;

  const duplicate = await findDuplicateBusinessCategory(
    prisma,
    cleanName,
    params.id ? String(params.id) : undefined
  );
  if (duplicate) {
    return { ok: false, status: 400, error: `Ya existe un rubro llamado "${duplicate.name}"` };
  }

  const saved = await upsertBusinessCategory(prisma, {
    slugId,
    name: cleanName,
    sortOrder: params.sortOrder,
    isActive: params.isActive,
  });

  params.invalidateRubrosCache?.();
  broadcastGlobalRealtimeEvent('rubros');

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'GESTIONAR_RUBRO',
    targetEntity: 'BusinessCategory',
    targetId: saved.id,
    targetName: saved.name,
    details: { operation: params.id ? 'update' : 'create', rubro: saved },
  });

  return { ok: true, rubro: saved };
}

export async function deleteAdminRubro(
  prisma: PrismaClient,
  params: {
    id: string;
    invalidateRubrosCache?: () => void;
    audit?: AdminAuditContext;
  }
) {
  const existing = await findBusinessCategoryById(prisma, params.id);
  if (!existing) return null;

  await deleteBusinessCategoryById(prisma, params.id);
  params.invalidateRubrosCache?.();
  broadcastGlobalRealtimeEvent('rubros');

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'GESTIONAR_RUBRO',
    targetEntity: 'BusinessCategory',
    targetId: params.id,
    targetName: existing.name,
    details: { operation: 'delete', name: existing.name },
  });

  return existing;
}

export async function listAdminFeedbacks(prisma: PrismaClient) {
  const rows = await findAdminFeedbacks(prisma);

  return rows.map((f) => ({
    id: f.id,
    storeId: f.storeId,
    userId: f.userId,
    message: f.message,
    createdAt: f.createdAt
      ? new Date(f.createdAt).toLocaleDateString('es-PE', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '',
    storeName: f.store?.businessName || f.store?.username || 'Tienda',
    storeUsername: f.store?.username || '',
    storeEmail: f.store?.email || '',
    storeWhatsapp: f.store?.whatsappNumber || '',
  }));
}

export async function deleteAdminFeedback(
  prisma: PrismaClient,
  params: { id: string; audit?: AdminAuditContext }
) {
  const existing = await findFeedbackById(prisma, params.id);
  if (!existing) return null;

  await deleteFeedbackRecord(prisma, params.id);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'ELIMINAR_NOVEDAD',
    targetEntity: existing.storeId ? 'Store' : 'User',
    targetId: existing.storeId || existing.userId || params.id,
    targetName: existing.store?.username || 'Feedback',
    details: {
      operation: 'delete_feedback',
      deletedFeedbackId: params.id,
      messagePreview: existing.message.slice(0, 120),
    },
  });

  return existing;
}

export async function listAdminAuditLogs(
  prisma: PrismaClient,
  params: number | { limit?: number; q?: string; action?: string } = 100
) {
  const rawLimit = typeof params === 'number' ? params : params?.limit;
  const safeLimit = Math.min(250, Math.max(10, Number(rawLimit) || 100));
  const q = typeof params === 'object' ? params?.q : undefined;
  const action = typeof params === 'object' ? params?.action : undefined;

  const logs = await findAdminAuditLogs(prisma, { limit: safeLimit, q, action });
  return logs.map((l: any) => ({
    ...l,
    adminEmail: l.adminUser?.email || null,
    adminName: l.adminUser?.fullName || null,
    adminUser: undefined,
  }));
}

export async function listAdminUsers(
  prisma: PrismaClient,
  params: { q?: string; role?: string }
) {
  const q = String(params.q || '').trim();
  const roleFilter = String(params.role || 'admins').trim();
  return findAdminUsers(prisma, { q, roleFilter });
}

export async function updateAdminUserRole(
  prisma: PrismaClient,
  params: {
    targetUserId: string;
    role?: string;
    isActive?: boolean;
    invalidateUserCache: (userId: string) => void;
    audit?: AdminAuditContext;
  }
): Promise<{ ok: true; user: any } | { ok: false; status: number; error: string }> {
  const target = await findUserRoleRecord(prisma, params.targetUserId);
  if (!target) {
    return { ok: false, status: 404, error: 'Usuario no encontrado' };
  }

  const updateData: any = {};
  if (params.role !== undefined) {
    if (!['user', 'admin', 'superadmin'].includes(params.role)) {
      return { ok: false, status: 400, error: 'Rol no válido' };
    }
    updateData.role = params.role;
  }
  if (params.isActive !== undefined) {
    updateData.isActive = Boolean(params.isActive);
  }

  const updated = await updateUserRoleRecord(prisma, params.targetUserId, updateData);

  params.invalidateUserCache(updated.id);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'GESTIONAR_ROL_ADMIN',
    targetEntity: 'User',
    targetId: updated.id,
    targetName: updated.email,
    details: {
      previousRole: target.role,
      newRole: updated.role,
      previousActive: target.isActive,
      newActive: updated.isActive,
    },
  });

  return { ok: true, user: updated };
}

export async function listAdminStoreMembers(
  prisma: PrismaClient,
  storeId: string
): Promise<
  | {
      ok: true;
      owner: { userId: string; email: string; fullName: string };
      members: any[];
    }
  | { ok: false; status: number; error: string }
> {
  const store = await findStoreOwnerAndMembers(prisma, storeId);
  if (!store) {
    return { ok: false, status: 404, error: 'Tienda no encontrada' };
  }

  return {
    ok: true,
    owner: {
      userId: store.userId,
      email: store.user?.email || store.email || '',
      fullName: store.user?.fullName || store.businessName || store.username,
    },
    members: store.members || [],
  };
}

export async function grantOrUpdateAdminStoreMember(
  prisma: PrismaClient,
  deps: {
    invalidateStoreLookupCache: (keyOrId?: string) => void;
    invalidateUserCache: (userId: string) => void;
    invalidateUserCacheForUsersOrEmails?: (targets: {
      userIds?: string[];
      emails?: string[];
    }) => Promise<any>;
  },
  params: {
    storeId: string;
    email: string;
    name?: string | null;
    phone?: string | null;
    role: 'Admin' | 'Usuario';
    status: 'active' | 'pending';
    audit?: AdminAuditContext;
  }
): Promise<
  | { ok: true; member: any; members: any[] }
  | { ok: false; status: number; error: string }
> {
  const store = await findStoreOwnerAndMembers(prisma, params.storeId);
  if (!store) {
    return { ok: false, status: 404, error: 'Tienda no encontrada' };
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const ownerEmail = String(store.user?.email || store.email || '')
    .trim()
    .toLowerCase();

  const existingOwnerMember = (store.members || []).find(
    (m) => m.isOwner || m.email.trim().toLowerCase() === ownerEmail
  );

  if (
    (ownerEmail && cleanEmail === ownerEmail) ||
    (existingOwnerMember && existingOwnerMember.email.trim().toLowerCase() === cleanEmail && existingOwnerMember.isOwner)
  ) {
    return {
      ok: false,
      status: 400,
      error: 'El propietario de la tienda ya tiene acceso total y no puede modificarse como miembro.',
    };
  }

  const alreadyExists = (store.members || []).some(
    (m) => m.email.trim().toLowerCase() === cleanEmail
  );
  if (!alreadyExists && (store.members || []).length >= 15) {
    return {
      ok: false,
      status: 400,
      error: 'Esta tienda alcanzó el límite máximo de 15 miembros permitidos.',
    };
  }

  const matchedUser = await findUserByEmailInsensitive(prisma, cleanEmail);
  if (matchedUser && matchedUser.id === store.userId) {
    return {
      ok: false,
      status: 400,
      error: 'Este usuario ya es el propietario de la tienda.',
    };
  }

  const resolvedName =
    (params.name && params.name.trim()) ||
    matchedUser?.fullName?.trim() ||
    cleanEmail.split('@')[0] ||
    'Usuario';
  const resolvedPhone = (params.phone && params.phone.trim()) || matchedUser?.phone?.trim() || '';

  const member = await upsertStoreMemberByAdmin(prisma, {
    storeId: store.id,
    email: cleanEmail,
    userId: matchedUser?.id || null,
    grantedByUserId: params.audit?.adminUserId,
    name: resolvedName,
    phone: resolvedPhone,
    role: params.role,
    status: params.status,
  });

  deps.invalidateStoreLookupCache(store.id);
  deps.invalidateStoreLookupCache(store.username);
  if (deps.invalidateUserCacheForUsersOrEmails) {
    await deps
      .invalidateUserCacheForUsersOrEmails({
        userIds: matchedUser?.id ? [matchedUser.id] : [],
        emails: [cleanEmail],
      })
      .catch(() => {});
  } else if (matchedUser?.id) {
    deps.invalidateUserCache(matchedUser.id);
  }
  publishStoreInvalidate(store.id, ['workspace', 'settings', 'core']);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'GESTIONAR_MIEMBRO_TIENDA',
    targetEntity: 'Store',
    targetId: store.id,
    targetName: store.username,
    details: {
      operation: alreadyExists ? 'update' : 'grant',
      memberEmail: cleanEmail,
      memberUserId: matchedUser?.id || null,
      role: params.role,
      status: params.status,
    },
  });

  const refreshed = await findStoreOwnerAndMembers(prisma, store.id);
  return {
    ok: true,
    member,
    members: refreshed?.members || [],
  };
}

export async function revokeAdminStoreMember(
  prisma: PrismaClient,
  deps: {
    invalidateStoreLookupCache: (keyOrId?: string) => void;
    invalidateUserCache: (userId: string) => void;
    invalidateUserCacheForUsersOrEmails?: (targets: {
      userIds?: string[];
      emails?: string[];
    }) => Promise<any>;
  },
  params: {
    storeId: string;
    memberId: string;
    audit?: AdminAuditContext;
  }
): Promise<{ ok: true; members: any[] } | { ok: false; status: number; error: string }> {
  const store = await findStoreOwnerAndMembers(prisma, params.storeId);
  if (!store) {
    return { ok: false, status: 404, error: 'Tienda no encontrada' };
  }

  const deleted = await deleteStoreMemberByAdmin(prisma, store.id, params.memberId);
  if (!deleted.found) {
    return { ok: false, status: 404, error: 'Miembro no encontrado en esta tienda' };
  }
  if (deleted.isOwner) {
    return { ok: false, status: 400, error: 'No se puede revocar el acceso del propietario.' };
  }

  deps.invalidateStoreLookupCache(store.id);
  deps.invalidateStoreLookupCache(store.username);
  if (deps.invalidateUserCacheForUsersOrEmails) {
    await deps
      .invalidateUserCacheForUsersOrEmails({
        userIds: deleted.existing.userId ? [deleted.existing.userId] : [],
        emails: [deleted.existing.email],
      })
      .catch(() => {});
  } else if (deleted.existing.userId) {
    deps.invalidateUserCache(deleted.existing.userId);
  }
  publishStoreInvalidate(store.id, ['workspace', 'settings', 'core']);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'GESTIONAR_MIEMBRO_TIENDA',
    targetEntity: 'Store',
    targetId: store.id,
    targetName: store.username,
    details: {
      operation: 'revoke',
      memberId: deleted.existing.id,
      memberEmail: deleted.existing.email,
      previousRole: deleted.existing.role,
    },
  });

  const refreshed = await findStoreOwnerAndMembers(prisma, store.id);
  return {
    ok: true,
    members: refreshed?.members || [],
  };
}

export async function bulkToggleAdminStores(
  prisma: PrismaClient,
  params: {
    storeIds: string[];
    isDisabled: boolean;
    reason?: string;
    invalidateStoreLookupCache: (keyOrId: string) => void;
    audit?: AdminAuditContext;
  }
) {
  const nextDisabled = Boolean(params.isDisabled);
  const cleanReason = typeof params.reason === 'string' ? params.reason.trim() : '';
  const disabledReason = nextDisabled
    ? cleanReason || 'Desactivado masivamente por el administrador'
    : null;

  const updatedStores = await bulkUpdateStoresDisabledStatus(prisma, {
    storeIds: params.storeIds,
    isDisabled: nextDisabled,
    disabledReason,
  });

  for (const s of updatedStores) {
    params.invalidateStoreLookupCache(s.id);
    params.invalidateStoreLookupCache(s.username);
    publishStoreInvalidate(s.id, ['core', 'settings']);
  }
  invalidateAdminMetricsCache();

  if (updatedStores.length > 0) {
    recordAdminAuditLog(prisma, {
      audit: params.audit,
      action: nextDisabled ? 'DESACTIVAR_EMPRESA' : 'ACTIVAR_EMPRESA',
      targetEntity: 'Store',
      targetId: updatedStores[0].id,
      targetName: `${updatedStores.length} empresas`,
      details: {
        bulk: true,
        count: updatedStores.length,
        storeUsernames: updatedStores.map((s) => s.username).slice(0, 25),
        isDisabled: nextDisabled,
        reason: disabledReason,
      },
    });
  }

  return { count: updatedStores.length, storeIds: updatedStores.map((s) => s.id), isDisabled: nextDisabled };
}

export async function notifyAdminStores(
  prisma: PrismaClient,
  params: {
    storeIds: string[];
    badge: string;
    title: string;
    description: string;
    audit?: AdminAuditContext;
  }
) {
  const created = await createTargetedNewsBatch(prisma, {
    storeIds: params.storeIds,
    badge: params.badge,
    title: params.title,
    description: params.description,
    authorId: params.audit?.adminUserId || null,
  });

  announcementsGlobalCache = null;
  invalidateAdminMetricsCache();
  for (const item of created) {
    broadcastGlobalRealtimeEvent('announcements', item.store.id);
  }

  if (created.length > 0) {
    recordAdminAuditLog(prisma, {
      audit: params.audit,
      action: 'CREAR_ANUNCIO',
      targetEntity: 'Announcement',
      targetId: created[0].newsItem.id,
      targetName: `${params.title} (${created.length} empresa${created.length === 1 ? '' : 's'})`,
      details: {
        targetedNotice: true,
        badge: params.badge,
        count: created.length,
        storeUsernames: created.map((c) => c.store.username).slice(0, 25),
      },
    });
  }

  return { count: created.length };
}

export async function updateAdminStoreModules(
  prisma: PrismaClient,
  params: {
    storeId: string;
    showMiWebModule?: boolean;
    moduleMayoristas?: boolean;
    moduleAsesores?: boolean;
    invalidateStoreLookupCache: (keyOrId: string) => void;
    audit?: AdminAuditContext;
  }
) {
  const updated = await updateStoreModulesRecord(prisma, {
    storeId: params.storeId,
    showMiWebModule: params.showMiWebModule,
    moduleMayoristas: params.moduleMayoristas,
    moduleAsesores: params.moduleAsesores,
  });

  invalidateStoreFeatureFlagsCache(updated.id);
  params.invalidateStoreLookupCache(updated.id);
  params.invalidateStoreLookupCache(updated.username);
  publishStoreInvalidate(updated.id, ['core', 'settings']);

  recordAdminAuditLog(prisma, {
    audit: params.audit,
    action: 'EDITAR_CONFIG_SAAS',
    targetEntity: 'Store',
    targetId: updated.id,
    targetName: updated.username,
    details: {
      operation: 'toggle_store_modules',
      showMiWebModule: updated.showMiWebModule,
      moduleMayoristas: updated.moduleMayoristas,
      moduleAsesores: updated.moduleAsesores,
    },
  });

  return updated;
}

