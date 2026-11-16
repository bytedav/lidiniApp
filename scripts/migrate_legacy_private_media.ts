import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import {
  MIN_PRIVATE_MEDIA_SECRET_LENGTH,
  decryptPrivatePayload,
  encryptPrivatePayload,
  isValidPrivateMediaUrl,
  parseKeyVersion,
  redactStorageKeyForLog,
  validateUploadAsset,
} from '../server/privateMediaCrypto';

dotenv.config();

async function streamToBuffer(body: any): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (typeof body.transformToByteArray === 'function') {
    return Buffer.from(await body.transformToByteArray());
  }
  const chunks: Buffer[] = [];
  for await (const c of body) {
    chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  }
  return Buffer.concat(chunks);
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function extractLegacyKey(url: string, bucketName: string, privateBucketName: string): string | null {
  try {
    if (url.startsWith('/uploads/')) return url.replace(/^\/uploads\//, '').replace(/^\/+/, '');
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const parsed = new URL(url);
      let p = parsed.pathname.replace(/^\/+/, '');
      if (privateBucketName && p.startsWith(`${privateBucketName}/`)) p = p.slice(privateBucketName.length + 1);
      else if (bucketName && p.startsWith(`${bucketName}/`)) p = p.slice(bucketName.length + 1);
      return p || null;
    }
    return url.replace(/^\/+/, '');
  } catch {
    return null;
  }
}

