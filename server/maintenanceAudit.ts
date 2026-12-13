import fs from 'node:fs';
import path from 'node:path';
import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3';
import { PrismaClient } from '@prisma/client';
import {
  decryptPrivatePayload,
  inspectPrivateEnvelope,
  redactStorageKeyForLog,
} from './privateMediaCrypto';
import {
  deleteEvolutionInstance,
  getEvolutionConfig,
  listAllEvolutionGoInstances,
  normalizeEvolutionInstanceName,
} from './chatbot/evolutionClient';

export interface MaintenanceR2Config {
  bucketName: string;
  privateBucketName: string;
  publicUrl: string;
  isConfigured: boolean;
}

const KNOWN_STORAGE_PREFIXES = [
  'products/',
  'design/',
  'catalog/',
  'faq-media/',
  'private/',
  'receipts/',
  'chatbot-media/',
];

export function normalizeMaintenanceStorageKey(rawKey: string | null | undefined): string | null {
  if (!rawKey || typeof rawKey !== 'string') return null;
  let decoded = rawKey.trim();
  if (!decoded) return null;
  try {
    if (decoded.includes('%')) {
      decoded = decodeURIComponent(decoded);
    }
  } catch {
    // keep raw string if percent encoding is malformed
  }
  const clean = decoded.trim().replace(/^\/+/, '');
  if (!clean || clean.includes('..') || clean.includes('\\') || clean.includes('\0') || clean.includes('?') || clean.includes('#')) {
    return null;
  }
  if (!/^[a-zA-Z0-9/_. -]+$/.test(clean)) return null;
  return clean;
}

function stripBucketOrPublicPrefix(
  pathname: string,
  config?: Pick<MaintenanceR2Config, 'bucketName' | 'privateBucketName' | 'publicUrl'>
): string {
  let pathClean = pathname.replace(/^\/+/, '');
  if (config?.publicUrl) {
    try {
      const pubParsed = new URL(config.publicUrl);
      const pubPrefix = pubParsed.pathname.replace(/^\/+/, '').replace(/\/+$/, '');
      if (pubPrefix && pathClean.startsWith(`${pubPrefix}/`)) {
        pathClean = pathClean.slice(pubPrefix.length + 1);
      }
    } catch {
      // ignore invalid R2_PUBLIC_URL
    }
  }
  if (config?.privateBucketName && pathClean.startsWith(`${config.privateBucketName}/`)) {
    pathClean = pathClean.slice(config.privateBucketName.length + 1);
  }
  if (config?.bucketName && pathClean.startsWith(`${config.bucketName}/`)) {
    pathClean = pathClean.slice(config.bucketName.length + 1);
  }
  return pathClean;
}

export function isOwnedStorageUrl(
  urlOrKey: string | null | undefined,
  config?: Pick<MaintenanceR2Config, 'bucketName' | 'privateBucketName' | 'publicUrl'>
): boolean {
  if (!urlOrKey || typeof urlOrKey !== 'string') return false;
  const clean = urlOrKey.trim();
  if (!clean || clean.startsWith('data:') || clean.startsWith('blob:')) return false;

  if (clean.startsWith('/api/media/private') || clean.includes('/api/media/private?')) {
    return true;
  }
  if (clean.startsWith('/uploads/') || clean.includes('/uploads/')) {
    return true;
  }

  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    try {
      const parsed = new URL(clean);
      const host = parsed.hostname.toLowerCase();
      if (config?.publicUrl) {
        try {
          const pubHost = new URL(config.publicUrl).hostname.toLowerCase();
          if (pubHost && host === pubHost) {
            return true;
          }
        } catch {
          // ignore malformed publicUrl
        }
      }
      if (host.endsWith('.r2.dev') || host.endsWith('.r2.cloudflarestorage.com')) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  // Bare storage keys
  const bare = clean.replace(/^\/+/, '');
  return KNOWN_STORAGE_PREFIXES.some((p) => bare.startsWith(p));
}

export function extractOwnedStorageKey(
  urlOrKey: string | null | undefined,
  config?: Pick<MaintenanceR2Config, 'bucketName' | 'privateBucketName' | 'publicUrl'>
): string | null {
  if (!urlOrKey || typeof urlOrKey !== 'string') return null;
  const clean = urlOrKey.trim();
  if (!clean || clean.startsWith('data:') || clean.startsWith('blob:')) return null;

  try {
    if (clean.includes('/api/media/private')) {
      const parsed = new URL(clean, 'http://local');
      const keyParam = parsed.searchParams.get('key');
      return normalizeMaintenanceStorageKey(keyParam);
    }

    if (clean.startsWith('/uploads/')) {
      return normalizeMaintenanceStorageKey(clean.replace(/^\/uploads\//, ''));
    }
    if (clean.includes('/uploads/')) {
      const idx = clean.indexOf('/uploads/');
      return normalizeMaintenanceStorageKey(clean.substring(idx + 9));
    }

    if (clean.startsWith('http://') || clean.startsWith('https://')) {
      if (!isOwnedStorageUrl(clean, config)) {
        return null;
      }
      const parsed = new URL(clean);
      const stripped = stripBucketOrPublicPrefix(parsed.pathname, config);
      return normalizeMaintenanceStorageKey(stripped);
    }

    if (isOwnedStorageUrl(clean, config)) {
      return normalizeMaintenanceStorageKey(clean);
    }
    return null;
  } catch {
    return null;
  }
}

export function isInvalidDbMediaReference(
  rawUrl: string,
  options: { allowDataUrl?: boolean } = {}
): string | null {
  const clean = rawUrl.trim();
  if (!clean) return 'empty_url';
  const lower = clean.toLowerCase();
  if (lower.startsWith('blob:')) return 'blob_url';
  if (lower.startsWith('data:')) {
    return options.allowDataUrl ? null : 'data_url';
  }
  if (clean.includes('/api/media/private')) {
    const key = extractOwnedStorageKey(clean);
    if (!key) return 'malformed_private_url';
    if (!key.startsWith('private/') && !key.startsWith('receipts/') && !key.startsWith('chatbot-media/')) {
      return 'invalid_private_folder';
    }
    return null;
  }
  if (clean.startsWith('/uploads/')) {
    const key = extractOwnedStorageKey(clean);
    if (!key) return 'malformed_local_upload_url';
    return null;
  }
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    try {
      const parsed = new URL(clean);
      if (!parsed.hostname || !parsed.hostname.includes('.')) {
        return 'invalid_hostname';
      }
      return null;
    } catch {
      return 'malformed_http_url';
    }
  }
  return 'unrecognized_url';
}

/**
 * Extrae todas las URLs multimedia referenciadas dentro de `ChatbotAgentConfig`
 * (`draftJson`, `publishedJson` o `AgentConfigBundle`): catálogo visual (PDFs/imágenes),
 * FAQs, adjuntos de recordatorios y adjuntos/saludos en nodos de flujo.
 */
export function extractAgentConfigMediaUrls(root: unknown): string[] {
  if (!root || typeof root !== 'object') return [];
  const node = root as Record<string, any>;
  const urls = new Set<string>();

  const pushUrl = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const clean = raw.trim();
    if (!clean || clean.startsWith('data:') || clean.startsWith('blob:')) return;
    urls.add(clean);
  };

  // 1. Catálogo visual (PDFs e imágenes)
  const vc = node.visualCatalog;
  if (vc && typeof vc === 'object') {
    for (const list of [vc.draftItems, vc.publishedItems]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item && typeof item === 'object') {
          pushUrl((item as any).url);
        }
      }
    }
  }

  // 2. FAQs (imágenes, videos, audios, PDFs)
  if (Array.isArray(node.faqs)) {
    for (const faq of node.faqs) {
      if (faq && typeof faq === 'object') {
        pushUrl((faq as any).mediaUrl);
      }
    }
  }

  // 3. Recordatorios (adjuntos por paso)
  const reminders = node.reminders;
  if (reminders && typeof reminders === 'object') {
    const stepsContainer = (reminders as any).steps;
    const stepList = Array.isArray(stepsContainer)
      ? stepsContainer
      : stepsContainer && typeof stepsContainer === 'object'
        ? Object.values(stepsContainer)
        : [];
    for (const st of stepList) {
      if (st && typeof st === 'object') {
        pushUrl((st as any).attachmentUrl);
        pushUrl((st as any).mediaUrl);
        pushUrl((st as any).url);
      }
    }
  }

  // 4. Flujos conversacionales (greetingItems, mediaAttachments, mediaItems)
  const flows = node.flows;
  if (flows && typeof flows === 'object' && Array.isArray((flows as any).nodes)) {
    for (const fn of (flows as any).nodes) {
      if (!fn || typeof fn !== 'object') continue;
      if (Array.isArray((fn as any).greetingItems)) {
        for (const gi of (fn as any).greetingItems) {
          if (gi && typeof gi === 'object') {
            pushUrl((gi as any).url);
            pushUrl((gi as any).mediaUrl);
            pushUrl((gi as any).dataUrl);
          }
        }
      }
      for (const list of [(fn as any).mediaAttachments, (fn as any).mediaItems]) {
        if (!Array.isArray(list)) continue;
        for (const mi of list) {
          if (mi && typeof mi === 'object') {
            pushUrl((mi as any).url);
            pushUrl((mi as any).dataUrl);
            pushUrl((mi as any).mediaUrl);
          }
        }
      }
    }
  }

  // 5. Snapshot publicado anidado (si el caller pasó el AgentConfigBundle completo)
  if (node.publishedSnapshot && typeof node.publishedSnapshot === 'object') {
    for (const nestedUrl of extractAgentConfigMediaUrls(node.publishedSnapshot)) {
      urls.add(nestedUrl);
    }
  }

  return Array.from(urls);
}

function isErrorPayloadHeader(buf: Buffer): boolean {
  if (!buf || buf.length === 0) return false;
  const text = buf
    .subarray(0, Math.min(buf.length, 256))
    .toString('utf8')
    .trimStart()
    .toLowerCase();
  return (
    text.startsWith('<!doctype') ||
    text.startsWith('<html') ||
    text.startsWith('<?xml') ||
    text.startsWith('<error>') ||
    text.startsWith('{"error":')
  );
}

async function readRangePrefix(
  s3: S3Client,
  bucket: string,
  key: string,
  bytes = 256
): Promise<Buffer | null> {
  try {
    const res = await s3.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        Range: `bytes=0-${bytes - 1}`,
      })
    );
    if (!res.Body) return Buffer.alloc(0);
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const c of res.Body as any) {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      chunks.push(buf);
      total += buf.length;
      if (total >= bytes) break;
    }
    return Buffer.concat(chunks).subarray(0, bytes);
  } catch {
    return null;
  }
}

async function readFullSmallObject(
  s3: S3Client,
  bucket: string,
  key: string,
  maxBytes = 2 * 1024 * 1024
): Promise<Buffer | null> {
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (typeof res.ContentLength === 'number' && res.ContentLength > maxBytes) {
      return null;
    }
    if (!res.Body) return Buffer.alloc(0);
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const c of res.Body as any) {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      total += buf.length;
      if (total > maxBytes) return null;
      chunks.push(buf);
    }
    return Buffer.concat(chunks);
  } catch {
    return null;
  }
}

async function checkExternalUrlBroken(url: string): Promise<boolean> {
  try {
    const headRes = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
    });
    if (headRes.status === 404 || headRes.status === 410) {
      return true;
    }
    if (headRes.status === 405 || headRes.status === 501) {
      const getRes = await fetch(url, {
        method: 'GET',
        headers: { Range: 'bytes=0-0' },
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
      });
      if (getRes.status === 404 || getRes.status === 410) {
        return true;
      }
    }
    return false;
  } catch {
    // Do not delete external URLs on transient network timeouts/DNS blips
    return false;
  }
}

export interface BrokenDbMediaRef {
  table:
    | 'stores'
    | 'categories'
    | 'brands'
    | 'products'
    | 'product_variant_options'
    | 'product_skus'
    | 'balance_transactions'
    | 'chatbot_messages'
    | 'store_payment_configs'
    | 'store_manual_payment_methods'
    | 'agent_flow_media_items'
    | 'blog_posts'
    | 'tutorials';
  recordId: string;
  field: string;
  reason: string;
  sample: string;
}

