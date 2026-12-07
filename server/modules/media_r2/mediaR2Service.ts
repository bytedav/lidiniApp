import path from 'path';
import fs from 'fs';
import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { extractOwnedStorageKey, normalizeMaintenanceStorageKey } from '../../maintenanceAudit';
import { createDistributedCache } from '../../core/distributedStore';
import {
  MAX_PRIVATE_OBJECT_READ_BYTES,
  PrivateMediaMeta,
  StorageValidationError,
  decryptPrivatePayload,
  encryptPrivatePayload,
  redactStorageKeyForLog,
  validateUploadAsset,
} from '../../privateMediaCrypto';
import {
  checkAssetOwnedByOtherUserInDb,
  checkUserAccessPrivateMediaInDb,
  findActiveChatbotAndReceiptMedia,
  findLegacyPrivateMediaRows,
  findReferencedMediaUrls,
  findRemainingPrivateMediaUrls,
  updateBalanceTransactionReceiptUrl,
  updateChatbotMessageMediaUrl,
} from './mediaR2Repo';

export const localUploadsDir = path.resolve('public/uploads');
export const privateUploadsDir = path.resolve('private_uploads');
export const localPublicProductsDir = path.join(localUploadsDir, 'products');
export const localPublicDesignDir = path.join(localUploadsDir, 'design');
export const localPublicCatalogDir = path.join(localUploadsDir, 'catalog');
export const localPublicFaqMediaDir = path.join(localUploadsDir, 'faq-media');

export function ensureMediaDirectories() {
  fs.mkdirSync(localPublicProductsDir, { recursive: true });
  fs.mkdirSync(localPublicDesignDir, { recursive: true });
  fs.mkdirSync(localPublicCatalogDir, { recursive: true });
  fs.mkdirSync(localPublicFaqMediaDir, { recursive: true });
  fs.mkdirSync(privateUploadsDir, { recursive: true });
}

ensureMediaDirectories();

// Ownership tracker for freshly uploaded private files before DB transaction linkage (30 min TTL, Redis-backed when REDIS_URL is set)
const pendingPrivateUploadDistributedCache = createDistributedCache<{ userId: string; expiresAt: number }>({
  namespace: 'pending_private_uploads',
  max: 2000,
  ttlMs: 30 * 60 * 1000,
});

class DistributedPendingOwnersMap extends Map<string, { userId: string; expiresAt: number }> {
  override set(key: string, value: { userId: string; expiresAt: number }): this {
    super.set(key, value);
    pendingPrivateUploadDistributedCache.setSync(key, value);
    return this;
  }

  override delete(key: string): boolean {
    const res = super.delete(key);
    pendingPrivateUploadDistributedCache.deleteSync(key);
    return res;
  }
}

export const pendingPrivateUploadOwners: Map<string, { userId: string; expiresAt: number }> =
  new DistributedPendingOwnersMap();

export function trackPendingPrivateUploadOwner(key: string, userId?: string | null): void {
  if (!key || !userId) return;
  const now = Date.now();
  if (pendingPrivateUploadOwners.size > 1000) {
    for (const [k, v] of pendingPrivateUploadOwners.entries()) {
      if (v.expiresAt <= now) pendingPrivateUploadOwners.delete(k);
    }
  }
  pendingPrivateUploadOwners.set(key, { userId, expiresAt: now + 30 * 60 * 1000 });
}

export function getR2Config() {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (process.env.R2_BUCKET_NAME || '').trim() || 'lidini';
  const privateBucketName = (process.env.R2_PRIVATE_BUCKET_NAME || '').trim();
  const publicUrl = (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');

  const isConfigured = Boolean(accountId && accessKeyId && secretAccessKey);
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    privateBucketName,
    publicUrl,
    isConfigured,
  };
}

let cachedS3Client: S3Client | null = null;

export function getS3Client(): { s3: S3Client | null; config: ReturnType<typeof getR2Config> } {
  const config = getR2Config();
  if (!config.isConfigured) {
    return { s3: null, config };
  }
  if (!cachedS3Client) {
    cachedS3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
    console.log(`[Cloudflare R2] S3Client inicializado para bucket "${config.bucketName}".`);
  }
  return { s3: cachedS3Client, config };
}

