import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import {
  inspectPrivateEnvelope,
  isValidPrivateMediaUrl,
  redactStorageKeyForLog,
} from '../server/privateMediaCrypto';

dotenv.config();

async function runAudit(): Promise<void> {
  const jsonOutput = process.argv.includes('--json');

  const accountId = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_R2_ACCOUNT_ID || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '';
  const bucketName = process.env.R2_BUCKET_NAME || process.env.CLOUDFLARE_R2_BUCKET || 'lidini';
  const privateBucketName = process.env.R2_PRIVATE_BUCKET_NAME || process.env.CLOUDFLARE_R2_PRIVATE_BUCKET || '';

  const report = {
    mode: 'READ_ONLY_AUDIT',
    database: {
      connected: Boolean(process.env.DATABASE_URL),
      nonPrivateBalanceTransactions: [] as Array<{ id: string; sample: string }>,
      nonPrivatePaymentRequests: [] as Array<{ id: string; sample: string }>,
      nonPrivateChatbotMessages: [] as Array<{ id: string; sample: string }>,
      receiptsPointingToChatbotMedia: [] as Array<{ table: string; id: string }>,
    },
    r2: {
      configured: Boolean(accountId && accessKeyId && secretAccessKey),
      bucketsScanned: [] as string[],
      objectsOutsideAllowedPrefixes: [] as Array<{ bucket: string; key: string }>,
      privateEnvelopeBreakdown: {
        total: 0,
        ldnp2: 0,
        ldnp1: 0,
        plaintext: 0,
      },
    },
  };

  if (process.env.DATABASE_URL) {
    const prisma = new PrismaClient();
    try {
      const [txs, payReqs, chatMsgs] = await Promise.all([
        prisma.balanceTransaction.findMany({
          where: { receiptUrl: { not: null } },
          select: { id: true, receiptUrl: true },
        }),
        prisma.chatbotPaymentRequest.findMany({
          where: { receiptUrl: { not: null } },
          select: { id: true, receiptUrl: true },
        }),
        prisma.chatbotMessage.findMany({
          where: { mediaUrl: { not: null } },
          select: { id: true, mediaUrl: true },
        }),
      ]);

      for (const tx of txs) {
        const u = String(tx.receiptUrl || '').trim();
        if (!u) continue;
        if (!isValidPrivateMediaUrl(u)) {
          report.database.nonPrivateBalanceTransactions.push({
            id: tx.id,
            sample: redactStorageKeyForLog(u),
          });
        } else if (u.includes('chatbot-media')) {
          report.database.receiptsPointingToChatbotMedia.push({
            table: 'balance_transactions',
            id: tx.id,
          });
        }
      }

      for (const pr of payReqs) {
        const u = String(pr.receiptUrl || '').trim();
        if (!u) continue;
        if (!isValidPrivateMediaUrl(u)) {
          report.database.nonPrivatePaymentRequests.push({
            id: pr.id,
            sample: redactStorageKeyForLog(u),
          });
        } else if (u.includes('chatbot-media')) {
          report.database.receiptsPointingToChatbotMedia.push({
            table: 'chatbot_payment_requests',
            id: pr.id,
          });
        }
      }

      for (const msg of chatMsgs) {
        const u = String(msg.mediaUrl || '').trim();
        if (!u || u.startsWith('data:') || u.startsWith('blob:')) continue;
        if (!isValidPrivateMediaUrl(u)) {
          report.database.nonPrivateChatbotMessages.push({
            id: msg.id,
            sample: redactStorageKeyForLog(u),
          });
        }
      }
    } finally {
      await prisma.$disconnect();
    }
  }

  if (report.r2.configured) {
    const s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });

    const buckets = Array.from(new Set([bucketName, privateBucketName].filter(Boolean)));
    for (const bucket of buckets) {
      report.r2.bucketsScanned.push(bucket);
      let continuationToken: string | undefined;
      do {
        const listRes = await s3.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            ContinuationToken: continuationToken,
          })
        );
        for (const obj of listRes.Contents || []) {
          const key = obj.Key;
          if (!key || key.endsWith('/')) continue;
          const isAllowed =
            key.startsWith('products/') ||
            key.startsWith('design/') ||
            key.startsWith('private/');
          if (!isAllowed) {
            report.r2.objectsOutsideAllowedPrefixes.push({
              bucket,
              key: redactStorageKeyForLog(key),
            });
          } else if (key.startsWith('private/')) {
            report.r2.privateEnvelopeBreakdown.total += 1;
            try {
              const headBytesRes = await s3.send(
                new GetObjectCommand({
                  Bucket: bucket,
                  Key: key,
                  Range: 'bytes=0-63',
                })
              );
              const chunks: Buffer[] = [];
              if (headBytesRes.Body) {
                for await (const c of headBytesRes.Body as any) {
                  chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
                }
              }
              const headBuf = Buffer.concat(chunks);
              const info = inspectPrivateEnvelope(headBuf);
              report.r2.privateEnvelopeBreakdown[info.format] += 1;
            } catch {
              // ignore range inspection errors on tiny objects
            }
          }
        }
        continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
      } while (continuationToken);
    }
  }

  if (jsonOutput) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log('=== AUDITORÍA DE MEDIOS PRIVADOS (SOLO LECTURA) ===');
  console.log(`DB Conectada                             : ${report.database.connected}`);
  console.log(`balance_transactions fuera de /private   : ${report.database.nonPrivateBalanceTransactions.length}`);
  console.log(`chatbot_payment_requests fuera /private  : ${report.database.nonPrivatePaymentRequests.length}`);
  console.log(`chatbot_messages fuera de /private       : ${report.database.nonPrivateChatbotMessages.length}`);
  console.log(`Comprobantes aún apuntando a chatbotMedia: ${report.database.receiptsPointingToChatbotMedia.length}`);
  console.log(`R2 Configurado                           : ${report.r2.configured}`);
  console.log(`Objetos R2 fuera de products/design/priv : ${report.r2.objectsOutsideAllowedPrefixes.length}`);
  console.log(
    `Objetos R2 bajo private/                 : total=${report.r2.privateEnvelopeBreakdown.total}, LDNP2=${report.r2.privateEnvelopeBreakdown.ldnp2}, LDNP1=${report.r2.privateEnvelopeBreakdown.ldnp1}, plaintext=${report.r2.privateEnvelopeBreakdown.plaintext}`
  );

  if (report.database.nonPrivateBalanceTransactions.length > 0) {
    console.log('\n[DB] balance_transactions con URL no privada:', report.database.nonPrivateBalanceTransactions);
  }
  if (report.database.nonPrivatePaymentRequests.length > 0) {
    console.log('\n[DB] chatbot_payment_requests con URL no privada:', report.database.nonPrivatePaymentRequests);
  }
  if (report.database.nonPrivateChatbotMessages.length > 0) {
    console.log('\n[DB] chatbot_messages con URL no privada:', report.database.nonPrivateChatbotMessages);
  }
  if (report.r2.objectsOutsideAllowedPrefixes.length > 0) {
    console.log('\n[R2] Objetos fuera de carpetas permitidas:', report.r2.objectsOutsideAllowedPrefixes);
  }
}

runAudit().catch((err) => {
  console.error('[Audit Private Media ERROR]', err?.message || err);
  process.exit(1);
});