export interface R2AndMediaAuditReport {
  mode: 'DRY_RUN' | 'EXECUTED';
  databaseConnected: boolean;
  r2Configured: boolean;
  bucketsScanned: string[];
  graceMinutes: number;
  checkExternalUrls: boolean;
  warnings: string[];
  summary: {
    totalDbMediaUrlsScanned: number;
    uniqueStorageKeysReferenced: number;
    r2ObjectsScanned: number;
    r2OrphanObjectsFound: number;
    r2BrokenObjectsFound: number;
    r2SkippedRecentGrace: number;
    r2ObjectsDeleted: number;
    localFilesScanned: number;
    localOrphanFilesFound: number;
    localBrokenFilesFound: number;
    localFilesDeleted: number;
    dbBrokenRefsFound: number;
    dbDuplicateImagesFound: number;
    dbRecordsCleaned: number;
    dbMediaEntriesRemoved: number;
  };
  samples: {
    r2OrphanKeys: Array<{ bucket: string; key: string; size: number; lastModified: string | null }>;
    r2BrokenKeys: Array<{ bucket: string; key: string; reason: string; size: number }>;
    localOrphanPaths: Array<{ path: string; size: number }>;
    localBrokenPaths: Array<{ path: string; reason: string }>;
    dbBrokenRefs: BrokenDbMediaRef[];
    dbDuplicateImageProducts: Array<{ productId: string; removedDuplicates: number }>;
  };
}

export interface R2AuditDeps {
  prisma: PrismaClient;
  s3: S3Client | null;
  r2Config: MaintenanceR2Config;
  localUploadsDir: string;
  privateUploadsDir: string;
  pendingPrivateUploadOwners?: Map<string, { userId: string; expiresAt: number }>;
  onStoresModified?: () => void;
}

export interface R2AuditOptions {
  dryRun: boolean;
  graceMinutes?: number;
  checkExternalUrls?: boolean;
}

