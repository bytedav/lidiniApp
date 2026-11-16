import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';
import {
  extractOwnedStorageKey,
  runDatabaseOrphansAudit,
  runR2AndMediaAudit,
} from '../server/maintenanceAudit';

dotenv.config();

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const execute = args.includes('--execute');
  const r2Only = args.includes('--r2-only');
  const dbOnly = args.includes('--db-only');
  const jsonOutput = args.includes('--json');
  const checkExternalUrls = args.includes('--check-external');
  const cleanSoftDeletedStores = !args.includes('--keep-soft-deleted');
  const cleanOrphanUsers = !args.includes('--keep-orphan-users');
  const graceArg = args.find((a) => a.startsWith('--grace-minutes='));
  const graceMinutes = graceArg ? Math.max(0, Number(graceArg.split('=')[1]) || 0) : 15;

  const accountId = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_R2_ACCOUNT_ID || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '';
  const bucketName = process.env.R2_BUCKET_NAME || process.env.CLOUDFLARE_R2_BUCKET || 'lidini';
  const privateBucketName = process.env.R2_PRIVATE_BUCKET_NAME || process.env.CLOUDFLARE_R2_PRIVATE_BUCKET || '';
  const publicUrl = (process.env.R2_PUBLIC_URL || process.env.CLOUDFLARE_R2_PUBLIC_URL || '').replace(/\/+$/, '');
  const isR2Configured = Boolean(accountId && accessKeyId && secretAccessKey);

  const r2Config = {
    bucketName,
    privateBucketName,
    publicUrl,
    isConfigured: isR2Configured,
  };

  const s3 = isR2Configured
    ? new S3Client({
        region: 'auto',
        endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId, secretAccessKey },
      })
    : null;

  const localUploadsDir = path.resolve('public/uploads');
  const privateUploadsDir = path.resolve('private_uploads');

  const prisma = new PrismaClient();
  try {
    const deleteStorageUrl = async (urlOrKey: string): Promise<boolean> => {
      const key = extractOwnedStorageKey(urlOrKey, r2Config);
      if (!key) return false;
      let deleted = false;
      if (s3) {
        const buckets = Array.from(new Set([privateBucketName, bucketName].filter(Boolean)));
        for (const bucket of buckets) {
          try {
            await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
            deleted = true;
          } catch {
            // continue
          }
        }
      }
      for (const baseDir of [privateUploadsDir, localUploadsDir]) {
        const fullPath = path.resolve(baseDir, key);
        if (fullPath.startsWith(baseDir + path.sep) && fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
          deleted = true;
        }
      }
      return deleted;
    };

    const output: Record<string, any> = {
      mode: execute ? 'EXECUTED' : 'DRY_RUN',
    };

    // Run DB orphan audit FIRST when running both, so purged orphan stores/products release their R2 photos cleanly
    if (!r2Only) {
      output.dbOrphansAudit = await runDatabaseOrphansAudit(
        {
          prisma,
          deleteStorageUrl,
        },
        {
          dryRun: !execute,
          cleanSoftDeletedStores,
          cleanOrphanUsers,
          cleanAuthOrphanUsers: cleanOrphanUsers,
        }
      );
    }

    if (!dbOnly) {
      output.r2AndMediaAudit = await runR2AndMediaAudit(
        {
          prisma,
          s3,
          r2Config,
          localUploadsDir,
          privateUploadsDir,
        },
        {
          dryRun: !execute,
          graceMinutes,
          checkExternalUrls,
        }
      );
    }

    if (jsonOutput) {
      console.log(JSON.stringify(output, null, 2));
      return;
    }

    console.log(`=== AUDITORÍA R2 Y BASE DE DATOS (${output.mode}) ===`);
    if (output.dbOrphansAudit) {
      const db = output.dbOrphansAudit;
      console.log('\n[BD Huérfanos (excluye tablas de configuración)]');
      console.log(`  Tablas protegidas       : ${db.protectedConfigurationTables.join(', ')}`);
      console.log(`  Filas huérfanas         : ${db.counts.totalOrphanRows}`);
      console.log(`  FKs rotas reparables    : ${db.counts.totalBrokenFkFixes}`);
      console.log(`  Tiendas en papelera     : ${db.counts.softDeletedStores}`);
      console.log(`  Usuarios 'user' huérf.  : ${db.counts.orphanPublicUsers} (auth: ${db.counts.orphanAuthUsers})`);
      if (execute) {
        console.log(`  -> Eliminadas: ${db.executed.rowsDeleted} filas | FKs reparadas: ${db.executed.fkPointersRepaired} | Media borrada: ${db.executed.storageMediaDeleted}`);
      }
    }

    if (output.r2AndMediaAudit) {
      const r2 = output.r2AndMediaAudit;
      console.log('\n[R2 y Referencias de Fotos]');
      console.log(`  R2 configurado          : ${r2.r2Configured}`);
      console.log(`  Objetos R2 escaneados   : ${r2.summary.r2ObjectsScanned}`);
      console.log(`  Objetos R2 huérfanos    : ${r2.summary.r2OrphanObjectsFound} (recientes en gracia: ${r2.summary.r2SkippedRecentGrace})`);
      console.log(`  Objetos R2 rotos        : ${r2.summary.r2BrokenObjectsFound}`);
      console.log(`  Archivos locales huérf. : ${r2.summary.localOrphanFilesFound} (rotos: ${r2.summary.localBrokenFilesFound})`);
      console.log(`  Refs rotas en BD        : ${r2.summary.dbBrokenRefsFound} (duplicadas productos: ${r2.summary.dbDuplicateImagesFound})`);
      if (execute) {
        console.log(`  -> R2 borrados: ${r2.summary.r2ObjectsDeleted} | Locales borrados: ${r2.summary.localFilesDeleted} | Registros BD limpiados: ${r2.summary.dbRecordsCleaned}`);
      }
    }

    if (!execute) {
      console.log('\nModo simulación (DRY_RUN). Usa --execute para aplicar la limpieza.');
    }
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

main().catch((err) => {
  console.error('[Audit R2 & Orphans ERROR]', err?.message || err);
  process.exit(1);
});