async function runLegacyMigration(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const secret = String(process.env.PRIVATE_MEDIA_SECRET || '').trim();
  const keyVersion = parseKeyVersion(process.env.PRIVATE_MEDIA_KEY_VERSION);

  if (!secret || secret.length < MIN_PRIVATE_MEDIA_SECRET_LENGTH) {
    console.error(
      `[Legacy Migration ABORTED] PRIVATE_MEDIA_SECRET debe tener al menos ${MIN_PRIVATE_MEDIA_SECRET_LENGTH} caracteres.`
    );
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error('[Legacy Migration ABORTED] DATABASE_URL no configurado.');
    process.exit(1);
  }

  const accountId = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_R2_ACCOUNT_ID || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '';
  const bucketName = process.env.R2_BUCKET_NAME || process.env.CLOUDFLARE_R2_BUCKET || 'lidini';
  const privateBucketName = process.env.R2_PRIVATE_BUCKET_NAME || process.env.CLOUDFLARE_R2_PRIVATE_BUCKET || '';
  const r2PublicUrl = (process.env.R2_PUBLIC_URL || process.env.CLOUDFLARE_R2_PUBLIC_URL || '').replace(/\/+$/, '');

  const s3 =
    accountId && accessKeyId && secretAccessKey
      ? new S3Client({
          region: 'auto',
          endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
          credentials: { accessKeyId, secretAccessKey },
        })
      : null;

  const prisma = new PrismaClient();
  const strictEnv: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    PRIVATE_MEDIA_SECRET: secret,
    PRIVATE_MEDIA_KEY_VERSION: String(keyVersion),
  };

  let migratedRecords = 0;
  let deletedOldObjects = 0;
  let failedRecords = 0;

  try {
    const [chatMsgs, txs, payReqs] = await Promise.all([
      prisma.chatbotMessage.findMany({
        where: { mediaUrl: { not: null } },
        select: {
          id: true,
          mediaUrl: true,
          mediaMimeType: true,
          mediaFileName: true,
          conversation: { select: { store: { select: { userId: true } } } },
        },
      }),
      prisma.balanceTransaction.findMany({
        where: { receiptUrl: { not: null } },
        select: { id: true, receiptUrl: true, receiptName: true, store: { select: { userId: true } } },
      }),
      prisma.chatbotPaymentRequest.findMany({
        where: { receiptUrl: { not: null } },
        select: { id: true, receiptUrl: true, store: { select: { userId: true } } },
      }),
    ]);

    const loadLegacyBytes = async (rawUrl: string): Promise<{ buf: Buffer; mime: string; oldKey: string | null } | null> => {
      const oldKey = extractLegacyKey(rawUrl, bucketName, privateBucketName);
      if (oldKey && s3) {
        for (const bucket of Array.from(new Set([bucketName, privateBucketName].filter(Boolean)))) {
          try {
            const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: oldKey }));
            if (res.Body) {
              const buf = await streamToBuffer(res.Body);
              if (buf.length > 0) {
                return { buf, mime: res.ContentType || '', oldKey };
              }
            }
          } catch {
            // continue
          }
        }
      }
      if (oldKey) {
        const localFile = path.resolve('public/uploads', oldKey);
        if (localFile.startsWith(path.resolve('public/uploads') + path.sep) && fs.existsSync(localFile)) {
          return { buf: fs.readFileSync(localFile), mime: '', oldKey };
        }
      }
      if (
        (r2PublicUrl && rawUrl.startsWith(r2PublicUrl)) ||
        rawUrl.includes('.r2.dev/') ||
        rawUrl.includes('.r2.cloudflarestorage.com/')
      ) {
        const resp = await fetch(rawUrl, { signal: AbortSignal.timeout(15_000) });
        if (resp.ok) {
          const buf = Buffer.from(await resp.arrayBuffer());
          return { buf, mime: resp.headers.get('content-type')?.split(';')[0] || '', oldKey };
        }
      }
      return null;
    };

    const migrateOne = async (params: {
      rawUrl: string;
      folder: 'receipts' | 'chatbot-media';
      declaredMime?: string | null;
      origName?: string | null;
      ownerUserId?: string | null;
    }): Promise<{ newUrl: string; oldKey: string | null } | null> => {
      const loaded = await loadLegacyBytes(params.rawUrl);
      if (!loaded || loaded.buf.length === 0) return null;

      const validated = validateUploadAsset(
        loaded.buf,
        params.folder,
        params.declaredMime || loaded.mime,
        params.origName
      );
      const newKey = `private/${params.folder}/${crypto.randomUUID()}${validated.ext}`;
      const encrypted = encryptPrivatePayload(
        loaded.buf,
        {
          mimeType: validated.mimeType,
          ownerUserId: params.ownerUserId || undefined,
          fileName: params.origName || undefined,
        },
        { secretOverride: secret, keyVersionOverride: keyVersion }
      );

      const roundTrip = decryptPrivatePayload(encrypted, { env: strictEnv });
      if (sha256Hex(roundTrip.data) !== sha256Hex(loaded.buf)) {
        throw new Error('Verificación de checksum fallida al cifrar legado');
      }

      if (apply) {
        if (s3) {
          const targetBucket = privateBucketName || bucketName;
          await s3.send(
            new PutObjectCommand({
              Bucket: targetBucket,
              Key: newKey,
              Body: encrypted,
              ContentType: 'application/octet-stream',
              ContentDisposition: 'attachment',
            })
          );
        } else {
          const localTarget = path.resolve('private_uploads', newKey);
          fs.mkdirSync(path.dirname(localTarget), { recursive: true });
          fs.writeFileSync(localTarget, encrypted);
        }
      }

      return {
        newUrl: `/api/media/private?key=${encodeURIComponent(newKey)}`,
        oldKey: loaded.oldKey,
      };
    };

    const keysToDelete = new Set<string>();
    const urlCache = new Map<string, string>();

    for (const msg of chatMsgs) {
      const u = String(msg.mediaUrl || '').trim();
      if (!u || u.startsWith('data:') || u.startsWith('blob:') || isValidPrivateMediaUrl(u)) continue;
      try {
        let newUrl = urlCache.get(u);
        if (!newUrl) {
          const res = await migrateOne({
            rawUrl: u,
            folder: 'chatbot-media',
            declaredMime: msg.mediaMimeType,
            origName: msg.mediaFileName,
            ownerUserId: msg.conversation?.store?.userId || null,
          });
          if (!res) {
            failedRecords += 1;
            continue;
          }
          newUrl = res.newUrl;
          urlCache.set(u, newUrl);
          if (res.oldKey && !res.oldKey.startsWith('private/') && !res.oldKey.startsWith('products/') && !res.oldKey.startsWith('design/')) {
            keysToDelete.add(res.oldKey);
          }
        }
        if (apply) {
          await prisma.chatbotMessage.update({ where: { id: msg.id }, data: { mediaUrl: newUrl } });
        }
        migratedRecords += 1;
      } catch {
        failedRecords += 1;
      }
    }

    for (const tx of txs) {
      const u = String(tx.receiptUrl || '').trim();
      if (!u || isValidPrivateMediaUrl(u)) continue;
      try {
        let newUrl = urlCache.get(u);
        if (!newUrl) {
          const res = await migrateOne({
            rawUrl: u,
            folder: 'receipts',
            origName: tx.receiptName,
            ownerUserId: tx.store?.userId || null,
          });
          if (!res) {
            failedRecords += 1;
            continue;
          }
          newUrl = res.newUrl;
          urlCache.set(u, newUrl);
          if (res.oldKey && !res.oldKey.startsWith('private/') && !res.oldKey.startsWith('products/') && !res.oldKey.startsWith('design/')) {
            keysToDelete.add(res.oldKey);
          }
        }
        if (apply) {
          await prisma.balanceTransaction.update({ where: { id: tx.id }, data: { receiptUrl: newUrl } });
        }
        migratedRecords += 1;
      } catch {
        failedRecords += 1;
      }
    }

    for (const pr of payReqs) {
      const u = String(pr.receiptUrl || '').trim();
      if (!u || isValidPrivateMediaUrl(u)) continue;
      try {
        let newUrl = urlCache.get(u);
        if (!newUrl) {
          const res = await migrateOne({
            rawUrl: u,
            folder: 'receipts',
            ownerUserId: pr.store?.userId || null,
          });
          if (!res) {
            failedRecords += 1;
            continue;
          }
          newUrl = res.newUrl;
          urlCache.set(u, newUrl);
          if (res.oldKey && !res.oldKey.startsWith('private/') && !res.oldKey.startsWith('products/') && !res.oldKey.startsWith('design/')) {
            keysToDelete.add(res.oldKey);
          }
        }
        if (apply) {
          await prisma.chatbotPaymentRequest.update({ where: { id: pr.id }, data: { receiptUrl: newUrl } });
        }
        migratedRecords += 1;
      } catch {
        failedRecords += 1;
      }
    }

    if (apply) {
      for (const oldKey of keysToDelete) {
        if (s3) {
          for (const bucket of Array.from(new Set([bucketName, privateBucketName].filter(Boolean)))) {
            try {
              await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: oldKey }));
              deletedOldObjects += 1;
            } catch {
              // ignore
            }
          }
        }
        const localOld = path.resolve('public/uploads', oldKey);
        if (localOld.startsWith(path.resolve('public/uploads') + path.sep) && fs.existsSync(localOld)) {
          fs.unlinkSync(localOld);
          deletedOldObjects += 1;
        }
      }

      // Sweep remaining unreferenced objects in legacy public prefixes receipts/ and chatbot-media/
      if (s3) {
        for (const prefix of ['receipts/', 'chatbot-media/']) {
          let token: string | undefined;
          do {
            const listRes = await s3.send(
              new ListObjectsV2Command({ Bucket: bucketName, Prefix: prefix, ContinuationToken: token })
            );
            for (const obj of listRes.Contents || []) {
              if (!obj.Key || obj.Key.endsWith('/')) continue;
              if (!keysToDelete.has(obj.Key)) {
                await s3.send(new DeleteObjectCommand({ Bucket: bucketName, Key: obj.Key })).catch(() => {});
                deletedOldObjects += 1;
                console.log(`[Legacy Migration] Eliminado objeto legado huérfano: ${redactStorageKeyForLog(obj.Key)}`);
              }
            }
            token = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
          } while (token);
        }
      }
    }

    console.log('\n--- RESUMEN MIGRACIÓN DE MEDIOS LEGADOS ---');
    console.log(`Modo                    : ${apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`${apply ? 'Registros migrados' : 'Registros elegibles'}    : ${migratedRecords}`);
    console.log(`Fallidos (sin borrar)   : ${failedRecords}`);
    console.log(`Objetos públicos borrado: ${deletedOldObjects}`);
  } finally {
    await prisma.$disconnect();
  }
}

runLegacyMigration().catch((err) => {
  console.error('[Legacy Migration FATAL]', err?.message || err);
  process.exit(1);
});