export function getMediaStorageStatus() {
  const config = getR2Config();
  return {
    configured: config.isConfigured,
    bucket: config.bucketName,
    publicUrl: config.publicUrl || null,
    storageType: config.isConfigured ? 'cloudflare-r2' : 'local-fallback',
  };
}

export function normalizeStorageKey(rawKey: string | null | undefined): string | null {
  return normalizeMaintenanceStorageKey(rawKey);
}

export function isPrivateStorageKey(key: string): boolean {
  const clean = key.replace(/^\/+/, '');
  return (
    !clean.startsWith('products/') &&
    !clean.startsWith('design/') &&
    !clean.startsWith('catalog/') &&
    !clean.startsWith('faq-media/')
  );
}

export function buildPrivateMediaUrl(key: string): string {
  return `/api/media/private?key=${encodeURIComponent(key)}`;
}

export function inferMimeFromExtension(filePathOrKey: string): string {
  const ext = path.extname(filePathOrKey).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.avif') return 'image/avif';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.m4a') return 'audio/mp4';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.pdf') return 'application/pdf';
  return 'application/octet-stream';
}

export function extractStorageKey(urlOrKey: string): string | null {
  const { config } = getS3Client();
  return extractOwnedStorageKey(urlOrKey, config);
}

async function readStreamToBuffer(
  body: any,
  maxBytes = MAX_PRIVATE_OBJECT_READ_BYTES
): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) {
    if (body.length > maxBytes) {
      throw new StorageValidationError(413, 'El archivo privado supera el tamaño máximo permitido');
    }
    return body;
  }
  if (typeof body.transformToByteArray === 'function') {
    const arr = await body.transformToByteArray();
    if (arr.byteLength > maxBytes) {
      throw new StorageValidationError(413, 'El archivo privado supera el tamaño máximo permitido');
    }
    return Buffer.from(arr);
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of body) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new StorageValidationError(413, 'El archivo privado supera el tamaño máximo permitido');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export async function readPrivateObjectFromStorage(
  key: string
): Promise<{ raw: Buffer; s3ContentType?: string } | null> {
  const { s3, config } = getS3Client();
  if (s3) {
    const candidateBuckets = Array.from(
      new Set([config.privateBucketName, config.bucketName].filter(Boolean))
    );
    for (const bucket of candidateBuckets) {
      try {
        const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (typeof res.ContentLength === 'number' && res.ContentLength > MAX_PRIVATE_OBJECT_READ_BYTES) {
          throw new StorageValidationError(
            413,
            'El archivo privado supera el tamaño máximo permitido'
          );
        }
        if (res.Body) {
          const raw = await readStreamToBuffer(res.Body, MAX_PRIVATE_OBJECT_READ_BYTES);
          return { raw, s3ContentType: res.ContentType };
        }
      } catch (err) {
        if (err instanceof StorageValidationError) throw err;
      }
    }
  }

  for (const baseDir of [privateUploadsDir, localUploadsDir]) {
    const fullPath = path.resolve(baseDir, key);
    if (!fullPath.startsWith(baseDir + path.sep)) continue;
    try {
      if (fs.existsSync(fullPath)) {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        if (stat.size > MAX_PRIVATE_OBJECT_READ_BYTES) {
          throw new StorageValidationError(
            413,
            'El archivo privado supera el tamaño máximo permitido'
          );
        }
        return { raw: fs.readFileSync(fullPath) };
      }
    } catch (err) {
      if (err instanceof StorageValidationError) throw err;
    }
  }

  return null;
}

