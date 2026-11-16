import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import {
  MIN_PRIVATE_MEDIA_SECRET_LENGTH,
  decryptPrivatePayload,
  encryptPrivatePayload,
  inspectPrivateEnvelope,
  parseKeyVersion,
  redactStorageKeyForLog,
} from '../server/privateMediaCrypto';

dotenv.config();

interface ObjectTask {
  source: 'r2' | 'local';
  bucket?: string;
  key: string;
  localPath?: string;
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function streamToBuffer(body: any): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (typeof body.transformToByteArray === 'function') {
    return Buffer.from(await body.transformToByteArray());
  }
  const chunks: Buffer[] = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function getBatchSizeArg(): number {
  const arg = process.argv.find((a) => a.startsWith('--batch-size='));
  if (!arg) return 20;
  const val = Number.parseInt(arg.split('=')[1] || '', 10);
  if (!Number.isFinite(val) || val < 1) return 20;
  return Math.min(val, 100);
}

function buildLegacyFallbackSecrets(): string[] {
  const extraRaw = String(process.env.PRIVATE_MEDIA_LEGACY_SEEDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(
    new Set(
      [
        process.env.R2_SECRET_ACCESS_KEY,
        process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
        process.env.EVOLUTION_GO_WEBHOOK_SECRET,
        process.env.DATABASE_URL,
        'lidini-private-media-dev-key',
        ...extraRaw,
      ]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
    )
  );
}

async function runReencryption(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const batchSize = getBatchSizeArg();
  const targetSecret = String(process.env.PRIVATE_MEDIA_SECRET || '').trim();
  const previousSecret = String(process.env.PRIVATE_MEDIA_SECRET_PREVIOUS || '').trim() || undefined;
  const targetVersion = parseKeyVersion(process.env.PRIVATE_MEDIA_KEY_VERSION);

  if (!targetSecret || targetSecret.length < MIN_PRIVATE_MEDIA_SECRET_LENGTH) {
    console.error(
      `[Re-encrypt ABORTED] PRIVATE_MEDIA_SECRET debe tener al menos ${MIN_PRIVATE_MEDIA_SECRET_LENGTH} caracteres antes de ejecutar este script.`
    );
    process.exit(1);
  }

  const legacySecrets = buildLegacyFallbackSecrets();

  const accountId = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_R2_ACCOUNT_ID || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '';
  const bucketName = process.env.R2_BUCKET_NAME || process.env.CLOUDFLARE_R2_BUCKET || 'lidini';
  const privateBucketName = process.env.R2_PRIVATE_BUCKET_NAME || process.env.CLOUDFLARE_R2_PRIVATE_BUCKET || '';

  const s3Configured = Boolean(accountId && accessKeyId && secretAccessKey);
  const s3 = s3Configured
    ? new S3Client({
        region: 'auto',
        endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId, secretAccessKey },
      })
    : null;

  const tasks: ObjectTask[] = [];
  const seenBucketKeys = new Set<string>();

  if (s3) {
    const candidateBuckets = Array.from(new Set([privateBucketName, bucketName].filter(Boolean)));
    for (const bucket of candidateBuckets) {
      let continuationToken: string | undefined;
      do {
        const listRes = await s3.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: 'private/',
            ContinuationToken: continuationToken,
          })
        );
        for (const obj of listRes.Contents || []) {
          if (!obj.Key || obj.Key.endsWith('/')) continue;
          const uid = `${bucket}:${obj.Key}`;
          if (!seenBucketKeys.has(uid)) {
            seenBucketKeys.add(uid);
            tasks.push({ source: 'r2', bucket, key: obj.Key });
          }
        }
        continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
      } while (continuationToken);
    }
  }

  const localPrivateDir = path.resolve('private_uploads', 'private');
  if (fs.existsSync(localPrivateDir)) {
    const basePrivateUploads = path.resolve('private_uploads');
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile()) {
          const relKey = path.relative(basePrivateUploads, fullPath).split(path.sep).join('/');
          tasks.push({ source: 'local', key: relKey, localPath: fullPath });
        }
      }
    };
    walk(localPrivateDir);
  }

  console.log(
    `[PrivateMedia Re-encrypt] Modo: ${apply ? 'APPLY (escritura activa)' : 'DRY-RUN (solo simulación)'} | Objetos bajo private/: ${tasks.length} | Batch: ${batchSize} | KeyVersion destino: v${targetVersion}`
  );

  let alreadyUpToDate = 0;
  let reencrypted = 0;
  let failed = 0;
  const failedReports: Array<{ location: string; reason: string }> = [];

  // Strict isolated env for verifying new-key-only decryption before overwriting
  const strictVerifyEnv: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    PRIVATE_MEDIA_SECRET: targetSecret,
    PRIVATE_MEDIA_KEY_VERSION: String(targetVersion),
  };

  // Multi-key env for reading current + previous + legacy keys
  const multiDecryptEnv: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    PRIVATE_MEDIA_SECRET: targetSecret,
    ...(previousSecret ? { PRIVATE_MEDIA_SECRET_PREVIOUS: previousSecret } : {}),
    PRIVATE_MEDIA_KEY_VERSION: String(targetVersion),
  };

  for (let i = 0; i < tasks.length; i += batchSize) {
    const batch = tasks.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (task) => {
        const safeLabel = `${task.source === 'r2' ? `r2:${task.bucket}` : 'local'}/${redactStorageKeyForLog(task.key)}`;
        try {
          let raw: Buffer;
          if (task.source === 'r2' && s3 && task.bucket) {
            const getRes = await s3.send(new GetObjectCommand({ Bucket: task.bucket, Key: task.key }));
            raw = await streamToBuffer(getRes.Body);
          } else if (task.localPath) {
            raw = fs.readFileSync(task.localPath);
          } else {
            return;
          }

          const envInfo = inspectPrivateEnvelope(raw);
          if (envInfo.format === 'ldnp2' && envInfo.keyVersion === targetVersion) {
            try {
              const strictCheck = decryptPrivatePayload(raw, { env: strictVerifyEnv });
              if (!strictCheck.usedPreviousOrLegacyKey) {
                alreadyUpToDate += 1;
                return;
              }
            } catch {
              // Cannot decrypt with current active key — fall through to try previous/legacy keys
            }
          }

          const decrypted = decryptPrivatePayload(raw, {
            env: multiDecryptEnv,
            extraLegacySecrets: legacySecrets,
          });
          const originalChecksum = sha256Hex(decrypted.data);

          const reencryptedBuf = encryptPrivatePayload(decrypted.data, decrypted.meta, {
            secretOverride: targetSecret,
            keyVersionOverride: targetVersion,
          });

          // Mandatory checksum round-trip check with active secret ONLY before overwriting
          const verified = decryptPrivatePayload(reencryptedBuf, { env: strictVerifyEnv });
          const verifiedChecksum = sha256Hex(verified.data);
          if (
            verifiedChecksum !== originalChecksum ||
            JSON.stringify(verified.meta) !== JSON.stringify(decrypted.meta)
          ) {
            throw new Error('Fallo de verificación de checksum tras re-cifrado en memoria');
          }

          if (apply) {
            if (task.source === 'r2' && s3 && task.bucket) {
              await s3.send(
                new PutObjectCommand({
                  Bucket: task.bucket,
                  Key: task.key,
                  Body: reencryptedBuf,
                  ContentType: 'application/octet-stream',
                  ContentDisposition: 'attachment',
                })
              );
            } else if (task.localPath) {
              fs.writeFileSync(task.localPath, reencryptedBuf);
            }
          }

          reencrypted += 1;
        } catch (err: any) {
          failed += 1;
          // Never delete objects that fail decryption; report safely without content or secrets
          failedReports.push({
            location: safeLabel,
            reason: err?.message || 'Error desconocido al descifrar',
          });
        }
      })
    );
  }

  console.log('\n--- RESUMEN DE RE-CIFRADO ---');
  console.log(`Total analizados       : ${tasks.length}`);
  console.log(`Ya actualizados (skip) : ${alreadyUpToDate}`);
  console.log(`${apply ? 'Re-cifrados en storage' : 'Elegibles re-cifrado  '} : ${reencrypted}`);
  console.log(`Fallidos (sin borrar)  : ${failed}`);

  if (failedReports.length > 0) {
    console.warn('\nObjetos que NO pudieron descifrarse (conservados intactos):');
    for (const f of failedReports) {
      console.warn(`  - ${f.location}: ${f.reason}`);
    }
    process.exitCode = 1;
  }
}

runReencryption().catch((err) => {
  console.error('[PrivateMedia Re-encrypt FATAL]', err?.message || err);
  process.exit(1);
});