export async function runR2AndMediaAudit(
  deps: R2AuditDeps,
  options: R2AuditOptions
): Promise<R2AndMediaAuditReport> {
  const dryRun = options.dryRun;
  const graceMinutes = Number.isFinite(options.graceMinutes)
    ? Math.max(0, Math.min(10080, Number(options.graceMinutes)))
    : 15;
  const checkExternalUrls = Boolean(options.checkExternalUrls);
  const graceCutoffMs = Date.now() - graceMinutes * 60_000;
  const hasDatabase = Boolean(process.env.DATABASE_URL);
  const warnings: string[] = [];

  const report: R2AndMediaAuditReport = {
    mode: dryRun ? 'DRY_RUN' : 'EXECUTED',
    databaseConnected: hasDatabase,
    r2Configured: deps.r2Config.isConfigured && Boolean(deps.s3),
    bucketsScanned: [],
    graceMinutes,
    checkExternalUrls,
    warnings,
    summary: {
      totalDbMediaUrlsScanned: 0,
      uniqueStorageKeysReferenced: 0,
      r2ObjectsScanned: 0,
      r2OrphanObjectsFound: 0,
      r2BrokenObjectsFound: 0,
      r2SkippedRecentGrace: 0,
      r2ObjectsDeleted: 0,
      localFilesScanned: 0,
      localOrphanFilesFound: 0,
      localBrokenFilesFound: 0,
      localFilesDeleted: 0,
      dbBrokenRefsFound: 0,
      dbDuplicateImagesFound: 0,
      dbRecordsCleaned: 0,
      dbMediaEntriesRemoved: 0,
    },
    samples: {
      r2OrphanKeys: [],
      r2BrokenKeys: [],
      localOrphanPaths: [],
      localBrokenPaths: [],
      dbBrokenRefs: [],
      dbDuplicateImageProducts: [],
    },
  };

  if (!hasDatabase) {
    warnings.push(
      'DATABASE_URL no está configurada: no se puede verificar referencias en base de datos ni eliminar huérfanos en R2 de forma segura.'
    );
    return report;
  }

  if (!report.r2Configured) {
    warnings.push(
      'Cloudflare R2 no está configurado en el entorno: se auditarán archivos locales y URLs inline inválidas sin marcar URLs remotas de R2 como faltantes.'
    );
  }

  // 1. Collect all DB media references
  const [
    stores,
    categories,
    brands,
    products,
    variantOptions,
    productSkus,
    transactions,
    chatbotMessages,
    paymentConfigs,
    manualPaymentMethods,
    flowMediaItems,
    agentConfigs,
    blogPostMediaRows,
    tutorialMediaRows,
  ] = await Promise.all([
    deps.prisma.store.findMany({
      select: { id: true, logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
    }),
    deps.prisma.category.findMany({
      where: { imageUrl: { not: null } },
      select: { id: true, imageUrl: true },
    }),
    deps.prisma.brand.findMany({
      where: { imageUrl: { not: null } },
      select: { id: true, imageUrl: true },
    }),
    deps.prisma.product.findMany({
      select: { id: true, images: true },
    }),
    deps.prisma.productVariantOption.findMany({
      where: {
        OR: [{ imageUrl: { not: null } }, { images: { isEmpty: false } }],
      },
      select: { id: true, imageUrl: true, images: true },
    }),
    deps.prisma.productSku.findMany({
      where: {
        OR: [{ imageUrl: { not: null } }, { images: { isEmpty: false } }],
      },
      select: { id: true, imageUrl: true, images: true },
    }),
    deps.prisma.balanceTransaction.findMany({
      where: { receiptUrl: { not: null } },
      select: { id: true, receiptUrl: true },
    }),
    deps.prisma.chatbotMessage.findMany({
      where: { mediaUrl: { not: null } },
      select: { id: true, mediaUrl: true },
    }),
    deps.prisma.storePaymentConfig.findMany({
      select: { id: true, qrImages: true },
    }),
    deps.prisma.storeManualPaymentMethod.findMany({
      select: { id: true, qrImages: true },
    }),
    deps.prisma.agentFlowMediaItem.findMany({
      where: { url: { not: null } },
      select: { id: true, url: true },
    }),
    typeof (deps.prisma as any)?.chatbotAgentConfig?.findMany === 'function'
      ? (deps.prisma as any).chatbotAgentConfig.findMany({
          select: { id: true, draftJson: true, publishedJson: true },
        })
      : Promise.resolve([]),
    typeof (deps.prisma as any)?.blogPost?.findMany === 'function'
      ? (deps.prisma as any).blogPost
          .findMany({
            where: { coverImageUrl: { not: null } },
            select: { id: true, coverImageUrl: true },
          })
          .catch(() => [])
      : Promise.resolve([]),
    typeof (deps.prisma as any)?.tutorialItem?.findMany === 'function'
      ? (deps.prisma as any).tutorialItem
          .findMany({
            select: { id: true, videoUrl: true },
          })
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const referencedKeys = new Set<string>();
  const externalUrls = new Set<string>();
  const dbRefRecords: Array<{
    table: BrokenDbMediaRef['table'];
    recordId: string;
    field: string;
    rawUrl: string;
    key: string | null;
    isExternalHttp: boolean;
    inlineInvalidReason: string | null;
  }> = [];

  const registerUrl = (
    table: BrokenDbMediaRef['table'],
    recordId: string,
    field: string,
    rawUrl: string | null | undefined,
    allowDataUrl = false
  ) => {
    if (rawUrl === null || rawUrl === undefined) return;
    if (typeof rawUrl !== 'string') return;
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      if (table === 'products') {
        dbRefRecords.push({
          table,
          recordId,
          field,
          rawUrl,
          key: null,
          isExternalHttp: false,
          inlineInvalidReason: 'empty_url',
        });
      }
      return;
    }

    report.summary.totalDbMediaUrlsScanned += 1;
    const inlineInvalidReason = isInvalidDbMediaReference(trimmed, { allowDataUrl });
    const ownedKey = !inlineInvalidReason ? extractOwnedStorageKey(trimmed, deps.r2Config) : null;
    const isExtHttp =
      !inlineInvalidReason &&
      !ownedKey &&
      (trimmed.toLowerCase().startsWith('http://') || trimmed.toLowerCase().startsWith('https://'));

    if (ownedKey) {
      referencedKeys.add(ownedKey);
    } else if (isExtHttp) {
      externalUrls.add(trimmed);
    }

    dbRefRecords.push({
      table,
      recordId,
      field,
      rawUrl: trimmed,
      key: ownedKey,
      isExternalHttp: isExtHttp,
      inlineInvalidReason,
    });
  };

  for (const s of stores) {
    if (s.logoUrl) registerUrl('stores', s.id, 'logoUrl', s.logoUrl);
    if (s.bannerUrl) registerUrl('stores', s.id, 'bannerUrl', s.bannerUrl);
    if (s.mobileBannerUrl) registerUrl('stores', s.id, 'mobileBannerUrl', s.mobileBannerUrl);
  }

  for (const cat of categories) {
    if (cat.imageUrl) registerUrl('categories', cat.id, 'imageUrl', cat.imageUrl);
  }

  for (const b of brands) {
    if (b.imageUrl) registerUrl('brands', b.id, 'imageUrl', b.imageUrl);
  }

  for (const p of products) {
    for (const img of p.images || []) {
      registerUrl('products', p.id, 'images', img);
    }
  }

  for (const vo of variantOptions) {
    if (vo.imageUrl) {
      registerUrl('product_variant_options', vo.id, 'imageUrl', vo.imageUrl);
    }
    for (const img of vo.images || []) {
      registerUrl('product_variant_options', vo.id, 'images', img);
    }
  }

  for (const sku of productSkus) {
    if (sku.imageUrl) {
      registerUrl('product_skus', sku.id, 'imageUrl', sku.imageUrl);
    }
    for (const img of sku.images || []) {
      registerUrl('product_skus', sku.id, 'images', img);
    }
  }

  for (const tx of transactions) {
    if (tx.receiptUrl) registerUrl('balance_transactions', tx.id, 'receiptUrl', tx.receiptUrl);
  }

  for (const cm of chatbotMessages) {
    if (cm.mediaUrl) registerUrl('chatbot_messages', cm.id, 'mediaUrl', cm.mediaUrl, true);
  }

  for (const pc of paymentConfigs) {
    for (const qr of pc.qrImages || []) {
      if (qr) registerUrl('store_payment_configs', pc.id, 'qrImages', qr);
    }
  }

  for (const mm of manualPaymentMethods) {
    for (const qr of mm.qrImages || []) {
      if (qr) registerUrl('store_manual_payment_methods', mm.id, 'qrImages', qr);
    }
  }

  for (const fm of flowMediaItems) {
    if (fm.url) registerUrl('agent_flow_media_items', fm.id, 'url', fm.url, true);
  }

  for (const ac of agentConfigs as Array<{ id: string; draftJson?: any; publishedJson?: any }>) {
    const urls = [
      ...extractAgentConfigMediaUrls(ac?.draftJson),
      ...extractAgentConfigMediaUrls(ac?.publishedJson),
    ];
    for (const rawUrl of urls) {
      const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
      if (!trimmed) continue;
      report.summary.totalDbMediaUrlsScanned += 1;
      const ownedKey = extractOwnedStorageKey(trimmed, deps.r2Config);
      if (ownedKey) {
        referencedKeys.add(ownedKey);
      } else if (trimmed.toLowerCase().startsWith('http://') || trimmed.toLowerCase().startsWith('https://')) {
        externalUrls.add(trimmed);
      }
    }
  }

  for (const bp of blogPostMediaRows as Array<{ id: string; coverImageUrl?: string | null }>) {
    if (bp?.coverImageUrl) {
      registerUrl('blog_posts', bp.id, 'coverImageUrl', bp.coverImageUrl);
    }
  }

  for (const tut of tutorialMediaRows as Array<{
    id: string;
    videoUrl?: string | null;
  }>) {
    if (tut?.videoUrl) {
      registerUrl('tutorials', tut.id, 'videoUrl', tut.videoUrl);
    }
  }

  report.summary.uniqueStorageKeysReferenced = referencedKeys.size;

  // 2. Scan R2 buckets (if configured)
  const existingR2Keys = new Set<string>();
  const brokenStorageKeys = new Map<string, string>();
  const r2ObjectsToDeleteByBucket = new Map<string, string[]>();
  const hasRealMediaSecret = Boolean(String(process.env.PRIVATE_MEDIA_SECRET || '').trim());
  let privateKeyMismatchCount = 0;

  if (deps.s3 && deps.r2Config.isConfigured) {
    const buckets = Array.from(
      new Set([deps.r2Config.bucketName, deps.r2Config.privateBucketName].filter(Boolean))
    );
    const nowMs = Date.now();

    for (const bucket of buckets) {
      report.bucketsScanned.push(bucket);
      let continuationToken: string | undefined;
      const bucketDeleteKeys: string[] = [];

      do {
        const listRes = await deps.s3.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            ContinuationToken: continuationToken,
          })
        );

        for (const obj of listRes.Contents || []) {
          const key = obj.Key;
          if (!key || key.endsWith('/')) continue;

          report.summary.r2ObjectsScanned += 1;
          existingR2Keys.add(key);

          const size = Number(obj.Size ?? 0);
          const lastModifiedMs = obj.LastModified ? obj.LastModified.getTime() : 0;
          const pendingEntry = deps.pendingPrivateUploadOwners?.get(key);
          const isPendingFresh = Boolean(pendingEntry && pendingEntry.expiresAt > nowMs);
          const isWithinGrace = isPendingFresh || (lastModifiedMs > 0 && lastModifiedMs >= graceCutoffMs);
          const isReferenced = referencedKeys.has(key);

          let brokenReason: string | null = null;
          if (size <= 0) {
            brokenReason = 'zero_bytes';
          } else if (key.startsWith('private/')) {
            if (size < 32) {
              brokenReason = 'truncated_private_object';
            } else {
              const headBuf = await readRangePrefix(deps.s3, bucket, key, 128);
              if (headBuf) {
                const envInfo = inspectPrivateEnvelope(headBuf);
                if (envInfo.format === 'plaintext') {
                  if (isErrorPayloadHeader(headBuf)) {
                    brokenReason = 'corrupt_html_xml_payload';
                  }
                } else if (size < 45) {
                  brokenReason = 'truncated_private_envelope';
                } else if (hasRealMediaSecret && size <= 512 * 1024 && isReferenced) {
                  // Only verify whether active key can decrypt for informational warning.
                  // Never delete objects that fail decryption: they may belong to legacy LDNP1 secrets
                  // or an unconfigured PRIVATE_MEDIA_SECRET_PREVIOUS key rotation.
                  const full = await readFullSmallObject(deps.s3, bucket, key, 512 * 1024);
                  if (full && full.length > 0) {
                    try {
                      decryptPrivatePayload(full);
                    } catch {
                      privateKeyMismatchCount += 1;
                    }
                  }
                }
              }
            }
          } else if (size < 65536) {
            const headBuf = await readRangePrefix(deps.s3, bucket, key, 256);
            if (headBuf && isErrorPayloadHeader(headBuf)) {
              brokenReason = 'corrupt_html_xml_payload';
            }
          }

          if (brokenReason) {
            report.summary.r2BrokenObjectsFound += 1;
            brokenStorageKeys.set(key, brokenReason);
            if (report.samples.r2BrokenKeys.length < 50) {
              report.samples.r2BrokenKeys.push({
                bucket,
                key: redactStorageKeyForLog(key),
                reason: brokenReason,
                size,
              });
            }
            bucketDeleteKeys.push(key);
          } else if (!isReferenced) {
            if (isWithinGrace) {
              report.summary.r2SkippedRecentGrace += 1;
            } else {
              report.summary.r2OrphanObjectsFound += 1;
              if (report.samples.r2OrphanKeys.length < 50) {
                report.samples.r2OrphanKeys.push({
                  bucket,
                  key: redactStorageKeyForLog(key),
                  size,
                  lastModified: obj.LastModified ? obj.LastModified.toISOString() : null,
                });
              }
              bucketDeleteKeys.push(key);
            }
          }
        }

        continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
      } while (continuationToken);

      if (bucketDeleteKeys.length > 0) {
        r2ObjectsToDeleteByBucket.set(bucket, bucketDeleteKeys);
      }
    }
  }

  if (privateKeyMismatchCount > 0) {
    warnings.push(
      `Se detectaron ${privateKeyMismatchCount} archivo(s) privado(s) en private/ cifrados con una clave anterior o formato legado (LDNP1) que no coincide con la clave activa actual. Por seguridad NO se marcaron como rotos ni se eliminarán; puedes re-cifrarlos con scripts/reencrypt_private_media.ts.`
    );
  }

  // 3. Scan local fallback upload directories
  const existingLocalKeys = new Set<string>();
  const localFilesToDelete: Array<{ baseDir: string; fullPath: string; relKey: string }> = [];

  for (const baseDir of [deps.localUploadsDir, deps.privateUploadsDir]) {
    if (!baseDir || !fs.existsSync(baseDir)) continue;
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile()) {
          const relKey = path.relative(baseDir, fullPath).split(path.sep).join('/');
          report.summary.localFilesScanned += 1;
          existingLocalKeys.add(relKey);

          try {
            const stat = fs.statSync(fullPath);
            const size = stat.size;
            const pendingEntry = deps.pendingPrivateUploadOwners?.get(relKey);
            const isPendingFresh = Boolean(pendingEntry && pendingEntry.expiresAt > Date.now());
            const isWithinGrace = isPendingFresh || stat.mtimeMs >= graceCutoffMs;
            const isReferenced = referencedKeys.has(relKey);

            let brokenReason: string | null = null;
            if (size <= 0) {
              brokenReason = 'zero_bytes';
            } else if (size < 4096) {
              const fd = fs.openSync(fullPath, 'r');
              try {
                const probe = Buffer.alloc(Math.min(size, 256));
                fs.readSync(fd, probe, 0, probe.length, 0);
                if (isErrorPayloadHeader(probe)) {
                  brokenReason = 'corrupt_html_xml_payload';
                }
              } finally {
                fs.closeSync(fd);
              }
            }

            if (brokenReason) {
              report.summary.localBrokenFilesFound += 1;
              brokenStorageKeys.set(relKey, brokenReason);
              if (report.samples.localBrokenPaths.length < 50) {
                report.samples.localBrokenPaths.push({
                  path: redactStorageKeyForLog(relKey),
                  reason: brokenReason,
                });
              }
              localFilesToDelete.push({ baseDir, fullPath, relKey });
            } else if (!isReferenced && !isWithinGrace) {
              report.summary.localOrphanFilesFound += 1;
              if (report.samples.localOrphanPaths.length < 50) {
                report.samples.localOrphanPaths.push({
                  path: redactStorageKeyForLog(relKey),
                  size,
                });
              }
              localFilesToDelete.push({ baseDir, fullPath, relKey });
            }
          } catch {
            // ignore transient stat read error
          }
        }
      }
    };
    walk(baseDir);
  }

  // 4. Optional external HTTP(S) URL reachability check (bounded concurrency = 8)
  const brokenExternalUrls = new Set<string>();
  if (checkExternalUrls && externalUrls.size > 0) {
    const queue = Array.from(externalUrls);
    const workers = Array.from({ length: Math.min(8, queue.length) }, async () => {
      while (queue.length > 0) {
        const nextUrl = queue.shift();
        if (!nextUrl) break;
        const broken = await checkExternalUrlBroken(nextUrl);
        if (broken) brokenExternalUrls.add(nextUrl);
      }
    });
    await Promise.all(workers);
  }

  // 5. Evaluate which DB references are broken
  const brokenDbUrlSetByRecord = new Map<string, Set<string>>();
  const recordBrokenRef = (
    ref: (typeof dbRefRecords)[number],
    reason: string
  ) => {
    report.summary.dbBrokenRefsFound += 1;
    if (report.samples.dbBrokenRefs.length < 50) {
      report.samples.dbBrokenRefs.push({
        table: ref.table,
        recordId: ref.recordId,
        field: ref.field,
        reason,
        sample: redactStorageKeyForLog(ref.rawUrl),
      });
    }
    const mapKey = `${ref.table}:${ref.recordId}:${ref.field}`;
    let set = brokenDbUrlSetByRecord.get(mapKey);
    if (!set) {
      set = new Set<string>();
      brokenDbUrlSetByRecord.set(mapKey, set);
    }
    set.add(ref.rawUrl);
  };

  for (const ref of dbRefRecords) {
    if (ref.inlineInvalidReason) {
      recordBrokenRef(ref, ref.inlineInvalidReason);
      continue;
    }

    if (ref.key) {
      const brokenObjReason = brokenStorageKeys.get(ref.key);
      if (brokenObjReason) {
        recordBrokenRef(ref, brokenObjReason);
        continue;
      }

      const isExplicitLocalUpload = ref.rawUrl.startsWith('/uploads/') || ref.rawUrl.includes('/uploads/');
      if (report.r2Configured) {
        const existsAnywhere = existingR2Keys.has(ref.key) || existingLocalKeys.has(ref.key);
        if (!existsAnywhere) {
          recordBrokenRef(ref, 'missing_in_storage');
        }
      } else if (isExplicitLocalUpload) {
        if (!existingLocalKeys.has(ref.key)) {
          recordBrokenRef(ref, 'missing_local_upload');
        }
      }
      continue;
    }

    if (ref.isExternalHttp && brokenExternalUrls.has(ref.rawUrl)) {
      recordBrokenRef(ref, 'external_404_410');
    }
  }

  // Check duplicate images in products
  const productsToUpdate: Array<{ id: string; nextImages: string[]; removedCount: number; duplicatesRemoved: number }> = [];
  for (const p of products) {
    const orig = Array.isArray(p.images) ? p.images : [];
    if (orig.length === 0) continue;
    const badSet = brokenDbUrlSetByRecord.get(`products:${p.id}:images`);
    const seen = new Set<string>();
    const nextImages: string[] = [];
    let duplicatesRemoved = 0;
    let brokenRemoved = 0;

    for (const raw of orig) {
      const clean = typeof raw === 'string' ? raw.trim() : '';
      if (!clean || (badSet && (badSet.has(raw) || badSet.has(clean)))) {
        brokenRemoved += 1;
        continue;
      }
      if (seen.has(clean)) {
        duplicatesRemoved += 1;
        continue;
      }
      seen.add(clean);
      nextImages.push(clean);
    }

    if (duplicatesRemoved > 0) {
      report.summary.dbDuplicateImagesFound += duplicatesRemoved;
      if (report.samples.dbDuplicateImageProducts.length < 50) {
        report.samples.dbDuplicateImageProducts.push({
          productId: p.id,
          removedDuplicates: duplicatesRemoved,
        });
      }
    }

    if (brokenRemoved > 0 || duplicatesRemoved > 0) {
      productsToUpdate.push({
        id: p.id,
        nextImages,
        removedCount: brokenRemoved + duplicatesRemoved,
        duplicatesRemoved,
      });
    }
  }

  // 6. Execute deletions & DB cleanup if not dryRun
  if (!dryRun) {
    // 6a. Delete R2 objects in batches of 1000
    if (deps.s3 && deps.r2Config.isConfigured) {
      for (const [bucket, keys] of r2ObjectsToDeleteByBucket.entries()) {
        for (let i = 0; i < keys.length; i += 1000) {
          const batch = keys.slice(i, i + 1000);
          try {
            if (batch.length === 1) {
              await deps.s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: batch[0] }));
              report.summary.r2ObjectsDeleted += 1;
            } else {
              const delRes = await deps.s3.send(
                new DeleteObjectsCommand({
                  Bucket: bucket,
                  Delete: {
                    Objects: batch.map((Key) => ({ Key })),
                    Quiet: true,
                  },
                })
              );
              const failed = delRes.Errors?.length || 0;
              report.summary.r2ObjectsDeleted += batch.length - failed;
              if (failed > 0 && Array.isArray(delRes.Errors)) {
                const sampleErr = delRes.Errors[0];
                warnings.push(
                  `R2 rechazó eliminar ${failed} objeto(s) en ${bucket}: ${sampleErr?.Code || 'Error'} ${sampleErr?.Message || ''}`.trim()
                );
              }
            }
            for (const k of batch) {
              deps.pendingPrivateUploadOwners?.delete(k);
            }
          } catch (err: any) {
            warnings.push(`Error eliminando lote en bucket ${bucket}: ${err?.message || err}`);
          }
        }
      }
    }

    // 6b. Delete local fallback files
    for (const item of localFilesToDelete) {
      try {
        if (fs.existsSync(item.fullPath)) {
          fs.unlinkSync(item.fullPath);
          report.summary.localFilesDeleted += 1;
          deps.pendingPrivateUploadOwners?.delete(item.relKey);
        }
      } catch {
        // ignore single file unlink error
      }
    }

    // 6c. Clean DB broken references
    let touchedStores = false;
    for (const s of stores) {
      const data: Record<string, null> = {};
      let removed = 0;
      if (s.logoUrl && brokenDbUrlSetByRecord.has(`stores:${s.id}:logoUrl`)) {
        data.logoUrl = null;
        removed += 1;
      }
      if (s.bannerUrl && brokenDbUrlSetByRecord.has(`stores:${s.id}:bannerUrl`)) {
        data.bannerUrl = null;
        removed += 1;
      }
      if (s.mobileBannerUrl && brokenDbUrlSetByRecord.has(`stores:${s.id}:mobileBannerUrl`)) {
        data.mobileBannerUrl = null;
        removed += 1;
      }
      if (removed > 0) {
        await deps.prisma.store.update({ where: { id: s.id }, data });
        report.summary.dbRecordsCleaned += 1;
        report.summary.dbMediaEntriesRemoved += removed;
        touchedStores = true;
      }
    }

    for (const cat of categories) {
      if (cat.imageUrl && brokenDbUrlSetByRecord.has(`categories:${cat.id}:imageUrl`)) {
        await deps.prisma.category.update({
          where: { id: cat.id },
          data: { imageUrl: null },
        });
        report.summary.dbRecordsCleaned += 1;
        report.summary.dbMediaEntriesRemoved += 1;
        touchedStores = true;
      }
    }

    for (const b of brands) {
      if (b.imageUrl && brokenDbUrlSetByRecord.has(`brands:${b.id}:imageUrl`)) {
        await deps.prisma.brand.update({
          where: { id: b.id },
          data: { imageUrl: null },
        });
        report.summary.dbRecordsCleaned += 1;
        report.summary.dbMediaEntriesRemoved += 1;
        touchedStores = true;
      }
    }

    for (const pu of productsToUpdate) {
      await deps.prisma.product.update({
        where: { id: pu.id },
        data: { images: pu.nextImages },
      });
      report.summary.dbRecordsCleaned += 1;
      report.summary.dbMediaEntriesRemoved += pu.removedCount;
      touchedStores = true;
    }

    for (const vo of variantOptions) {
      const badPrimary = vo.imageUrl && brokenDbUrlSetByRecord.has(`product_variant_options:${vo.id}:imageUrl`);
      const badImages = brokenDbUrlSetByRecord.get(`product_variant_options:${vo.id}:images`);
      if (badPrimary || (badImages && badImages.size > 0)) {
        const nextImages = (vo.images || []).filter((u) => {
          const clean = typeof u === 'string' ? u.trim() : '';
          return Boolean(clean) && !(badImages && (badImages.has(u) || badImages.has(clean)));
        });
        const removedFromArray = (vo.images || []).length - nextImages.length;
        const removedCount = (badPrimary ? 1 : 0) + removedFromArray;
        if (removedCount > 0) {
          await deps.prisma.productVariantOption.update({
            where: { id: vo.id },
            data: {
              ...(badPrimary ? { imageUrl: nextImages[0] ?? null } : {}),
              ...(removedFromArray > 0 ? { images: nextImages } : {}),
            },
          });
          report.summary.dbRecordsCleaned += 1;
          report.summary.dbMediaEntriesRemoved += removedCount;
          touchedStores = true;
        }
      }
    }

    for (const sku of productSkus) {
      const badPrimary = sku.imageUrl && brokenDbUrlSetByRecord.has(`product_skus:${sku.id}:imageUrl`);
      const badImages = brokenDbUrlSetByRecord.get(`product_skus:${sku.id}:images`);
      if (badPrimary || (badImages && badImages.size > 0)) {
        const nextImages = (sku.images || []).filter((u) => {
          const clean = typeof u === 'string' ? u.trim() : '';
          return Boolean(clean) && !(badImages && (badImages.has(u) || badImages.has(clean)));
        });
        const removedFromArray = (sku.images || []).length - nextImages.length;
        const removedCount = (badPrimary ? 1 : 0) + removedFromArray;
        if (removedCount > 0) {
          await deps.prisma.productSku.update({
            where: { id: sku.id },
            data: {
              ...(badPrimary ? { imageUrl: nextImages[0] ?? null } : {}),
              ...(removedFromArray > 0 ? { images: nextImages } : {}),
            },
          });
          report.summary.dbRecordsCleaned += 1;
          report.summary.dbMediaEntriesRemoved += removedCount;
          touchedStores = true;
        }
      }
    }

    for (const tx of transactions) {
      if (tx.receiptUrl && brokenDbUrlSetByRecord.has(`balance_transactions:${tx.id}:receiptUrl`)) {
        await deps.prisma.balanceTransaction.update({
          where: { id: tx.id },
          data: { receiptUrl: null },
        });
        report.summary.dbRecordsCleaned += 1;
        report.summary.dbMediaEntriesRemoved += 1;
      }
    }

    for (const cm of chatbotMessages) {
      if (cm.mediaUrl && brokenDbUrlSetByRecord.has(`chatbot_messages:${cm.id}:mediaUrl`)) {
        await deps.prisma.chatbotMessage.update({
          where: { id: cm.id },
          data: { mediaUrl: null },
        });
        report.summary.dbRecordsCleaned += 1;
        report.summary.dbMediaEntriesRemoved += 1;
      }
    }

    for (const pc of paymentConfigs) {
      const badSet = brokenDbUrlSetByRecord.get(`store_payment_configs:${pc.id}:qrImages`);
      if (badSet && badSet.size > 0) {
        const nextQrImages = (pc.qrImages || []).filter((u) => {
          const clean = typeof u === 'string' ? u.trim() : '';
          return Boolean(clean) && !badSet.has(u) && !badSet.has(clean);
        });
        const removed = (pc.qrImages || []).length - nextQrImages.length;
        if (removed > 0) {
          await deps.prisma.storePaymentConfig.update({
            where: { id: pc.id },
            data: { qrImages: nextQrImages },
          });
          report.summary.dbRecordsCleaned += 1;
          report.summary.dbMediaEntriesRemoved += removed;
          touchedStores = true;
        }
      }
    }

    for (const mm of manualPaymentMethods) {
      const badSet = brokenDbUrlSetByRecord.get(`store_manual_payment_methods:${mm.id}:qrImages`);
      if (badSet && badSet.size > 0) {
        const nextQrImages = (mm.qrImages || []).filter((u) => {
          const clean = typeof u === 'string' ? u.trim() : '';
          return Boolean(clean) && !badSet.has(u) && !badSet.has(clean);
        });
        const removed = (mm.qrImages || []).length - nextQrImages.length;
        if (removed > 0) {
          await deps.prisma.storeManualPaymentMethod.update({
            where: { id: mm.id },
            data: { qrImages: nextQrImages },
          });
          report.summary.dbRecordsCleaned += 1;
          report.summary.dbMediaEntriesRemoved += removed;
          touchedStores = true;
        }
      }
    }

    for (const fm of flowMediaItems) {
      if (fm.url && brokenDbUrlSetByRecord.has(`agent_flow_media_items:${fm.id}:url`)) {
        await deps.prisma.agentFlowMediaItem.update({
          where: { id: fm.id },
          data: { url: null },
        });
        report.summary.dbRecordsCleaned += 1;
        report.summary.dbMediaEntriesRemoved += 1;
        touchedStores = true;
      }
    }

    if (touchedStores && deps.onStoresModified) {
      deps.onStoresModified();
    }
  }

  return report;
}