export async function deleteFromStorage(urlOrKey: string): Promise<boolean> {
  const key = extractStorageKey(urlOrKey);
  if (!key) return false;

  pendingPrivateUploadOwners.delete(key);
  let deleted = false;
  const { s3, config } = getS3Client();

  if (s3) {
    const privateKey = isPrivateStorageKey(key);
    const candidateBuckets = Array.from(
      new Set(
        privateKey
          ? [config.privateBucketName, config.bucketName].filter(Boolean)
          : [config.bucketName].filter(Boolean)
      )
    );
    for (const bucket of candidateBuckets) {
      try {
        await s3.send(
          new DeleteObjectCommand({
            Bucket: bucket,
            Key: key,
          })
        );
        deleted = true;
      } catch (err) {
        console.warn(
          `[Cloudflare R2] No se pudo eliminar ${redactStorageKeyForLog(key)} de ${bucket}:`,
          (err as any)?.message || err
        );
      }
    }
    if (deleted) {
      console.log(`[Cloudflare R2] Objeto eliminado: ${redactStorageKeyForLog(key)}`);
    }
  }

  for (const baseDir of [privateUploadsDir, localUploadsDir]) {
    try {
      const localPath = path.resolve(baseDir, key);
      if (localPath.startsWith(baseDir + path.sep) && fs.existsSync(localPath)) {
        fs.unlinkSync(localPath);
        console.log(`[LocalStorage] Eliminado archivo local: ${redactStorageKeyForLog(key)}`);
        deleted = true;
      }
    } catch (err) {
      console.warn(
        `[LocalStorage] No se pudo eliminar archivo local ${redactStorageKeyForLog(key)}:`,
        (err as any)?.message || err
      );
    }
  }

  return deleted;
}

export async function deleteUnreferencedMediaUrls(
  prisma: PrismaClient,
  candidateUrls: Array<string | null | undefined>
): Promise<number> {
  const uniqueUrls = Array.from(
    new Set(
      candidateUrls
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter((u) => Boolean(u) && Boolean(extractStorageKey(u)))
    )
  );
  if (uniqueUrls.length === 0) return 0;

  let urlsToDelete = uniqueUrls;
  if (process.env.DATABASE_URL) {
    try {
      const stillReferenced = await findReferencedMediaUrls(prisma, uniqueUrls);
      urlsToDelete = uniqueUrls.filter((u) => {
        if (stillReferenced.has(u)) return false;
        const k = extractStorageKey(u);
        if (k && stillReferenced.has(`key:${k}`)) return false;
        return true;
      });
    } catch {
      return 0;
    }
  }

  // Deduplicar por storage key para no enviar múltiples deletes para la misma llave R2
  const seenKeys = new Set<string>();
  const dedupedTargets: string[] = [];
  for (const u of urlsToDelete) {
    const k = extractStorageKey(u) || u;
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    dedupedTargets.push(u);
  }

  if (dedupedTargets.length === 0) return 0;
  let deletedCount = 0;
  const results = await Promise.allSettled(dedupedTargets.map((u) => deleteFromStorage(u)));
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value) deletedCount += 1;
  }
  return deletedCount;
}

