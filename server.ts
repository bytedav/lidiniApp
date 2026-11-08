import express from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import multer from 'multer';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

dotenv.config();

const app = express();
const port = 3000;

// Body parsers
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Local storage directory for fallback
const localUploadsDir = path.resolve('public/uploads');
if (!fs.existsSync(localUploadsDir)) {
  fs.mkdirSync(localUploadsDir, { recursive: true });
}
app.use('/uploads', express.static(localUploadsDir));

// Cloudflare R2 Configuration
const r2AccountId = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_R2_ACCOUNT_ID || '';
const r2AccessKeyId = process.env.R2_ACCESS_KEY_ID || process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '';
const r2SecretAccessKey = process.env.R2_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '';
const r2BucketName = process.env.R2_BUCKET_NAME || process.env.CLOUDFLARE_R2_BUCKET || 'lidini-storage';
const r2PublicUrl = (process.env.R2_PUBLIC_URL || process.env.CLOUDFLARE_R2_PUBLIC_URL || '').replace(/\/+$/, '');

const isR2Configured = Boolean(r2AccountId && r2AccessKeyId && r2SecretAccessKey);

let s3Client: S3Client | null = null;
if (isR2Configured) {
  s3Client = new S3Client({
    region: 'auto',
    endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: r2AccessKeyId,
      secretAccessKey: r2SecretAccessKey,
    },
  });
  console.log(`[Cloudflare R2] Connected to bucket "${r2BucketName}" on account "${r2AccountId}".`);
} else {
  console.log('[Storage] Cloudflare R2 credentials not detected in .env; using fast local fallback in /public/uploads/.');
}

/**
 * Extracts storage key from a URL or key string
 */
function extractStorageKey(urlOrKey: string): string | null {
  if (!urlOrKey || typeof urlOrKey !== 'string') return null;
  const clean = urlOrKey.trim();
  if (clean.startsWith('data:') || clean.startsWith('blob:')) return null;

  try {
    if (clean.startsWith('/uploads/')) {
      return clean.replace(/^\/uploads\//, '');
    }
    if (clean.includes('/uploads/')) {
      const idx = clean.indexOf('/uploads/');
      return clean.substring(idx + 9);
    }

    if (clean.startsWith('http://') || clean.startsWith('https://')) {
      const parsed = new URL(clean);
      const pathname = parsed.pathname.replace(/^\/+/, '');
      // If path starts with bucket name, strip it
      if (r2BucketName && pathname.startsWith(r2BucketName + '/')) {
        return pathname.substring(r2BucketName.length + 1);
      }
      return pathname;
    }

    return clean;
  } catch {
    return clean;
  }
}

/**
 * Deletes an object from Cloudflare R2 or local fallback storage
 */
async function deleteFromStorage(urlOrKey: string): Promise<boolean> {
  const key = extractStorageKey(urlOrKey);
  if (!key) return false;

  let deleted = false;

  // 1. Delete from Cloudflare R2 if configured
  if (s3Client) {
    try {
      await s3Client.send(
        new DeleteObjectCommand({
          Bucket: r2BucketName,
          Key: key,
        })
      );
      console.log(`[Cloudflare R2] Deleted object: ${key}`);
      deleted = true;
    } catch (err) {
      console.warn(`[Cloudflare R2] Could not delete ${key}:`, err);
    }
  }

  // 2. Also check and remove from local fallback if present
  try {
    const localPath = path.join(localUploadsDir, key);
    if (fs.existsSync(localPath)) {
      fs.unlinkSync(localPath);
      console.log(`[LocalStorage] Cleaned up replaced local file: ${localPath}`);
      deleted = true;
    }
  } catch (err) {
    console.warn(`[LocalStorage] Could not delete local file ${key}:`, err);
  }

  return deleted;
}

/**
 * Uploads an image buffer to Cloudflare R2 or local fallback
 */
async function uploadToStorage(
  buffer: Buffer,
  originalName: string,
  mimeType: string,
  folder: string,
  oldUrl?: string
): Promise<{ success: boolean; url: string; key: string; storage: string }> {
  // If an old image exists, delete it first to prevent orphans / residuals
  if (oldUrl) {
    await deleteFromStorage(oldUrl);
  }

  // Generate clean, collision-free key
  const ext = path.extname(originalName) || (mimeType.includes('jpeg') ? '.jpg' : mimeType.includes('png') ? '.png' : '.webp');
  const cleanFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '') || 'general';
  const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}${ext}`;
  const key = `${cleanFolder}/${fileName}`;

  // 1. Upload to Cloudflare R2 if configured
  if (s3Client) {
    await s3Client.send(
      new PutObjectCommand({
        Bucket: r2BucketName,
        Key: key,
        Body: buffer,
        ContentType: mimeType,
      })
    );

    let publicUrl = '';
    if (r2PublicUrl) {
      publicUrl = `${r2PublicUrl}/${key}`;
    } else {
      publicUrl = `https://${r2BucketName}.${r2AccountId}.r2.cloudflarestorage.com/${key}`;
    }

    console.log(`[Cloudflare R2] Uploaded: ${key} -> ${publicUrl}`);
    return { success: true, url: publicUrl, key, storage: 'cloudflare-r2' };
  }

  // 2. Fallback to local storage
  const localTarget = path.join(localUploadsDir, key);
  fs.mkdirSync(path.dirname(localTarget), { recursive: true });
  fs.writeFileSync(localTarget, buffer);

  const localUrl = `/uploads/${key}`;
  console.log(`[LocalStorage] Saved local fallback: ${key} -> ${localUrl}`);
  return { success: true, url: localUrl, key, storage: 'local-fallback' };
}

// Multer memory storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 }, // 30 MB max
});

// API Routes
app.post('/api/r2/upload', upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    const folder = req.body.folder || 'products';
    const oldUrl = req.body.oldUrl || req.body.previousUrl || '';

    if (!file && !req.body.base64) {
      return res.status(400).json({ success: false, error: 'No se envió archivo de imagen' });
    }

    let buffer: Buffer;
    let mimeType = file?.mimetype || 'image/png';
    let originalName = file?.originalname || 'image.png';

    if (file) {
      buffer = file.buffer;
    } else {
      const base64Data = req.body.base64;
      const matches = base64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        mimeType = matches[1];
        buffer = Buffer.from(matches[2], 'base64');
      } else {
        buffer = Buffer.from(base64Data, 'base64');
      }
      originalName = req.body.name || `image-${Date.now()}.png`;
    }

    const result = await uploadToStorage(buffer, originalName, mimeType, folder, oldUrl);
    return res.json(result);
  } catch (err: any) {
    console.error('Error al subir a R2:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al procesar la imagen' });
  }
});

app.post('/api/r2/delete', async (req, res) => {
  try {
    const { url, key } = req.body;
    const target = url || key;
    if (!target) {
      return res.json({ success: true, deleted: false });
    }
    const deleted = await deleteFromStorage(target);
    return res.json({ success: true, deleted });
  } catch (err: any) {
    console.error('Error al eliminar de R2:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar la imagen' });
  }
});

app.get('/api/r2/status', (_req, res) => {
  res.json({
    configured: isR2Configured,
    bucket: r2BucketName,
    publicUrl: r2PublicUrl || null,
    storageType: isR2Configured ? 'cloudflare-r2' : 'local-fallback',
  });
});

// Vite Middleware & SPA serving
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve('dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Lidini app and R2 storage API running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Error iniciando el servidor:', err);
  process.exit(1);
});