export interface DbOrphansAuditReport {
  mode: 'DRY_RUN' | 'EXECUTED';
  databaseConnected: boolean;
  protectedConfigurationTables: string[];
  options: {
    cleanSoftDeletedStores: boolean;
    cleanOrphanUsers: boolean;
    cleanAuthOrphanUsers: boolean;
  };
  warnings: string[];
  counts: {
    softDeletedStores: number;
    orphanStoresWithoutUser: number;
    orphanChatbotMessages: number;
    orphanChatbotConversations: number;
    orphanChatbotConfigs: number;
    orphanStoreVisits: number;
    orphanOrderItems: number;
    orphanOrders: number;
    orphanProductVariantOptions: number;
    orphanProductSkus: number;
    orphanProductVariants: number;
    orphanProducts: number;
    orphanCategories: number;
    orphanBrands: number;
    orphanTimeRanges: number;
    orphanDaySchedules: number;
    orphanSubscriptions: number;
    orphanBalanceTransactions: number;
    orphanShippingZones: number;
    orphanStorePaymentConfigs: number;
    orphanPromotions: number;
    orphanChatbotExtras: number;
    orphanStoreCustomers: number;
    orphanStoreNews: number;
    orphanFeedbacks: number;
    orphanPublicUsers: number;
    orphanAuthUsers: number;
    brokenFkProductsCategory: number;
    brokenFkOrderItemsProduct: number;
    brokenFkOrdersConversation: number;
    brokenFkOrdersPromotion: number;
    brokenFkTransactionsAdmin: number;
    brokenFkNewsAuthor: number;
    brokenFkFeedbacksUser: number;
    brokenFkAuditLogsAdmin: number;
    totalOrphanRows: number;
    totalBrokenFkFixes: number;
  };
  executed: {
    rowsDeleted: number;
    fkPointersRepaired: number;
    storageMediaDeleted: number;
    evolutionInstancesDeleted: number;
  };
  samples: {
    softDeletedStores: Array<{ id: string; username: string; businessName: string; deletedAt: string }>;
    orphanUsers: Array<{ id: string; email: string }>;
  };
}

export interface DbOrphansAuditDeps {
  prisma: PrismaClient;
  deleteStorageUrl?: (urlOrKey: string) => Promise<boolean>;
  cleanupStoreMemory?: (storeId: string) => void;
  invalidateStoreCache?: (storeIdOrUsername: string) => void;
  invalidateUserCache?: (userId: string) => void;
  invalidateNewsCache?: () => void;
}

export interface DbOrphansAuditOptions {
  dryRun: boolean;
  cleanSoftDeletedStores?: boolean;
  cleanOrphanUsers?: boolean;
  cleanAuthOrphanUsers?: boolean;
}

async function countSql(prisma: PrismaClient, sql: string, ...params: any[]): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<Array<{ cnt: bigint | number }>>(sql, ...params);
  return Number(rows?.[0]?.cnt ?? 0);
}