export async function uploadToStorage(
  prisma: PrismaClient,
  buffer: Buffer,
  originalName: string,
  mimeType: string,
  folder: string,
  oldUrl?: string,
  options?: { ownerUserId?: string | null }
): Promise<{ success: boolean; url: string; key: string; storage: string }> {
  const validated = validateUploadAsset(buffer, folder, mimeType, originalName);
  const fileName = `${crypto.randomUUID()}${validated.ext}`;
  const key = validated.isPublic
    ? `${validated.folder}/${fileName}`
    : `private/${validated.folder}/${fileName}`;

  const { s3, config } = getS3Client();

  if (validated.isPublic) {
    if (s3) {
      await s3.send(
        new PutObjectCommand({
          Bucket: config.bucketName,
          Key: key,
          Body: buffer,
          ContentType: validated.mimeType,
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );

      if (oldUrl) {
        void deleteUnreferencedMediaUrls(prisma, [oldUrl]).catch(() => {});
      }

      const publicUrl = config.publicUrl
        ? `${config.publicUrl}/${key}`
        : `https://${config.bucketName}.${config.accountId}.r2.cloudflarestorage.com/${key}`;

      console.log(`[Cloudflare R2] Subido público: ${key}`);
      return { success: true, url: publicUrl, key, storage: 'cloudflare-r2' };
    }

    const localTarget = path.join(localUploadsDir, key);
    fs.mkdirSync(path.dirname(localTarget), { recursive: true });
    fs.writeFileSync(localTarget, buffer);

    if (oldUrl) {
      void deleteUnreferencedMediaUrls(prisma, [oldUrl]).catch(() => {});
    }

    const localUrl = `/uploads/${key}`;
    console.log(`[LocalStorage] Guardado público local: ${key}`);
    return { success: true, url: localUrl, key, storage: 'local-fallback' };
  }

  const encryptedBody = encryptPrivatePayload(buffer, {
    mimeType: validated.mimeType,
    ownerUserId: options?.ownerUserId || undefined,
    fileName: originalName,
  });

  if (s3) {
    const targetBucket = config.privateBucketName || config.bucketName;
    await s3.send(
      new PutObjectCommand({
        Bucket: targetBucket,
        Key: key,
        Body: encryptedBody,
        ContentType: 'application/octet-stream',
        ContentDisposition: 'attachment',
      })
    );

    if (oldUrl) {
      void deleteUnreferencedMediaUrls(prisma, [oldUrl]).catch(() => {});
    }
    trackPendingPrivateUploadOwner(key, options?.ownerUserId);

    const privateUrl = buildPrivateMediaUrl(key);
    console.log(`[Cloudflare R2 Private] Subido cifrado: ${redactStorageKeyForLog(key)}`);
    return { success: true, url: privateUrl, key, storage: 'cloudflare-r2-private' };
  }

  const privateTarget = path.join(privateUploadsDir, key);
  fs.mkdirSync(path.dirname(privateTarget), { recursive: true });
  fs.writeFileSync(privateTarget, encryptedBody);

  if (oldUrl) {
    void deleteUnreferencedMediaUrls(prisma, [oldUrl]).catch(() => {});
  }
  trackPendingPrivateUploadOwner(key, options?.ownerUserId);

  const privateUrl = buildPrivateMediaUrl(key);
  console.log(`[LocalStorage Private] Guardado cifrado local: ${redactStorageKeyForLog(key)}`);
  return { success: true, url: privateUrl, key, storage: 'local-private' };
}

export async function promoteChatbotMediaToReceipt(
  prisma: PrismaClient,
  urlOrKey: string,
  ownerUserId?: string | null
): Promise<string | null> {
  const key = extractStorageKey(urlOrKey);
  if (!key) return null;
  if (key.startsWith('private/receipts/')) {
    return buildPrivateMediaUrl(key);
  }

  const stored = await readPrivateObjectFromStorage(key);
  if (!stored || stored.raw.length === 0) return null;

  const { meta, data } = decryptPrivatePayload(stored.raw);
  const mimeType =
    meta.mimeType ||
    (stored.s3ContentType && stored.s3ContentType !== 'application/octet-stream'
      ? stored.s3ContentType
      : inferMimeFromExtension(key));
  const origName = meta.fileName || path.basename(key) || 'comprobante.jpg';

  const uploaded = await uploadToStorage(prisma, data, origName, mimeType, 'receipts', undefined, {
    ownerUserId: ownerUserId || meta.ownerUserId || null,
  });
  return uploaded.url;
}

export async function cleanupExpiredChatbotStorage(
  prisma: PrismaClient,
  cutoffDate: Date
): Promise<number> {
  const cutoffMs = cutoffDate.getTime();
  if (!Number.isFinite(cutoffMs)) return 0;

  const activeMediaKeys = new Set<string>();
  if (process.env.DATABASE_URL) {
    try {
      const [msgRows, txRows] = await findActiveChatbotAndReceiptMedia(prisma);

      for (const row of msgRows) {
        if (typeof row.mediaUrl === 'string') {
          const key = extractStorageKey(row.mediaUrl);
          if (key) activeMediaKeys.add(key);
        }
      }

      for (const tx of txRows as Array<{
        id: string;
        receiptUrl: string | null;
        store?: { userId?: string | null };
      }>) {
        if (!tx.receiptUrl) continue;
        const k = extractStorageKey(tx.receiptUrl);
        if (!k) continue;
        if (k.startsWith('private/chatbot-media/') || k.startsWith('chatbot-media/')) {
          let promotedUrl: string | null = null;
          try {
            promotedUrl = await promoteChatbotMediaToReceipt(
              prisma,
              tx.receiptUrl,
              tx.store?.userId || null
            );
            if (promotedUrl) {
              await updateBalanceTransactionReceiptUrl(prisma, tx.id, promotedUrl);
            }
          } catch {
            promotedUrl = null;
          }
          if (!promotedUrl) {
            activeMediaKeys.add(k);
          }
        } else {
          activeMediaKeys.add(k);
        }
      }
    } catch (err) {
      console.warn(
        '[Chatbot Retention] No se pudieron verificar referencias de media en BD:',
        (err as any)?.message || err
      );
      return 0;
    }
  }

  let deletedCount = 0;
  const { s3, config } = getS3Client();

  if (s3) {
    const candidateBuckets = Array.from(
      new Set([config.privateBucketName, config.bucketName].filter(Boolean))
    );
    const prefixes = ['private/chatbot-media/', 'chatbot-media/'];

    for (const bucket of candidateBuckets) {
      for (const prefix of prefixes) {
        try {
          let continuationToken: string | undefined;
          const expiredKeys: string[] = [];

          do {
            const listRes = await s3.send(
              new ListObjectsV2Command({
                Bucket: bucket,
                Prefix: prefix,
                ContinuationToken: continuationToken,
              })
            );

            for (const obj of listRes.Contents || []) {
              if (!obj.Key || !obj.LastModified) continue;
              if (obj.LastModified.getTime() < cutoffMs && !activeMediaKeys.has(obj.Key)) {
                expiredKeys.push(obj.Key);
              }
            }

            continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
          } while (continuationToken);

          for (let i = 0; i < expiredKeys.length; i += 1000) {
            const batch = expiredKeys.slice(i, i + 1000);
            const delRes = await s3.send(
              new DeleteObjectsCommand({
                Bucket: bucket,
                Delete: {
                  Objects: batch.map((Key) => ({ Key })),
                  Quiet: true,
                },
              })
            );
            const failedCount = delRes.Errors?.length || 0;
            deletedCount += batch.length - failedCount;
          }
        } catch (err) {
          console.warn(
            `[Chatbot Retention] Error limpiando objetos expirados (${bucket}/${prefix}):`,
            (err as any)?.message || err
          );
        }
      }
    }
  }

  const localScanTargets: Array<{ baseDir: string; subDir: string }> = [
    { baseDir: privateUploadsDir, subDir: path.join(privateUploadsDir, 'private', 'chatbot-media') },
    { baseDir: privateUploadsDir, subDir: path.join(privateUploadsDir, 'chatbot-media') },
    { baseDir: localUploadsDir, subDir: path.join(localUploadsDir, 'chatbot-media') },
  ];

  for (const { baseDir, subDir } of localScanTargets) {
    try {
      if (!fs.existsSync(subDir)) continue;
      const walkAndDelete = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walkAndDelete(fullPath);
            try {
              if (fs.readdirSync(fullPath).length === 0) {
                fs.rmdirSync(fullPath);
              }
            } catch {
              // ignore non-empty or race
            }
          } else if (entry.isFile()) {
            try {
              const stat = fs.statSync(fullPath);
              const relKey = path.relative(baseDir, fullPath).split(path.sep).join('/');
              if (stat.mtime.getTime() < cutoffMs && !activeMediaKeys.has(relKey)) {
                fs.unlinkSync(fullPath);
                deletedCount += 1;
              }
            } catch {
              // ignore single file errors
            }
          }
        }
      };
      walkAndDelete(subDir);
    } catch (err) {
      console.warn(
        '[Chatbot Retention] Error limpiando media local expirada:',
        (err as any)?.message || err
      );
    }
  }

  return deletedCount;
}

