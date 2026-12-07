import express from 'express';
import multer from 'multer';
import type { PrismaClient } from '@prisma/client';
import {
  MAX_FAQ_PDF_BYTES,
  SlidingWindowRateLimiter,
  StorageValidationError,
  decryptPrivatePayload,
  normalizeAllowedUploadFolder,
  parseHttpByteRange,
  redactStorageKeyForLog,
} from '../../privateMediaCrypto';
import {
  canUserAccessPrivateMedia,
  deleteUnreferencedMediaUrls,
  getMediaStorageStatus,
  inferMimeFromExtension,
  isAssetOwnedByOtherUser,
  isPrivateStorageKey,
  localPublicCatalogDir,
  localPublicDesignDir,
  localPublicFaqMediaDir,
  localPublicProductsDir,
  normalizeStorageKey,
  readPrivateObjectFromStorage,
  uploadToStorage,
} from './mediaR2Service';
import {
  privateMediaQuerySchema,
  r2DeleteRequestSchema,
  r2UploadRequestSchema,
} from './mediaR2Schemas';

export interface MediaR2RouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: express.Request, res: express.Response) => Promise<any>;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FAQ_PDF_BYTES },
});

function handleSingleUploadMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  upload.single('file')(req, res, (err: any) => {
    if (err) {
      if (err?.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          error: 'El archivo supera el límite máximo permitido.',
        });
      }
      return res.status(400).json({
        success: false,
        error: err?.message || 'Error procesando archivo adjunto',
      });
    }
    next();
  });
}

const privateMediaIpRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 180,
});
const privateMediaUserRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxHits: 120,
});