export async function runDatabaseOrphansAudit(
  deps: DbOrphansAuditDeps,
  options: DbOrphansAuditOptions
): Promise<DbOrphansAuditReport> {
  const dryRun = options.dryRun;
  const cleanSoftDeletedStores = options.cleanSoftDeletedStores !== false;
  const cleanOrphanUsers = options.cleanOrphanUsers !== false;
  const cleanAuthOrphanUsers = options.cleanAuthOrphanUsers !== false;
  const hasDatabase = Boolean(process.env.DATABASE_URL);
  const warnings: string[] = [];

  const report: DbOrphansAuditReport = {
    mode: dryRun ? 'DRY_RUN' : 'EXECUTED',
    databaseConnected: hasDatabase,
    protectedConfigurationTables: [
      'plans',
      'business_categories',
      'saas_settings',
      'admin_audit_logs',
      'news (globales con storeId IS NULL)',
      'users (cuentas admin y superadmin)',
    ],
    options: {
      cleanSoftDeletedStores,
      cleanOrphanUsers,
      cleanAuthOrphanUsers,
    },
    warnings,
    counts: {
      softDeletedStores: 0,
      orphanStoresWithoutUser: 0,
      orphanChatbotMessages: 0,
      orphanChatbotConversations: 0,
      orphanChatbotConfigs: 0,
      orphanStoreVisits: 0,
      orphanOrderItems: 0,
      orphanOrders: 0,
      orphanProductVariantOptions: 0,
      orphanProductSkus: 0,
      orphanProductVariants: 0,
      orphanProducts: 0,
      orphanCategories: 0,
      orphanBrands: 0,
      orphanTimeRanges: 0,
      orphanDaySchedules: 0,
      orphanSubscriptions: 0,
      orphanBalanceTransactions: 0,
      orphanShippingZones: 0,
      orphanStorePaymentConfigs: 0,
      orphanPromotions: 0,
      orphanChatbotExtras: 0,
      orphanStoreCustomers: 0,
      orphanStoreNews: 0,
      orphanFeedbacks: 0,
      orphanPublicUsers: 0,
      orphanAuthUsers: 0,
      brokenFkProductsCategory: 0,
      brokenFkOrderItemsProduct: 0,
      brokenFkOrdersConversation: 0,
      brokenFkOrdersPromotion: 0,
      brokenFkTransactionsAdmin: 0,
      brokenFkNewsAuthor: 0,
      brokenFkFeedbacksUser: 0,
      brokenFkAuditLogsAdmin: 0,
      totalOrphanRows: 0,
      totalBrokenFkFixes: 0,
    },
    executed: {
      rowsDeleted: 0,
      fkPointersRepaired: 0,
      storageMediaDeleted: 0,
      evolutionInstancesDeleted: 0,
    },
    samples: {
      softDeletedStores: [],
      orphanUsers: [],
    },
  };

  if (!hasDatabase) {
    warnings.push('DATABASE_URL no está configurada: no es posible auditar la base de datos.');
    return report;
  }

  // 1. Identify stores slated for purge (soft-deleted if requested, plus stores with missing owner user)
  const softDeletedRows = await deps.prisma.$queryRawUnsafe<
    Array<{ id: string; username: string; businessName: string; deletedAt: Date | null }>
  >(
    `SELECT id, username, "businessName", "deletedAt" FROM public.stores WHERE "deletedAt" IS NOT NULL ORDER BY "deletedAt" DESC`
  );
  const orphanUserStoreRows = await deps.prisma.$queryRawUnsafe<Array<{ id: string; username: string }>>(
    `SELECT s.id, s.username FROM public.stores s WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = s."userId")`
  );

  report.counts.softDeletedStores = cleanSoftDeletedStores ? softDeletedRows.length : 0;
  report.counts.orphanStoresWithoutUser = orphanUserStoreRows.length;
  report.samples.softDeletedStores = softDeletedRows.slice(0, 30).map((r) => ({
    id: r.id,
    username: r.username,
    businessName: r.businessName,
    deletedAt: r.deletedAt ? new Date(r.deletedAt).toISOString() : '',
  }));

  const purgeStoreIdSet = new Set<string>();
  if (cleanSoftDeletedStores) {
    for (const r of softDeletedRows) purgeStoreIdSet.add(r.id);
  }
  for (const r of orphanUserStoreRows) purgeStoreIdSet.add(r.id);
  const purgeStoreIds = Array.from(purgeStoreIdSet);

  // Helper SQL clause: stores that will remain valid after purge
  const remainingStoreCheck = (alias: string) =>
    purgeStoreIds.length > 0
      ? `(NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = ${alias}."storeId") OR ${alias}."storeId" = ANY($1::text[]))`
      : `NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = ${alias}."storeId")`;

  const remainingStoreIdCheck = (colExpr: string) =>
    purgeStoreIds.length > 0
      ? `(NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = ${colExpr}) OR ${colExpr} = ANY($1::text[]))`
      : `NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = ${colExpr})`;

  const paramArr = purgeStoreIds.length > 0 ? [purgeStoreIds] : [];

  // 2. Count orphans across all non-configuration tables
  const [
    cChatMsgs,
    cChatConvs,
    cChatCfgs,
    cVisits,
    cOrderItems,
    cOrders,
    cOpt,
    cSkus,
    cVars,
    cProds,
    cCats,
    cBrands,
    cRanges,
    cScheds,
    cSubs,
    cTxs,
    cShipZones,
    cPayConfigs,
    cPromotions,
    cChatExtras,
    cCustomers,
    cStoreNews,
    cFeedbacks,
    fkProdCat,
    fkOiProd,
    fkOrdConv,
    fkOrdPromo,
    fkTxAdm,
    fkNewsAuth,
    fkFbUser,
    fkAuditAdm,
  ] = await Promise.all([
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.chatbot_messages cm
       LEFT JOIN public.chatbot_conversations cc ON cc.id = cm."conversationId"
       WHERE cc.id IS NULL OR ${remainingStoreIdCheck('cc."storeId"')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.chatbot_conversations cc WHERE ${remainingStoreCheck('cc')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.chatbot_configs ccfg WHERE ${remainingStoreCheck('ccfg')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.store_visits sv WHERE ${remainingStoreCheck('sv')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.order_items oi
       LEFT JOIN public.orders o ON o.id = oi."orderId"
       WHERE o.id IS NULL OR ${remainingStoreIdCheck('o."storeId"')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.orders o WHERE ${remainingStoreCheck('o')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.product_variant_options pvo
       LEFT JOIN public.product_variants pv ON pv.id = pvo."variantId"
       LEFT JOIN public.products p ON p.id = pv."productId"
       WHERE pv.id IS NULL OR p.id IS NULL OR ${remainingStoreIdCheck('p."storeId"')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.product_skus ps
       LEFT JOIN public.products p ON p.id = ps."productId"
       WHERE p.id IS NULL OR ${remainingStoreIdCheck('p."storeId"')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.product_variants pv
       LEFT JOIN public.products p ON p.id = pv."productId"
       WHERE p.id IS NULL OR ${remainingStoreIdCheck('p."storeId"')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.products p WHERE ${remainingStoreCheck('p')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.categories c WHERE ${remainingStoreCheck('c')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.brands b WHERE ${remainingStoreCheck('b')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.time_ranges tr
       LEFT JOIN public.day_schedules ds ON ds.id = tr."scheduleId"
       WHERE ds.id IS NULL OR ${remainingStoreIdCheck('ds."storeId"')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.day_schedules ds WHERE ${remainingStoreCheck('ds')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.subscriptions sub WHERE ${remainingStoreCheck('sub')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.balance_transactions bt WHERE ${remainingStoreCheck('bt')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.shipping_zones sz WHERE ${remainingStoreCheck('sz')}`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT (
         (SELECT COUNT(*) FROM public.store_payment_configs spc WHERE ${remainingStoreCheck('spc')}) +
         (SELECT COUNT(*) FROM public.store_manual_payment_methods smm WHERE ${remainingStoreCheck('smm')})
       )::bigint AS cnt`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT (
         (SELECT COUNT(*) FROM public.promotions pr WHERE ${remainingStoreCheck('pr')}) +
         (SELECT COUNT(*) FROM public.promotion_history ph WHERE ${remainingStoreCheck('ph')})
       )::bigint AS cnt`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT (
         (SELECT COUNT(*) FROM public.chatbot_tags tg WHERE ${remainingStoreCheck('tg')}) +
         (SELECT COUNT(*) FROM public.chatbot_channel_configs ccc WHERE ${remainingStoreCheck('ccc')}) +
         (SELECT COUNT(*) FROM public.chatbot_pause_rules cpr WHERE ${remainingStoreCheck('cpr')})
       )::bigint AS cnt`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT (
         (SELECT COUNT(*) FROM public.store_customers sc WHERE ${remainingStoreCheck('sc')}) +
         (SELECT COUNT(*) FROM public.contact_custom_fields ccf WHERE ${remainingStoreCheck('ccf')}) +
         (SELECT COUNT(*) FROM public.contact_segments cs WHERE ${remainingStoreCheck('cs')}) +
         (SELECT COUNT(*) FROM public.store_customer_events sce WHERE ${remainingStoreCheck('sce')})
       )::bigint AS cnt`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT (
         (SELECT COUNT(*) FROM public.admin_announcement_recipients aar WHERE ${remainingStoreCheck('aar')}) +
         (SELECT COUNT(*) FROM public.admin_announcements aa
          WHERE aa."isGlobal" = false
            AND NOT EXISTS (
              SELECT 1 FROM public.admin_announcement_recipients aar
              WHERE aar."announcementId" = aa.id AND NOT (${remainingStoreCheck('aar')})
            ))
       )::bigint AS cnt`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.feedbacks f
       WHERE (f."storeId" IS NOT NULL AND ${remainingStoreCheck('f')})
          OR (f."storeId" IS NULL AND (f."userId" IS NULL OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = f."userId")))`,
      ...paramArr
    ),
    // Broken FK pointers on RETAINED rows
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.products p
       WHERE p."categoryId" IS NOT NULL
         AND NOT (${remainingStoreCheck('p')})
         AND NOT EXISTS (
           SELECT 1 FROM public.categories c WHERE c.id = p."categoryId" AND c."storeId" = p."storeId"
         )`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.order_items oi
       JOIN public.orders o ON o.id = oi."orderId"
       WHERE oi."productId" IS NOT NULL
         AND NOT (${remainingStoreIdCheck('o."storeId"')})
         AND NOT EXISTS (
           SELECT 1 FROM public.products p
           WHERE p.id = oi."productId" AND NOT (${remainingStoreCheck('p')})
         )`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.orders o
       WHERE o."chatbotConversationId" IS NOT NULL
         AND NOT (${remainingStoreCheck('o')})
         AND NOT EXISTS (
           SELECT 1 FROM public.chatbot_conversations cc WHERE cc.id = o."chatbotConversationId"
         )`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.orders o
       WHERE o."promotionId" IS NOT NULL
         AND NOT (${remainingStoreCheck('o')})
         AND NOT EXISTS (
           SELECT 1 FROM public.promotions pr WHERE pr.id = o."promotionId" AND pr."storeId" = o."storeId"
         )`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.balance_transactions bt
       WHERE bt."adminUserId" IS NOT NULL
         AND NOT (${remainingStoreCheck('bt')})
         AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = bt."adminUserId")`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT (
         (SELECT COUNT(*) FROM public.news n
          WHERE n."authorId" IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = n."authorId")) +
         (SELECT COUNT(*) FROM public.admin_announcements aa
          WHERE aa."authorId" IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = aa."authorId")) +
         (SELECT COUNT(*) FROM public.blog_posts bp
          WHERE bp."authorId" IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = bp."authorId")) +
         (SELECT COUNT(*) FROM public.tutorials t
          WHERE t."authorId" IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = t."authorId"))
       )::bigint AS cnt`
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.feedbacks f
       WHERE f."userId" IS NOT NULL
         AND NOT (f."storeId" IS NOT NULL AND ${remainingStoreCheck('f')})
         AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = f."userId")`,
      ...paramArr
    ),
    countSql(
      deps.prisma,
      `SELECT COUNT(*)::bigint AS cnt FROM public.admin_audit_logs a
       WHERE a."adminUserId" IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = a."adminUserId")`
    ),
  ]);

  report.counts.orphanChatbotMessages = cChatMsgs;
  report.counts.orphanChatbotConversations = cChatConvs;
  report.counts.orphanChatbotConfigs = cChatCfgs;
  report.counts.orphanStoreVisits = cVisits;
  report.counts.orphanOrderItems = cOrderItems;
  report.counts.orphanOrders = cOrders;
  report.counts.orphanProductVariantOptions = cOpt;
  report.counts.orphanProductSkus = cSkus;
  report.counts.orphanProductVariants = cVars;
  report.counts.orphanProducts = cProds;
  report.counts.orphanCategories = cCats;
  report.counts.orphanBrands = cBrands;
  report.counts.orphanTimeRanges = cRanges;
  report.counts.orphanDaySchedules = cScheds;
  report.counts.orphanSubscriptions = cSubs;
  report.counts.orphanBalanceTransactions = cTxs;
  report.counts.orphanShippingZones = cShipZones;
  report.counts.orphanStorePaymentConfigs = cPayConfigs;
  report.counts.orphanPromotions = cPromotions;
  report.counts.orphanChatbotExtras = cChatExtras;
  report.counts.orphanStoreCustomers = cCustomers;
  report.counts.orphanStoreNews = cStoreNews;
  report.counts.orphanFeedbacks = cFeedbacks;

  report.counts.brokenFkProductsCategory = fkProdCat;
  report.counts.brokenFkOrderItemsProduct = fkOiProd;
  report.counts.brokenFkOrdersConversation = fkOrdConv;
  report.counts.brokenFkOrdersPromotion = fkOrdPromo;
  report.counts.brokenFkTransactionsAdmin = fkTxAdm;
  report.counts.brokenFkNewsAuthor = fkNewsAuth;
  report.counts.brokenFkFeedbacksUser = fkFbUser;
  report.counts.brokenFkAuditLogsAdmin = fkAuditAdm;

  // Orphan public.users (only role = 'user' without any remaining store)
  let orphanUsersRows: Array<{ id: string; email: string }> = [];
  if (cleanOrphanUsers) {
    orphanUsersRows = await deps.prisma.$queryRawUnsafe<Array<{ id: string; email: string }>>(
      purgeStoreIds.length > 0
        ? `SELECT u.id, u.email FROM public.users u
           WHERE u.role = 'user'
             AND NOT EXISTS (
               SELECT 1 FROM public.stores s WHERE s."userId" = u.id AND NOT (s.id = ANY($1::text[]))
             )`
        : `SELECT u.id, u.email FROM public.users u
           WHERE u.role = 'user'
             AND NOT EXISTS (SELECT 1 FROM public.stores s WHERE s."userId" = u.id)`,
      ...paramArr
    );
    report.counts.orphanPublicUsers = orphanUsersRows.length;
    report.samples.orphanUsers = orphanUsersRows.slice(0, 30);
  }
  const orphanUserIds = orphanUsersRows.map((u) => u.id);

  // Orphan auth.users (if auth.users schema exists)
  let authOrphanCount = 0;
  if (cleanAuthOrphanUsers) {
    try {
      const excludedIds = orphanUserIds;
      authOrphanCount = await countSql(
        deps.prisma,
        excludedIds.length > 0
          ? `SELECT COUNT(*)::bigint AS cnt FROM auth.users au
             WHERE (au.email_confirmed_at IS NOT NULL OR au.created_at < NOW() - INTERVAL '7 days')
               AND NOT EXISTS (
                 SELECT 1 FROM public.users u WHERE (u.id = au.id::text OR LOWER(u.email) = LOWER(au.email)) AND NOT (u.id = ANY($1::text[]))
               )
               AND NOT EXISTS (
                 SELECT 1 FROM public.stores s WHERE LOWER(s.email) = LOWER(au.email) ${purgeStoreIds.length > 0 ? 'AND NOT (s.id = ANY($2::text[]))' : ''}
               )`
          : `SELECT COUNT(*)::bigint AS cnt FROM auth.users au
             WHERE (au.email_confirmed_at IS NOT NULL OR au.created_at < NOW() - INTERVAL '7 days')
               AND NOT EXISTS (
                 SELECT 1 FROM public.users u WHERE u.id = au.id::text OR LOWER(u.email) = LOWER(au.email)
               )
               AND NOT EXISTS (
                 SELECT 1 FROM public.stores s WHERE LOWER(s.email) = LOWER(au.email) ${purgeStoreIds.length > 0 ? 'AND NOT (s.id = ANY($1::text[]))' : ''}
               )`,
        ...(excludedIds.length > 0
          ? purgeStoreIds.length > 0
            ? [excludedIds, purgeStoreIds]
            : [excludedIds]
          : purgeStoreIds.length > 0
            ? [purgeStoreIds]
            : [])
      );
    } catch {
      authOrphanCount = 0;
    }
  }
  report.counts.orphanAuthUsers = authOrphanCount;

  report.counts.totalOrphanRows =
    report.counts.softDeletedStores +
    report.counts.orphanStoresWithoutUser +
    report.counts.orphanChatbotMessages +
    report.counts.orphanChatbotConversations +
    report.counts.orphanChatbotConfigs +
    report.counts.orphanStoreVisits +
    report.counts.orphanOrderItems +
    report.counts.orphanOrders +
    report.counts.orphanProductVariantOptions +
    report.counts.orphanProductSkus +
    report.counts.orphanProductVariants +
    report.counts.orphanProducts +
    report.counts.orphanCategories +
    report.counts.orphanBrands +
    report.counts.orphanTimeRanges +
    report.counts.orphanDaySchedules +
    report.counts.orphanSubscriptions +
    report.counts.orphanBalanceTransactions +
    report.counts.orphanShippingZones +
    report.counts.orphanStorePaymentConfigs +
    report.counts.orphanPromotions +
    report.counts.orphanChatbotExtras +
    report.counts.orphanStoreCustomers +
    report.counts.orphanStoreNews +
    report.counts.orphanFeedbacks +
    report.counts.orphanPublicUsers +
    report.counts.orphanAuthUsers;

  report.counts.totalBrokenFkFixes =
    fkProdCat + fkOiProd + fkOrdConv + fkOrdPromo + fkTxAdm + fkNewsAuth + fkFbUser + fkAuditAdm;

  if (dryRun) {
    return report;
  }

  // 3. Collect media URLs and chatbot instance names from orphan records before deleting
  const mediaCandidateSet = new Set<string>();
  const evoInstanceCandidates = new Set<string>();
  const purgedStoreUsernames: string[] = [];

  if (purgeStoreIds.length > 0) {
    const [pStores, pChatCfgs] = await Promise.all([
      deps.prisma.store.findMany({
        where: { id: { in: purgeStoreIds } },
        select: { id: true, username: true, logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
      }),
      deps.prisma.chatbotConfig.findMany({
        where: { storeId: { in: purgeStoreIds } },
        select: { evolutionInstanceName: true },
      }),
    ]);
    for (const s of pStores) {
      if (s.username) purgedStoreUsernames.push(s.username);
      if (s.logoUrl) mediaCandidateSet.add(s.logoUrl.trim());
      if (s.bannerUrl) mediaCandidateSet.add(s.bannerUrl.trim());
      if (s.mobileBannerUrl) mediaCandidateSet.add(s.mobileBannerUrl.trim());
      if (s.username) evoInstanceCandidates.add(normalizeEvolutionInstanceName(s.username));
      evoInstanceCandidates.add(normalizeEvolutionInstanceName(s.id));
    }
    for (const cfg of pChatCfgs) {
      if (cfg.evolutionInstanceName) evoInstanceCandidates.add(cfg.evolutionInstanceName);
    }
  }

  const [
    orphanProdImgs,
    orphanCatImgs,
    orphanBrandImgs,
    orphanOptImgs,
    orphanSkuImgs,
    orphanFlowMediaUrls,
    orphanAgentConfigRows,
    orphanTxUrls,
    orphanChatUrls,
    orphanQrConfigs,
    orphanMethodQrRows,
  ] = await Promise.all([
    deps.prisma.$queryRawUnsafe<Array<{ images: string[] }>>(
      `SELECT p.images FROM public.products p WHERE ${remainingStoreCheck('p')}`,
      ...paramArr
    ),
    deps.prisma.$queryRawUnsafe<Array<{ imageUrl: string }>>(
      `SELECT c."imageUrl" FROM public.categories c WHERE c."imageUrl" IS NOT NULL AND ${remainingStoreCheck('c')}`,
      ...paramArr
    ),
    deps.prisma.$queryRawUnsafe<Array<{ imageUrl: string }>>(
      `SELECT b."imageUrl" FROM public.brands b WHERE b."imageUrl" IS NOT NULL AND ${remainingStoreCheck('b')}`,
      ...paramArr
    ),
    deps.prisma.$queryRawUnsafe<Array<{ imageUrl: string | null; images: string[] }>>(
      `SELECT pvo."imageUrl", pvo.images FROM public.product_variant_options pvo
       LEFT JOIN public.product_variants pv ON pv.id = pvo."variantId"
       LEFT JOIN public.products p ON p.id = pv."productId"
       WHERE (pvo."imageUrl" IS NOT NULL OR COALESCE(array_length(pvo.images, 1), 0) > 0)
         AND (pv.id IS NULL OR p.id IS NULL OR ${remainingStoreIdCheck('p."storeId"')})`,
      ...paramArr
    ),
    deps.prisma.$queryRawUnsafe<Array<{ imageUrl: string | null; images: string[] }>>(
      `SELECT ps."imageUrl", ps.images FROM public.product_skus ps
       LEFT JOIN public.products p ON p.id = ps."productId"
       WHERE (ps."imageUrl" IS NOT NULL OR COALESCE(array_length(ps.images, 1), 0) > 0)
         AND (p.id IS NULL OR ${remainingStoreIdCheck('p."storeId"')})`,
      ...paramArr
    ),
    deps.prisma.$queryRawUnsafe<Array<{ url: string }>>(
      `SELECT afmi.url FROM public.agent_flow_media_items afmi
       LEFT JOIN public.agent_flow_nodes afn ON afn.id = afmi."nodeId"
       WHERE afmi.url IS NOT NULL
         AND (afn.id IS NULL OR ${remainingStoreIdCheck('afn."storeId"')})`,
      ...paramArr
    ),
    deps.prisma.$queryRawUnsafe<Array<{ draftJson: any; publishedJson: any }>>(
      `SELECT cac."draftJson", cac."publishedJson" FROM public.chatbot_agent_configs cac
       WHERE ${remainingStoreCheck('cac')}`,
      ...paramArr
    ).catch(() => [] as Array<{ draftJson: any; publishedJson: any }>),
    deps.prisma.$queryRawUnsafe<Array<{ receiptUrl: string }>>(
      `SELECT bt."receiptUrl" FROM public.balance_transactions bt
       WHERE bt."receiptUrl" IS NOT NULL AND ${remainingStoreCheck('bt')}`,
      ...paramArr
    ),
    deps.prisma.$queryRawUnsafe<Array<{ mediaUrl: string }>>(
      `SELECT cm."mediaUrl" FROM public.chatbot_messages cm
       LEFT JOIN public.chatbot_conversations cc ON cc.id = cm."conversationId"
       WHERE cm."mediaUrl" IS NOT NULL AND (cc.id IS NULL OR ${remainingStoreIdCheck('cc."storeId"')})`,
      ...paramArr
    ),
    deps.prisma.$queryRawUnsafe<Array<{ qrImages: string[] }>>(
      `SELECT spc."qrImages" FROM public.store_payment_configs spc
       WHERE ${remainingStoreCheck('spc')}`,
      ...paramArr
    ),
    deps.prisma.$queryRawUnsafe<Array<{ qrImages: string[] }>>(
      `SELECT smm."qrImages" FROM public.store_manual_payment_methods smm
       WHERE ${remainingStoreCheck('smm')}`,
      ...paramArr
    ),
  ]);

  for (const r of orphanProdImgs) {
    for (const img of r.images || []) {
      if (img && img.trim()) mediaCandidateSet.add(img.trim());
    }
  }
  for (const r of orphanCatImgs) if (r.imageUrl) mediaCandidateSet.add(r.imageUrl.trim());
  for (const r of orphanBrandImgs) if (r.imageUrl) mediaCandidateSet.add(r.imageUrl.trim());
  for (const r of orphanOptImgs) {
    if (r.imageUrl) mediaCandidateSet.add(r.imageUrl.trim());
    for (const img of r.images || []) {
      if (img && img.trim()) mediaCandidateSet.add(img.trim());
    }
  }
  for (const r of orphanSkuImgs) {
    if (r.imageUrl) mediaCandidateSet.add(r.imageUrl.trim());
    for (const img of r.images || []) {
      if (img && img.trim()) mediaCandidateSet.add(img.trim());
    }
  }
  for (const r of orphanFlowMediaUrls) if (r.url) mediaCandidateSet.add(r.url.trim());
  for (const r of orphanAgentConfigRows) {
    for (const u of extractAgentConfigMediaUrls(r.draftJson)) mediaCandidateSet.add(u);
    for (const u of extractAgentConfigMediaUrls(r.publishedJson)) mediaCandidateSet.add(u);
  }
  for (const r of orphanTxUrls) if (r.receiptUrl) mediaCandidateSet.add(r.receiptUrl.trim());
  for (const r of orphanChatUrls) if (r.mediaUrl) mediaCandidateSet.add(r.mediaUrl.trim());
  for (const r of orphanQrConfigs) {
    for (const qr of r.qrImages || []) {
      if (qr && qr.trim()) mediaCandidateSet.add(qr.trim());
    }
  }
  for (const r of orphanMethodQrRows) {
    for (const qr of r.qrImages || []) {
      if (qr && qr.trim()) mediaCandidateSet.add(qr.trim());
    }
  }

  const candidateMediaUrls = Array.from(mediaCandidateSet).filter(
    (u) => Boolean(u) && !u.startsWith('data:') && !u.startsWith('blob:')
  );

  // 4. Execute topological DB cleanup inside transaction
  let rowsDeleted = 0;
  let fkPointersRepaired = 0;

  await deps.prisma.$transaction(
    async (tx) => {
      // Repair broken FKs on retained rows first (so unlinking orphan products doesn't block DELETE)
      fkPointersRepaired += await tx.$executeRawUnsafe(
        `UPDATE public.order_items oi
         SET "productId" = NULL
         FROM public.orders o
         WHERE o.id = oi."orderId"
           AND oi."productId" IS NOT NULL
           AND NOT (${remainingStoreIdCheck('o."storeId"')})
           AND NOT EXISTS (
             SELECT 1 FROM public.products p
             WHERE p.id = oi."productId" AND NOT (${remainingStoreCheck('p')})
           )`,
        ...paramArr
      );

      fkPointersRepaired += await tx.$executeRawUnsafe(
        `UPDATE public.products p
         SET "categoryId" = NULL
         WHERE p."categoryId" IS NOT NULL
           AND NOT (${remainingStoreCheck('p')})
           AND NOT EXISTS (
             SELECT 1 FROM public.categories c WHERE c.id = p."categoryId" AND c."storeId" = p."storeId"
           )`,
        ...paramArr
      );

      fkPointersRepaired += await tx.$executeRawUnsafe(
        `UPDATE public.orders o
         SET "chatbotConversationId" = NULL
         WHERE o."chatbotConversationId" IS NOT NULL
           AND NOT (${remainingStoreCheck('o')})
           AND NOT EXISTS (
             SELECT 1 FROM public.chatbot_conversations cc WHERE cc.id = o."chatbotConversationId"
           )`,
        ...paramArr
      );

      fkPointersRepaired += await tx.$executeRawUnsafe(
        `UPDATE public.orders o
         SET "promotionId" = NULL
         WHERE o."promotionId" IS NOT NULL
           AND NOT (${remainingStoreCheck('o')})
           AND NOT EXISTS (
             SELECT 1 FROM public.promotions pr WHERE pr.id = o."promotionId" AND pr."storeId" = o."storeId"
           )`,
        ...paramArr
      );

      // Delete leaf-to-root orphan tenant records (incl. Fase 4 agent/audit tables)
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.ai_action_logs aal WHERE ${remainingStoreCheck('aal')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_agent_config_versions cacv WHERE ${remainingStoreCheck('cacv')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_agent_configs cac WHERE ${remainingStoreCheck('cac')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.stock_movements sm WHERE ${remainingStoreCheck('sm')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.product_price_history pph WHERE ${remainingStoreCheck('pph')}`,
        ...paramArr
      );

      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_messages cm
         WHERE NOT EXISTS (SELECT 1 FROM public.chatbot_conversations cc WHERE cc.id = cm."conversationId")
            OR EXISTS (
              SELECT 1 FROM public.chatbot_conversations cc
              WHERE cc.id = cm."conversationId" AND ${remainingStoreCheck('cc')}
            )`,
        ...paramArr
      );

      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_conversations cc WHERE ${remainingStoreCheck('cc')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_configs ccfg WHERE ${remainingStoreCheck('ccfg')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_visits sv WHERE ${remainingStoreCheck('sv')}`,
        ...paramArr
      );

      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.order_items oi
         WHERE NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.id = oi."orderId")
            OR EXISTS (
              SELECT 1 FROM public.orders o WHERE o.id = oi."orderId" AND ${remainingStoreCheck('o')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.orders o WHERE ${remainingStoreCheck('o')}`,
        ...paramArr
      );

      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.product_wholesale_tiers pwt
         WHERE NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = pwt."productId")
            OR EXISTS (
              SELECT 1 FROM public.products p WHERE p.id = pwt."productId" AND ${remainingStoreCheck('p')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.product_variant_options pvo
         WHERE NOT EXISTS (SELECT 1 FROM public.product_variants pv WHERE pv.id = pvo."variantId")
            OR EXISTS (
              SELECT 1 FROM public.product_variants pv
              LEFT JOIN public.products p ON p.id = pv."productId"
              WHERE pv.id = pvo."variantId" AND (p.id IS NULL OR ${remainingStoreCheck('p')})
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.product_sku_wholesale_tiers pswt
         WHERE NOT EXISTS (SELECT 1 FROM public.product_skus ps WHERE ps.id = pswt."productSkuId")
            OR EXISTS (
              SELECT 1 FROM public.product_skus ps
              LEFT JOIN public.products p ON p.id = ps."productId"
              WHERE ps.id = pswt."productSkuId" AND (p.id IS NULL OR ${remainingStoreCheck('p')})
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.product_skus ps
         WHERE NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = ps."productId")
            OR EXISTS (
              SELECT 1 FROM public.products p WHERE p.id = ps."productId" AND ${remainingStoreCheck('p')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.product_variants pv
         WHERE NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = pv."productId")
            OR EXISTS (
              SELECT 1 FROM public.products p WHERE p.id = pv."productId" AND ${remainingStoreCheck('p')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.product_categories pc
         WHERE NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = pc."productId")
            OR NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = pc."categoryId")
            OR EXISTS (
              SELECT 1 FROM public.products p WHERE p.id = pc."productId" AND ${remainingStoreCheck('p')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.products p WHERE ${remainingStoreCheck('p')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.categories c WHERE ${remainingStoreCheck('c')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.brands b WHERE ${remainingStoreCheck('b')}`,
        ...paramArr
      );

      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.time_ranges tr
         WHERE NOT EXISTS (SELECT 1 FROM public.day_schedules ds WHERE ds.id = tr."scheduleId")
            OR EXISTS (
              SELECT 1 FROM public.day_schedules ds WHERE ds.id = tr."scheduleId" AND ${remainingStoreCheck('ds')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.day_schedules ds WHERE ${remainingStoreCheck('ds')}`,
        ...paramArr
      );

      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.subscriptions sub WHERE ${remainingStoreCheck('sub')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.balance_transactions bt WHERE ${remainingStoreCheck('bt')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.shipping_pickup_time_slots spts
         WHERE NOT EXISTS (SELECT 1 FROM public.shipping_pickup_day_schedules spds WHERE spds.id = spts."pickupDayId")
            OR EXISTS (
              SELECT 1 FROM public.shipping_pickup_day_schedules spds
              JOIN public.shipping_delivery_types sdt ON sdt.id = spds."deliveryTypeId"
              JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
              WHERE spds.id = spts."pickupDayId" AND ${remainingStoreCheck('sz')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.shipping_pickup_day_schedules spds
         WHERE NOT EXISTS (SELECT 1 FROM public.shipping_delivery_types sdt WHERE sdt.id = spds."deliveryTypeId")
            OR EXISTS (
              SELECT 1 FROM public.shipping_delivery_types sdt
              JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
              WHERE sdt.id = spds."deliveryTypeId" AND ${remainingStoreCheck('sz')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.shipping_schedule_promises sp
         WHERE NOT EXISTS (SELECT 1 FROM public.shipping_delivery_types sdt WHERE sdt.id = sp."deliveryTypeId")
            OR EXISTS (
              SELECT 1 FROM public.shipping_delivery_types sdt
              JOIN public.shipping_zones sz ON sz.id = sdt."zoneId"
              WHERE sdt.id = sp."deliveryTypeId" AND ${remainingStoreCheck('sz')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.shipping_delivery_types sdt
         WHERE NOT EXISTS (SELECT 1 FROM public.shipping_zones sz WHERE sz.id = sdt."zoneId")
            OR EXISTS (
              SELECT 1 FROM public.shipping_zones sz WHERE sz.id = sdt."zoneId" AND ${remainingStoreCheck('sz')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.shipping_zones sz WHERE ${remainingStoreCheck('sz')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_manual_payment_methods smm WHERE ${remainingStoreCheck('smm')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_payment_configs spc WHERE ${remainingStoreCheck('spc')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.promotion_history ph WHERE ${remainingStoreCheck('ph')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.promotions pr WHERE ${remainingStoreCheck('pr')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_conversation_tags cct
         WHERE NOT EXISTS (SELECT 1 FROM public.chatbot_conversations cc WHERE cc.id = cct."conversationId")
            OR NOT EXISTS (SELECT 1 FROM public.chatbot_tags tg WHERE tg.id = cct."tagId")
            OR EXISTS (SELECT 1 FROM public.chatbot_tags tg WHERE tg.id = cct."tagId" AND ${remainingStoreCheck('tg')})`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_tags tg WHERE ${remainingStoreCheck('tg')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_channel_configs ccc WHERE ${remainingStoreCheck('ccc')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_pause_rules cpr WHERE ${remainingStoreCheck('cpr')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_customer_tags sct
         WHERE NOT EXISTS (SELECT 1 FROM public.store_customers sc WHERE sc.id = sct."customerId")
            OR NOT EXISTS (SELECT 1 FROM public.chatbot_tags tg WHERE tg.id = sct."tagId")
            OR EXISTS (SELECT 1 FROM public.store_customers sc WHERE sc.id = sct."customerId" AND ${remainingStoreCheck('sc')})`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_customer_events sce
         WHERE NOT EXISTS (SELECT 1 FROM public.store_customers sc WHERE sc.id = sce."customerId")
            OR ${remainingStoreCheck('sce')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_customer_field_values scfv
         WHERE NOT EXISTS (SELECT 1 FROM public.store_customers sc WHERE sc.id = scfv."customerId")
            OR NOT EXISTS (SELECT 1 FROM public.contact_custom_fields ccf WHERE ccf.id = scfv."fieldId")
            OR EXISTS (SELECT 1 FROM public.contact_custom_fields ccf WHERE ccf.id = scfv."fieldId" AND ${remainingStoreCheck('ccf')})`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.contact_custom_fields ccf WHERE ${remainingStoreCheck('ccf')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.contact_segment_conditions csc
         WHERE NOT EXISTS (SELECT 1 FROM public.contact_segment_groups csg WHERE csg.id = csc."groupId")
            OR EXISTS (
              SELECT 1 FROM public.contact_segment_groups csg
              JOIN public.contact_segments cs ON cs.id = csg."segmentId"
              WHERE csg.id = csc."groupId" AND ${remainingStoreCheck('cs')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.contact_segment_groups csg
         WHERE NOT EXISTS (SELECT 1 FROM public.contact_segments cs WHERE cs.id = csg."segmentId")
            OR EXISTS (
              SELECT 1 FROM public.contact_segments cs WHERE cs.id = csg."segmentId" AND ${remainingStoreCheck('cs')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.contact_segments cs WHERE ${remainingStoreCheck('cs')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_customers sc WHERE ${remainingStoreCheck('sc')}`,
        ...paramArr
      );

      // Delete announcement recipient links for purged stores, then purge orphaned non-global announcements
      rowsDeleted += await tx
        .$executeRawUnsafe(
          `DELETE FROM public.admin_announcement_recipients aar WHERE ${remainingStoreCheck('aar')}`,
          ...paramArr
        )
        .catch(() => 0);
      rowsDeleted += await tx
        .$executeRawUnsafe(
          `DELETE FROM public.admin_announcements aa
           WHERE aa."isGlobal" = false
             AND NOT EXISTS (
               SELECT 1 FROM public.admin_announcement_recipients aar WHERE aar."announcementId" = aa."id"
             )`
        )
        .catch(() => 0);

      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.feedbacks f
         WHERE (f."storeId" IS NOT NULL AND ${remainingStoreCheck('f')})
            OR (f."storeId" IS NULL AND (f."userId" IS NULL OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = f."userId")))`,
        ...paramArr
      );

      // Workspace persistence & push subscriptions belonging to deleted/orphan stores
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_members sm WHERE ${remainingStoreCheck('sm')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_maya_numbers smn WHERE ${remainingStoreCheck('smn')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_billing_cards sbc WHERE ${remainingStoreCheck('sbc')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_api_keys sak WHERE ${remainingStoreCheck('sak')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_integrations si WHERE ${remainingStoreCheck('si')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.push_subscriptions ps WHERE ${remainingStoreCheck('ps')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.store_domains sd WHERE ${remainingStoreCheck('sd')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.agent_copilot_messages acm
         WHERE NOT EXISTS (SELECT 1 FROM public.agent_copilot_sessions acs WHERE acs.id = acm."sessionId")
            OR EXISTS (
              SELECT 1 FROM public.agent_copilot_sessions acs
              WHERE acs.id = acm."sessionId" AND ${remainingStoreCheck('acs')}
            )`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.agent_copilot_sessions acs WHERE ${remainingStoreCheck('acs')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.agent_flow_edges afe WHERE ${remainingStoreCheck('afe')}`,
        ...paramArr
      );
      rowsDeleted += await tx.$executeRawUnsafe(
        `DELETE FROM public.agent_flow_nodes afn WHERE ${remainingStoreCheck('afn')}`,
        ...paramArr
      );

      // Delete soft-deleted and ownerless stores
      if (purgeStoreIds.length > 0) {
        rowsDeleted += await tx.$executeRawUnsafe(
          `DELETE FROM public.stores WHERE id = ANY($1::text[])`,
          purgeStoreIds
        );
      }

      // Unlink user refs before removing orphan public.users
      if (orphanUserIds.length > 0) {
        await tx.$executeRawUnsafe(
          `UPDATE public.balance_transactions SET "adminUserId" = NULL WHERE "adminUserId" = ANY($1::text[])`,
          orphanUserIds
        );
        await tx.$executeRawUnsafe(
          `UPDATE public.admin_audit_logs SET "adminUserId" = NULL WHERE "adminUserId" = ANY($1::text[])`,
          orphanUserIds
        );
        await tx.$executeRawUnsafe(
          `UPDATE public.news SET "authorId" = NULL WHERE "authorId" = ANY($1::text[])`,
          orphanUserIds
        );
        await tx
          .$executeRawUnsafe(
            `UPDATE public.admin_announcements SET "authorId" = NULL WHERE "authorId" = ANY($1::text[])`,
            orphanUserIds
          )
          .catch(() => 0);
        await tx
          .$executeRawUnsafe(
            `UPDATE public.blog_posts SET "authorId" = NULL WHERE "authorId" = ANY($1::text[])`,
            orphanUserIds
          )
          .catch(() => 0);
        await tx
          .$executeRawUnsafe(
            `UPDATE public.tutorials SET "authorId" = NULL WHERE "authorId" = ANY($1::text[])`,
            orphanUserIds
          )
          .catch(() => 0);
        rowsDeleted += await tx.$executeRawUnsafe(
          `DELETE FROM public.feedbacks WHERE "userId" = ANY($1::text[])`,
          orphanUserIds
        );

        // Safely remove corresponding auth.users
        await tx.$executeRawUnsafe(
          `DO $$
           BEGIN
             DELETE FROM auth.users WHERE id::text = ANY($1::text[]);
           EXCEPTION WHEN OTHERS THEN
             NULL;
           END $$;`,
          orphanUserIds
        );

        rowsDeleted += await tx.$executeRawUnsafe(
          `DELETE FROM public.users WHERE id = ANY($1::text[]) AND role = 'user'`,
          orphanUserIds
        );
      }

      // Clean any remaining broken user FKs on retained rows
      fkPointersRepaired += await tx.$executeRawUnsafe(
        `UPDATE public.balance_transactions bt
         SET "adminUserId" = NULL
         WHERE bt."adminUserId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = bt."adminUserId")`
      );
      fkPointersRepaired += await tx.$executeRawUnsafe(
        `UPDATE public.news n
         SET "authorId" = NULL
         WHERE n."authorId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = n."authorId")`
      );
      fkPointersRepaired += await tx
        .$executeRawUnsafe(
          `UPDATE public.admin_announcements aa
           SET "authorId" = NULL
           WHERE aa."authorId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = aa."authorId")`
        )
        .catch(() => 0);
      fkPointersRepaired += await tx
        .$executeRawUnsafe(
          `UPDATE public.blog_posts bp
           SET "authorId" = NULL
           WHERE bp."authorId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = bp."authorId")`
        )
        .catch(() => 0);
      fkPointersRepaired += await tx
        .$executeRawUnsafe(
          `UPDATE public.tutorials t
           SET "authorId" = NULL
           WHERE t."authorId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = t."authorId")`
        )
        .catch(() => 0);
      fkPointersRepaired += await tx.$executeRawUnsafe(
        `UPDATE public.feedbacks f
         SET "userId" = NULL
         WHERE f."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = f."userId")`
      );
      fkPointersRepaired += await tx.$executeRawUnsafe(
        `UPDATE public.admin_audit_logs a
         SET "adminUserId" = NULL
         WHERE a."adminUserId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = a."adminUserId")`
      );
      fkPointersRepaired += await tx.$executeRawUnsafe(
        `UPDATE public.categories c
         SET "parentId" = NULL
         WHERE c."parentId" IS NOT NULL
           AND (c."parentId" = c.id OR NOT EXISTS (SELECT 1 FROM public.categories p WHERE p.id = c."parentId" AND p."storeId" = c."storeId"))`
      );

      // Clean orphan auth.users
      if (cleanAuthOrphanUsers) {
        await tx.$executeRawUnsafe(
          `DO $$
           BEGIN
             DELETE FROM auth.users au
             WHERE (au.email_confirmed_at IS NOT NULL OR au.created_at < NOW() - INTERVAL '7 days')
               AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = au.id::text OR LOWER(u.email) = LOWER(au.email))
               AND NOT EXISTS (SELECT 1 FROM public.stores s WHERE LOWER(s.email) = LOWER(au.email));
           EXCEPTION WHEN OTHERS THEN
             NULL;
           END $$;`
        );
      }
    },
    { timeout: 60000 }
  );

  // Note: $executeRawUnsafe on DO blocks returns 0, so compute deleted auth count from inspection if cleaned
  report.executed.rowsDeleted = rowsDeleted + (cleanAuthOrphanUsers ? authOrphanCount : 0);
  report.executed.fkPointersRepaired = fkPointersRepaired;

  // 5. Cleanup storage media belonging to deleted orphan rows (only if not referenced by any remaining row)
  if (candidateMediaUrls.length > 0 && deps.deleteStorageUrl) {
    const [
      keptStores,
      keptCategories,
      keptBrands,
      keptProducts,
      keptVarOpts,
      keptSkus,
      keptTxs,
      keptChatMsgs,
      keptPayConfigs,
      keptManualMethods,
      keptFlowMedia,
      keptAgentConfigs,
    ] = await Promise.all([
      deps.prisma.store.findMany({
        where: {
          OR: [
            { logoUrl: { in: candidateMediaUrls } },
            { bannerUrl: { in: candidateMediaUrls } },
            { mobileBannerUrl: { in: candidateMediaUrls } },
          ],
        },
        select: { logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
      }),
      deps.prisma.category.findMany({
        where: { imageUrl: { in: candidateMediaUrls } },
        select: { imageUrl: true },
      }),
      deps.prisma.brand.findMany({
        where: { imageUrl: { in: candidateMediaUrls } },
        select: { imageUrl: true },
      }),
      deps.prisma.product.findMany({
        where: { images: { hasSome: candidateMediaUrls } },
        select: { images: true },
      }),
      deps.prisma.productVariantOption.findMany({
        where: {
          OR: [
            { imageUrl: { in: candidateMediaUrls } },
            { images: { hasSome: candidateMediaUrls } },
          ],
        },
        select: { imageUrl: true, images: true },
      }),
      deps.prisma.productSku.findMany({
        where: {
          OR: [
            { imageUrl: { in: candidateMediaUrls } },
            { images: { hasSome: candidateMediaUrls } },
          ],
        },
        select: { imageUrl: true, images: true },
      }),
      deps.prisma.balanceTransaction.findMany({
        where: { receiptUrl: { in: candidateMediaUrls } },
        select: { receiptUrl: true },
      }),
      deps.prisma.chatbotMessage.findMany({
        where: { mediaUrl: { in: candidateMediaUrls } },
        select: { mediaUrl: true },
      }),
      deps.prisma.storePaymentConfig.findMany({
        where: { qrImages: { hasSome: candidateMediaUrls } },
        select: { qrImages: true },
      }),
      deps.prisma.storeManualPaymentMethod.findMany({
        where: { qrImages: { hasSome: candidateMediaUrls } },
        select: { qrImages: true },
      }),
      deps.prisma.agentFlowMediaItem.findMany({
        where: { url: { in: candidateMediaUrls } },
        select: { url: true },
      }),
      typeof (deps.prisma as any)?.chatbotAgentConfig?.findMany === 'function'
        ? (deps.prisma as any).chatbotAgentConfig.findMany({
            select: { draftJson: true, publishedJson: true },
          })
        : Promise.resolve([]),
    ]);

    const stillReferenced = new Set<string>();
    const markKept = (raw: string | null | undefined) => {
      if (!raw || typeof raw !== 'string') return;
      const t = raw.trim();
      if (!t) return;
      stillReferenced.add(t);
      const nk = normalizeMaintenanceStorageKey(t);
      if (nk) stillReferenced.add(nk);
    };
    for (const s of keptStores) {
      markKept(s.logoUrl);
      markKept(s.bannerUrl);
      markKept(s.mobileBannerUrl);
    }
    for (const cat of keptCategories) markKept(cat.imageUrl);
    for (const b of keptBrands) markKept(b.imageUrl);
    for (const p of keptProducts) {
      for (const img of p.images || []) markKept(img);
    }
    for (const vo of keptVarOpts) {
      markKept(vo.imageUrl);
      for (const img of vo.images || []) markKept(img);
    }
    for (const sku of keptSkus) {
      markKept(sku.imageUrl);
      for (const img of sku.images || []) markKept(img);
    }
    for (const t of keptTxs) markKept(t.receiptUrl);
    for (const cm of keptChatMsgs) markKept(cm.mediaUrl);
    for (const pc of keptPayConfigs) {
      for (const qr of pc.qrImages || []) markKept(qr);
    }
    for (const mm of keptManualMethods) {
      for (const qr of mm.qrImages || []) markKept(qr);
    }
    for (const fm of keptFlowMedia) markKept(fm.url);
    for (const ac of keptAgentConfigs as Array<{ draftJson?: any; publishedJson?: any }>) {
      for (const u of extractAgentConfigMediaUrls(ac?.draftJson)) markKept(u);
      for (const u of extractAgentConfigMediaUrls(ac?.publishedJson)) markKept(u);
    }

    const urlsToDelete = candidateMediaUrls.filter((u) => {
      if (stillReferenced.has(u)) return false;
      const nk = normalizeMaintenanceStorageKey(u);
      return !nk || !stillReferenced.has(nk);
    });
    if (urlsToDelete.length > 0) {
      const results = await Promise.allSettled(urlsToDelete.map((u) => deps.deleteStorageUrl!(u)));
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) {
          report.executed.storageMediaDeleted += 1;
        }
      }
    }
  }

  // 6. Clean Evolution Go instances + in-memory caches for purged stores
  if (purgeStoreIds.length > 0 && getEvolutionConfig().isConfigured && evoInstanceCandidates.size > 0) {
    try {
      const systemInstance = (process.env.EVOLUTION_SYSTEM_INSTANCE || '').trim();
      const evoList = await listAllEvolutionGoInstances().catch(() => ({ ok: false, instances: [] as any[] }));
      const targets = new Set<string>();
      if (evoList.ok) {
        for (const inst of evoList.instances) {
          if (!inst.name || (systemInstance && inst.name === systemInstance)) continue;
          const matchesId = purgeStoreIds.some((id) => inst.webhook && inst.webhook.includes(`/api/chatbot/webhook/${id}`));
          if (evoInstanceCandidates.has(inst.name) || matchesId) {
            targets.add(inst.name);
          }
        }
      } else {
        for (const cand of evoInstanceCandidates) {
          if (cand && cand !== systemInstance) targets.add(cand);
        }
      }
      if (targets.size > 0) {
        const res = await Promise.allSettled(Array.from(targets).map((name) => deleteEvolutionInstance(name)));
        for (const r of res) {
          if (r.status === 'fulfilled' && r.value) {
            report.executed.evolutionInstancesDeleted += 1;
          }
        }
      }
    } catch {
      // ignore non-fatal Evolution error
    }
  }

  for (const sid of purgeStoreIds) {
    deps.cleanupStoreMemory?.(sid);
    deps.invalidateStoreCache?.(sid);
  }
  for (const uname of purgedStoreUsernames) {
    deps.invalidateStoreCache?.(uname);
  }
  for (const uid of orphanUserIds) {
    deps.invalidateUserCache?.(uid);
  }
  if (report.counts.orphanStoreNews > 0 || purgeStoreIds.length > 0) {
    deps.invalidateNewsCache?.();
  }

  return report;
}