export async function migrateLegacyPublicPrivateAssets(prisma: PrismaClient): Promise<{
  migratedDbRecords: number;
  deletedLegacyObjects: number;
}> {
  if (!process.env.DATABASE_URL) {
    return { migratedDbRecords: 0, deletedLegacyObjects: 0 };
  }

  let migratedDbRecords = 0;
  let deletedLegacyObjects = 0;
  const { s3, config } = getS3Client();

  const isLegacyUrl = (u: string | null | undefined): u is string => {
    if (!u || typeof u !== 'string') return false;
    const clean = u.trim();
    if (!clean) return false;
    if (
      clean.startsWith('/api/media/private') ||
      clean.startsWith('data:') ||
      clean.startsWith('blob:')
    ) {
      return false;
    }
    return true;
  };

  const fetchLegacyBytes = async (
    url: string,
    oldKey: string | null
  ): Promise<{ buffer: Buffer; mimeType: string } | null> => {
    if (oldKey) {
      const fromStorage = await readPrivateObjectFromStorage(oldKey);
      if (fromStorage && fromStorage.raw.length > 0) {
        const mime =
          fromStorage.s3ContentType && fromStorage.s3ContentType !== 'application/octet-stream'
            ? fromStorage.s3ContentType
            : inferMimeFromExtension(oldKey);
        return { buffer: fromStorage.raw, mimeType: mime };
      }
    }

    const isOurR2 =
      (config.publicUrl && url.startsWith(config.publicUrl)) ||
      url.includes('.r2.dev/') ||
      url.includes('.r2.cloudflarestorage.com/');
    if (isOurR2) {
      try {
        const resp = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        if (resp.ok) {
          const arr = await resp.arrayBuffer();
          const buf = Buffer.from(arr);
          if (buf.length > 0) {
            const ct =
              resp.headers.get('content-type')?.split(';')[0].trim() || inferMimeFromExtension(url);
            return { buffer: buf, mimeType: ct };
          }
        }
      } catch {
        // ignore unreachable legacy URL
      }
    }
    return null;
  };

  try {
    const [chatMsgs, txs] = await findLegacyPrivateMediaRows(prisma);
    const urlCache = new Map<string, { newUrl: string; oldKey: string | null }>();

    for (const msg of chatMsgs) {
      if (!isLegacyUrl(msg.mediaUrl)) continue;
      const oldUrl = msg.mediaUrl.trim();
      const oldKey = extractStorageKey(oldUrl);
      let migrated = urlCache.get(oldUrl);

      if (!migrated) {
        try {
          const loaded = await fetchLegacyBytes(oldUrl, oldKey);
          if (!loaded) continue;
          const mime = msg.mediaMimeType || loaded.mimeType;
          const origName = msg.mediaFileName || 'media';
          const up = await uploadToStorage(prisma, loaded.buffer, origName, mime, 'chatbot-media', undefined, {
            ownerUserId: msg.conversation?.store?.userId || null,
          });
          migrated = { newUrl: up.url, oldKey };
          urlCache.set(oldUrl, migrated);
        } catch {
          continue;
        }
      }

      await updateChatbotMessageMediaUrl(prisma, msg.id, migrated.newUrl);
      migratedDbRecords += 1;
    }

    for (const tx of txs) {
      if (!isLegacyUrl(tx.receiptUrl)) continue;
      const oldUrl = tx.receiptUrl.trim();
      const oldKey = extractStorageKey(oldUrl);
      let migrated = urlCache.get(oldUrl);

      if (!migrated) {
        try {
          const loaded = await fetchLegacyBytes(oldUrl, oldKey);
          if (!loaded) continue;
          const origName = tx.receiptName || 'receipt';
          const up = await uploadToStorage(
            prisma,
            loaded.buffer,
            origName,
            loaded.mimeType,
            'receipts',
            undefined,
            {
              ownerUserId: tx.store?.userId || null,
            }
          );
          migrated = { newUrl: up.url, oldKey };
          urlCache.set(oldUrl, migrated);
        } catch {
          continue;
        }
      }

      await updateBalanceTransactionReceiptUrl(prisma, tx.id, migrated.newUrl);
      migratedDbRecords += 1;
    }

    for (const { oldKey } of urlCache.values()) {
      if (oldKey && isPrivateStorageKey(oldKey) && !oldKey.startsWith('private/')) {
        const ok = await deleteFromStorage(oldKey);
        if (ok) deletedLegacyObjects += 1;
      }
    }

    const [remainingChat, remainingTx] = await findRemainingPrivateMediaUrls(prisma);
    const stillReferencedKeys = new Set<string>();
    for (const r of [...remainingChat, ...remainingTx]) {
      const u = (r as any).mediaUrl || (r as any).receiptUrl;
      if (typeof u === 'string') {
        const k = extractStorageKey(u);
        if (k) stillReferencedKeys.add(k);
      }
    }

    if (s3) {
      for (const prefix of ['receipts/', 'chatbot-media/']) {
        try {
          let continuationToken: string | undefined;
          const orphanKeys: string[] = [];
          do {
            const listRes = await s3.send(
              new ListObjectsV2Command({
                Bucket: config.bucketName,
                Prefix: prefix,
                ContinuationToken: continuationToken,
              })
            );
            for (const obj of listRes.Contents || []) {
              if (obj.Key && !stillReferencedKeys.has(obj.Key)) {
                orphanKeys.push(obj.Key);
              }
            }
            continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
          } while (continuationToken);

          for (let i = 0; i < orphanKeys.length; i += 1000) {
            const batch = orphanKeys.slice(i, i + 1000);
            await s3.send(
              new DeleteObjectsCommand({
                Bucket: config.bucketName,
                Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
              })
            );
            deletedLegacyObjects += batch.length;
          }
        } catch (err) {
          console.warn(
            `[PrivateMedia Migration] Error barriendo prefijo legado ${prefix}:`,
            (err as any)?.message || err
          );
        }
      }
    }

    for (const legacyDirName of ['receipts', 'chatbot-media']) {
      const legacyDir = path.join(localUploadsDir, legacyDirName);
      if (fs.existsSync(legacyDir)) {
        const walk = (dir: string) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              walk(fullPath);
            } else if (entry.isFile()) {
              const relKey = path.relative(localUploadsDir, fullPath).split(path.sep).join('/');
              if (!stillReferencedKeys.has(relKey)) {
                fs.unlinkSync(fullPath);
                deletedLegacyObjects += 1;
              }
            }
          }
        };
        walk(legacyDir);
      }
    }
  } catch (err) {
    console.warn(
      '[PrivateMedia Migration] Error migrando archivos privados:',
      (err as any)?.message || err
    );
  }

  return { migratedDbRecords, deletedLegacyObjects };
}