export function createMediaR2Router(deps: MediaR2RouterDeps) {
  const router = express.Router();
  const { prisma, getVerifiedAuth } = deps;

  const staticUploadOpts = { maxAge: '365d', immutable: true };
  router.use('/uploads/products', express.static(localPublicProductsDir, staticUploadOpts));
  router.use('/uploads/design', express.static(localPublicDesignDir, staticUploadOpts));
  router.use('/uploads/catalog', express.static(localPublicCatalogDir, staticUploadOpts));
  router.use('/uploads/faq-media', express.static(localPublicFaqMediaDir, staticUploadOpts));
  router.use('/uploads', (_req, res) => {
    return res.status(403).json({ success: false, error: 'Acceso denegado' });
  });

  router.post('/api/r2/upload', handleSingleUploadMiddleware, async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }

      const parsedBody = r2UploadRequestSchema.safeParse(req.body || {});
      const bodyData = parsedBody.success ? parsedBody.data : (req.body || {});

      const file = req.file;
      const folder = normalizeAllowedUploadFolder(bodyData.folder ?? 'products');
      const oldUrl = bodyData.oldUrl || bodyData.previousUrl || '';

      if (
        oldUrl &&
        !auth.isAdmin &&
        (await isAssetOwnedByOtherUser(prisma, auth.user.id, oldUrl, {
          dbUserId: auth.dbUser?.id,
          userEmail: auth.dbUser?.email || auth.user?.email,
        }))
      ) {
        return res
          .status(403)
          .json({ success: false, error: 'Acceso denegado sobre el archivo anterior' });
      }

      if (!file && !bodyData.base64) {
        return res.status(400).json({ success: false, error: 'No se envió archivo para subir' });
      }

      let buffer: Buffer;
      let mimeType = file?.mimetype || '';
      let originalName = file?.originalname || '';

      if (file) {
        buffer = file.buffer;
      } else {
        const base64Data = String(bodyData.base64 || '');
        const matches = base64Data.match(
          /^data:([A-Za-z0-9_.+-]+\/[A-Za-z0-9_.+-]+);base64,(.+)$/
        );
        if (matches && matches.length === 3) {
          mimeType = matches[1];
          buffer = Buffer.from(matches[2], 'base64');
        } else {
          buffer = Buffer.from(base64Data, 'base64');
        }
        originalName = String(bodyData.name || '');
      }

      const result = await uploadToStorage(prisma, buffer, originalName, mimeType, folder, oldUrl, {
        ownerUserId: auth.user.id,
      });
      return res.json(result);
    } catch (err: any) {
      if (err instanceof StorageValidationError) {
        return res.status(err.statusCode).json({ success: false, error: err.message });
      }
      console.error('Error al subir a R2:', err?.message || err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al procesar el archivo' });
    }
  });

  router.get('/api/media/private', async (req, res) => {
    const clientIp =
      (String(req.headers['x-forwarded-for'] || '').split(',')[0] || '').trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const ipLimit = await privateMediaIpRateLimiter.checkAsync(`ip:${clientIp}`);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error:
          'Demasiadas solicitudes de medios privados desde esta IP. Intenta nuevamente en unos segundos.',
      });
    }

    let redactedKey = '<unknown>';
    try {
      const parsedQuery = privateMediaQuerySchema.safeParse({
        key: typeof req.query.key === 'string' ? req.query.key : '',
      });
      const key = normalizeStorageKey(parsedQuery.success ? parsedQuery.data.key : '');
      if (!key || !isPrivateStorageKey(key)) {
        return res.status(400).json({ success: false, error: 'Recurso privado inválido' });
      }
      redactedKey = redactStorageKeyForLog(key);

      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }

      const userLimit = await privateMediaUserRateLimiter.checkAsync(`user:${auth.user.id}`);
      if (!userLimit.allowed) {
        res.setHeader('Retry-After', String(userLimit.retryAfterSeconds));
        return res.status(429).json({
          success: false,
          error: 'Límite temporal de descargas privadas alcanzado para tu cuenta.',
        });
      }

      const stored = await readPrivateObjectFromStorage(key);
      if (!stored || stored.raw.length === 0) {
        return res.status(404).json({ success: false, error: 'Archivo no encontrado' });
      }

      const { meta, data } = decryptPrivatePayload(stored.raw);
      const allowed = await canUserAccessPrivateMedia(prisma, auth, key, meta);
      if (!allowed) {
        return res
          .status(403)
          .json({ success: false, error: 'Acceso denegado a este recurso privado' });
      }

      const mimeType =
        meta.mimeType ||
        (stored.s3ContentType && stored.s3ContentType !== 'application/octet-stream'
          ? stored.s3ContentType
          : inferMimeFromExtension(key));

      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', mimeType);

      const total = data.length;
      const parsedRange = parseHttpByteRange(req.headers.range, total);
      if (parsedRange.kind === 'unsatisfiable') {
        res.setHeader('Content-Range', `bytes */${total}`);
        return res.status(416).json({ success: false, error: 'Rango solicitado no satisfacible' });
      }
      if (parsedRange.kind === 'partial') {
        const chunk = data.subarray(parsedRange.start, parsedRange.end + 1);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${parsedRange.start}-${parsedRange.end}/${total}`);
        res.setHeader('Content-Length', String(chunk.length));
        return res.end(chunk);
      }

      res.setHeader('Content-Length', String(total));
      return res.status(200).end(data);
    } catch (err: any) {
      if (err instanceof StorageValidationError) {
        return res.status(err.statusCode).json({ success: false, error: err.message });
      }
      console.error(`[PrivateMedia] Error sirviendo ${redactedKey}:`, err?.message || 'error interno');
      return res.status(500).json({ success: false, error: 'Error cargando recurso privado' });
    }
  });

  router.post('/api/r2/delete', async (req, res) => {
    try {
      const auth = await getVerifiedAuth(req, res);
      if (!auth.authenticated || !auth.user) {
        return res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      }

      const parsed = r2DeleteRequestSchema.safeParse(req.body || {});
      const target = parsed.success ? parsed.data.url || parsed.data.key : req.body?.url || req.body?.key;
      if (!target) {
        return res.json({ success: true, deleted: false });
      }

      if (
        !auth.isAdmin &&
        (await isAssetOwnedByOtherUser(prisma, auth.user.id, target, {
          dbUserId: auth.dbUser?.id,
          userEmail: auth.dbUser?.email || auth.user?.email,
        }))
      ) {
        return res.status(403).json({
          success: false,
          error: 'Acceso denegado: no puedes eliminar recursos de otra tienda',
        });
      }

      const deletedCount = await deleteUnreferencedMediaUrls(prisma, [target]).catch(() => 0);
      return res.json({ success: true, deleted: deletedCount > 0 });
    } catch (err: any) {
      console.error('Error al eliminar de R2:', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al eliminar la imagen' });
    }
  });

  router.get('/api/r2/status', (_req, res) => {
    res.json(getMediaStorageStatus());
  });

  return router;
}