export async function isAssetOwnedByOtherUser(
  prisma: PrismaClient,
  userId: string,
  urlOrKey: string,
  options?: { dbUserId?: string | null; userEmail?: string | null }
): Promise<boolean> {
  const key = extractStorageKey(urlOrKey);
  if (!key) return false;
  const dbUserId = options?.dbUserId || '';
  const pending =
    pendingPrivateUploadOwners.get(key) || (await pendingPrivateUploadDistributedCache.get(key));
  if (
    pending &&
    pending.expiresAt > Date.now() &&
    pending.userId !== userId &&
    (!dbUserId || pending.userId !== dbUserId)
  ) {
    return true;
  }
  return checkAssetOwnedByOtherUserInDb(
    prisma,
    userId,
    key,
    dbUserId,
    options?.userEmail || ''
  );
}

export async function canUserAccessPrivateMedia(
  prisma: PrismaClient,
  auth: {
    isAdmin?: boolean;
    user?: { id?: string; email?: string } | null;
    dbUser?: { id?: string; email?: string } | null;
  },
  key: string,
  meta: PrivateMediaMeta
): Promise<boolean> {
  if (auth.isAdmin) return true;
  const uid1 = auth.user?.id || '';
  const uid2 = auth.dbUser?.id || uid1;
  const userEmail = auth.dbUser?.email || auth.user?.email || '';
  if (!uid1 && !uid2) return false;

  if (meta.ownerUserId && (meta.ownerUserId === uid1 || meta.ownerUserId === uid2)) {
    return true;
  }

  const pending =
    pendingPrivateUploadOwners.get(key) || (await pendingPrivateUploadDistributedCache.get(key));
  if (
    pending &&
    pending.expiresAt > Date.now() &&
    (pending.userId === uid1 || pending.userId === uid2)
  ) {
    return true;
  }

  if (!process.env.DATABASE_URL) return false;
  return checkUserAccessPrivateMediaInDb(prisma, uid1, uid2, key, userEmail);
}
