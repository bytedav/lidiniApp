import crypto from 'node:crypto';
import path from 'node:path';
import { createDistributedRateLimiter, type RateLimitBackend } from './core/distributedStore';

/**
 * Private Media Cryptography, Validation & Hardening Helpers
 * ============================================================
 *
 * Key Derivation (HKDF-SHA256, RFC 5869):
 * ---------------------------------------
 * Replaces legacy `sha256('lidini-private-v1:' + seed)` (single-pass unkeyed hash)
 * with `crypto.hkdfSync('sha256', ikm, salt, info, 32)`:
 *   - IKM  : UTF-8 bytes of `PRIVATE_MEDIA_SECRET` (or `PRIVATE_MEDIA_SECRET_PREVIOUS`)
 *   - Salt : Domain-separated fixed salt `'lidini:private-media:hkdf-salt:v2'`
 *   - Info : `'lidini:private-media:aes-256-gcm:v' + keyVersion`
 *   - Out  : 32-byte (256-bit) AES-256-GCM key bound to exact `keyVersion`
 *
 * Why HKDF-SHA256?
 *   - Domain separation between key versions (`v2`, `v3`, ...) and any other subsystem.
 *   - Extract-and-expand guarantees uniform 256-bit key material from high-entropy secrets.
 *   - Header (`'LDNP2' + keyVersion` byte) is bound as AES-GCM Additional Authenticated Data (AAD)
 *     so tampering with the version byte fails GCM authentication immediately.
 *
 * Envelope Formats:
 *   - LDNP2 (current): [5B 'LDNP2'][1B uint8 keyVersion][12B IV][16B AuthTag][Ciphertext]
 *   - LDNP1 (legacy) : [5B 'LDNP1'][12B IV][16B AuthTag][Ciphertext]
 *
 * Large File / Memory Decision:
 *   - Uploads are strictly capped at 10 MB (images/PDF) and 16 MB (audio/video).
 *   - AES-256-GCM must verify the entire payload's 16-byte AuthTag before releasing ANY plaintext
 *     bytes (streaming unauthenticated plaintext before tag verification introduces chosen-ciphertext
 *     vulnerabilities). With a 16 MB upload ceiling + per-user/IP rate limits, single-frame GCM is
 *     bounded in memory and prevents unauthenticated byte emission. Larger future limits (>16 MB)
 *     would adopt chunked AEAD (e.g. 64 KB frames with sequence numbers + final-chunk flag in AAD).
 */

export const MIN_PRIVATE_MEDIA_SECRET_LENGTH = 32;
export const DEFAULT_KEY_VERSION = 2;
export const MIN_KEY_VERSION = 1;
export const MAX_KEY_VERSION = 255;

export const PRIVATE_ENVELOPE_MAGIC_V1 = Buffer.from('LDNP1'); // 5 bytes
export const PRIVATE_ENVELOPE_MAGIC_V2 = Buffer.from('LDNP2'); // 5 bytes
const HKDF_SALT = Buffer.from('lidini:private-media:hkdf-salt:v2', 'utf8');
const DEV_ONLY_FALLBACK_SECRET = 'lidini-dev-only-private-media-secret-do-not-use-in-prod-32chars';

export const PUBLIC_STORAGE_FOLDERS = new Set(['products', 'design', 'catalog', 'faq-media']);
export const PRIVATE_STORAGE_FOLDERS = new Set(['receipts', 'chatbot-media']);
export const ALLOWED_STORAGE_FOLDERS = new Set([
  'products',
  'design',
  'catalog',
  'faq-media',
  'receipts',
  'chatbot-media',
]);

export const MAX_IMAGE_OR_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_FAQ_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_AV_MEDIA_BYTES = 16 * 1024 * 1024; // 16 MB
export const MAX_FAQ_VIDEO_BYTES = 80 * 1024 * 1024; // 80 MB
export const MAX_FAQ_PDF_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_PRIVATE_OBJECT_READ_BYTES = 20 * 1024 * 1024; // defensive read cap incl. envelope overhead

export type MediaCategory = 'image' | 'pdf' | 'audio' | 'video';

export interface PrivateMediaMeta {
  mimeType?: string;
  ownerUserId?: string;
  fileName?: string;
}

export interface PrivateMediaSecretConfig {
  activeSecret: string;
  previousSecret: string | null;
  keyVersion: number;
  isUsingDevFallback: boolean;
}

export class StorageValidationError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'StorageValidationError';
    this.statusCode = statusCode;
  }
}

let devFallbackWarned = false;

export function resetDevFallbackWarningForTests(): void {
  devFallbackWarned = false;
}

export function parseKeyVersion(rawVersion: string | undefined): number {
  if (!rawVersion || !String(rawVersion).trim()) {
    return DEFAULT_KEY_VERSION;
  }
  const parsed = Number.parseInt(String(rawVersion).trim(), 10);
  if (!Number.isInteger(parsed) || parsed < MIN_KEY_VERSION || parsed > MAX_KEY_VERSION) {
    throw new Error(
      `[PrivateMedia CRITICAL] PRIVATE_MEDIA_KEY_VERSION debe ser un entero entre ${MIN_KEY_VERSION} y ${MAX_KEY_VERSION}.`
    );
  }
  return parsed;
}

/**
 * Validates encryption key configuration with ZERO fallback to R2/Webhook/DB secrets.
 * In production (`NODE_ENV=production`), missing or short (<32 char) PRIVATE_MEDIA_SECRET throws immediately.
 */
export function resolvePrivateMediaSecretConfig(
  env: NodeJS.ProcessEnv = process.env
): PrivateMediaSecretConfig {
  const rawSecret = String(env.PRIVATE_MEDIA_SECRET || '').trim();
  const previousSecret = String(env.PRIVATE_MEDIA_SECRET_PREVIOUS || '').trim() || null;
  const keyVersion = parseKeyVersion(env.PRIVATE_MEDIA_KEY_VERSION);
  const isProd = env.NODE_ENV === 'production';

  if (!rawSecret || rawSecret.length < MIN_PRIVATE_MEDIA_SECRET_LENGTH) {
    if (isProd) {
      throw new Error(
        `[PrivateMedia CRITICAL] PRIVATE_MEDIA_SECRET es obligatorio en producción y debe tener al menos ${MIN_PRIVATE_MEDIA_SECRET_LENGTH} caracteres. Genera uno con: openssl rand -base64 48`
      );
    }
    if (!devFallbackWarned) {
      devFallbackWarned = true;
      console.warn(
        `[PrivateMedia DEV WARNING] PRIVATE_MEDIA_SECRET no está configurado o tiene menos de ${MIN_PRIVATE_MEDIA_SECRET_LENGTH} caracteres. Usando clave solo para desarrollo local; NO usar en producción.`
      );
    }
    return {
      activeSecret: DEV_ONLY_FALLBACK_SECRET,
      previousSecret,
      keyVersion,
      isUsingDevFallback: true,
    };
  }

  return {
    activeSecret: rawSecret,
    previousSecret,
    keyVersion,
    isUsingDevFallback: false,
  };
}

export function validatePrivateMediaSecretConfig(env: NodeJS.ProcessEnv = process.env): PrivateMediaSecretConfig {
  return resolvePrivateMediaSecretConfig(env);
}

/**
 * Derives a 256-bit AES-GCM key from secret material and integer keyVersion using HKDF-SHA256.
 */
export function deriveHkdfEncryptionKey(secret: string, keyVersion: number): Buffer {
  const info = Buffer.from(`lidini:private-media:aes-256-gcm:v${keyVersion}`, 'utf8');
  const keyArrayBuffer = crypto.hkdfSync(
    'sha256',
    Buffer.from(secret, 'utf8'),
    HKDF_SALT,
    info,
    32
  );
  return Buffer.from(keyArrayBuffer);
}

/**
 * Legacy v1 derivation used only when decrypting older `LDNP1` envelopes.
 */
export function deriveLegacySha256Key(seed: string): Buffer {
  return crypto.createHash('sha256').update(`lidini-private-v1:${seed}`).digest();
}

export type EnvelopeFormat = 'ldnp2' | 'ldnp1' | 'plaintext';

export function inspectPrivateEnvelope(raw: Buffer): {
  format: EnvelopeFormat;
  keyVersion: number | null;
} {
  if (
    raw.length > PRIVATE_ENVELOPE_MAGIC_V2.length + 1 + 12 + 16 + 4 &&
    raw.subarray(0, PRIVATE_ENVELOPE_MAGIC_V2.length).equals(PRIVATE_ENVELOPE_MAGIC_V2)
  ) {
    return {
      format: 'ldnp2',
      keyVersion: raw.readUInt8(PRIVATE_ENVELOPE_MAGIC_V2.length),
    };
  }
  if (
    raw.length > PRIVATE_ENVELOPE_MAGIC_V1.length + 12 + 16 + 4 &&
    raw.subarray(0, PRIVATE_ENVELOPE_MAGIC_V1.length).equals(PRIVATE_ENVELOPE_MAGIC_V1)
  ) {
    return {
      format: 'ldnp1',
      keyVersion: 1,
    };
  }
  return { format: 'plaintext', keyVersion: null };
}

function serializePrivatePlaintext(buffer: Buffer, meta: PrivateMediaMeta): Buffer {
  const metaBuf = Buffer.from(JSON.stringify(meta || {}), 'utf8');
  const metaLenBuf = Buffer.allocUnsafe(4);
  metaLenBuf.writeUInt32BE(metaBuf.length, 0);
  return Buffer.concat([metaLenBuf, metaBuf, buffer]);
}

function parsePrivatePlaintext(plaintext: Buffer): { meta: PrivateMediaMeta; data: Buffer } {
  if (plaintext.length < 4) {
    throw new Error('Payload privado descifrado inválido');
  }
  const metaLen = plaintext.readUInt32BE(0);
  if (metaLen > plaintext.length - 4) {
    throw new Error('Metadatos privados corruptos');
  }
  const metaJson = plaintext.subarray(4, 4 + metaLen).toString('utf8');
  const meta: PrivateMediaMeta = JSON.parse(metaJson || '{}');
  const data = plaintext.subarray(4 + metaLen);
  return { meta, data };
}

/**
 * Encrypts a private payload into the versioned `LDNP2` AES-256-GCM envelope.
 */
export function encryptPrivatePayload(
  buffer: Buffer,
  meta: PrivateMediaMeta,
  options?: { env?: NodeJS.ProcessEnv; secretOverride?: string; keyVersionOverride?: number }
): Buffer {
  const cfg = options?.secretOverride
    ? {
        activeSecret: options.secretOverride,
        keyVersion: options.keyVersionOverride ?? DEFAULT_KEY_VERSION,
      }
    : resolvePrivateMediaSecretConfig(options?.env);

  const keyVersion = options?.keyVersionOverride ?? cfg.keyVersion;
  if (!Number.isInteger(keyVersion) || keyVersion < MIN_KEY_VERSION || keyVersion > MAX_KEY_VERSION) {
    throw new Error(`keyVersion inválido: ${keyVersion}`);
  }

  const key = deriveHkdfEncryptionKey(cfg.activeSecret, keyVersion);
  const iv = crypto.randomBytes(12);
  const header = Buffer.concat([PRIVATE_ENVELOPE_MAGIC_V2, Buffer.from([keyVersion])]);
  const plaintext = serializePrivatePlaintext(buffer, meta);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(header);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([header, iv, authTag, encrypted]);
}

/**
 * Decrypts `LDNP2`, legacy `LDNP1`, or unencrypted legacy plaintext blobs.
 * Supports `PRIVATE_MEDIA_SECRET` and `PRIVATE_MEDIA_SECRET_PREVIOUS`.
 * `extraLegacySecrets` is reserved for offline re-encryption migration scripts only.
 */
export function decryptPrivatePayload(
  raw: Buffer,
  options?: { env?: NodeJS.ProcessEnv; extraLegacySecrets?: string[] }
): {
  meta: PrivateMediaMeta;
  data: Buffer;
  format: EnvelopeFormat;
  keyVersion: number | null;
  usedPreviousOrLegacyKey: boolean;
} {
  const env = options?.env ?? process.env;
  const inspected = inspectPrivateEnvelope(raw);

  if (inspected.format === 'ldnp2' && inspected.keyVersion !== null) {
    const cfg = resolvePrivateMediaSecretConfig(env);
    const headerLen = PRIVATE_ENVELOPE_MAGIC_V2.length + 1;
    const header = raw.subarray(0, headerLen);
    const iv = raw.subarray(headerLen, headerLen + 12);
    const authTag = raw.subarray(headerLen + 12, headerLen + 12 + 16);
    const ciphertext = raw.subarray(headerLen + 12 + 16);

    const candidateSecrets: Array<{ secret: string; isSecondary: boolean }> = [
      { secret: cfg.activeSecret, isSecondary: false },
    ];
    if (cfg.previousSecret) {
      candidateSecrets.push({ secret: cfg.previousSecret, isSecondary: true });
    }
    for (const extra of options?.extraLegacySecrets || []) {
      const clean = String(extra || '').trim();
      if (clean) candidateSecrets.push({ secret: clean, isSecondary: true });
    }

    for (const candidate of candidateSecrets) {
      try {
        const key = deriveHkdfEncryptionKey(candidate.secret, inspected.keyVersion);
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAAD(header);
        decipher.setAuthTag(authTag);
        const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
        const parsed = parsePrivatePlaintext(plaintext);
        return {
          ...parsed,
          format: 'ldnp2',
          keyVersion: inspected.keyVersion,
          usedPreviousOrLegacyKey: candidate.isSecondary,
        };
      } catch {
        // Try next candidate secret
      }
    }

    throw new Error('No se pudo descifrar el recurso privado LDNP2 (clave inválida o payload alterado)');
  }

  if (inspected.format === 'ldnp1') {
    const cfg = resolvePrivateMediaSecretConfig(env);
    const offsetStart = PRIVATE_ENVELOPE_MAGIC_V1.length;
    const iv = raw.subarray(offsetStart, offsetStart + 12);
    const authTag = raw.subarray(offsetStart + 12, offsetStart + 12 + 16);
    const ciphertext = raw.subarray(offsetStart + 12 + 16);

    const secretPool: string[] = [cfg.activeSecret];
    if (cfg.previousSecret) secretPool.push(cfg.previousSecret);
    if (cfg.isUsingDevFallback) secretPool.push('lidini-private-media-dev-key');
    for (const extra of options?.extraLegacySecrets || []) {
      const clean = String(extra || '').trim();
      if (clean && !secretPool.includes(clean)) {
        secretPool.push(clean);
      }
    }

    const keysToTry: Buffer[] = [];
    for (const s of secretPool) {
      keysToTry.push(deriveLegacySha256Key(s));
      keysToTry.push(deriveHkdfEncryptionKey(s, 1));
    }

    for (const key of keysToTry) {
      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(authTag);
        const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
        const parsed = parsePrivatePlaintext(plaintext);
        return {
          ...parsed,
          format: 'ldnp1',
          keyVersion: 1,
          usedPreviousOrLegacyKey: true,
        };
      } catch {
        // Try next key
      }
    }

    throw new Error('No se pudo descifrar el recurso privado LDNP1 (clave inválida o payload alterado)');
  }

  // Legacy unencrypted object stored under private/ before encryption rollout
  return {
    meta: {},
    data: raw,
    format: 'plaintext',
    keyVersion: null,
    usedPreviousOrLegacyKey: true,
  };
}

export function isPublicStorageFolder(folder: string): boolean {
  const clean = String(folder || '').trim().toLowerCase();
  return PUBLIC_STORAGE_FOLDERS.has(clean);
}

export function normalizeAllowedUploadFolder(rawFolder: unknown): string {
  const clean = String(rawFolder || '').trim().toLowerCase();
  if (!clean || !ALLOWED_STORAGE_FOLDERS.has(clean)) {
    throw new StorageValidationError(
      400,
      'Carpeta de almacenamiento no permitida. Usa products, design, catalog, faq-media, receipts o chatbot-media.'
    );
  }
  return clean;
}

export interface DetectedFileType {
  mimeType: string;
  ext: string;
  category: MediaCategory;
}

const BLOCKED_EXTENSIONS = new Set([
  '.bin',
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.sh',
  '.msi',
  '.com',
  '.scr',
  '.ps1',
  '.vbs',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.php',
  '.py',
  '.rb',
  '.pl',
  '.html',
  '.htm',
  '.xhtml',
  '.svg',
  '.xml',
]);

const DANGEROUS_DECLARED_MIMES = new Set([
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-executable',
  'application/x-sh',
  'application/x-shellscript',
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
  'application/xml',
  'text/xml',
]);

function looksLikeTextMarkupOrExecutable(buf: Buffer): boolean {
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true; // PE/DOS MZ
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return true; // ELF
  if (buf.length >= 2 && buf[0] === 0x23 && buf[1] === 0x21 && !buf.subarray(0, 5).equals(Buffer.from('#!AMR'))) {
    return true; // shebang script (#!...) excluding AMR audio
  }
  const headText = buf.subarray(0, Math.min(buf.length, 256)).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<svg') ||
    headText.startsWith('<script') ||
    headText.startsWith('<?xml')
  ) {
    return true;
  }
  return false;
}

function hasValidAdtsAacFrame(buf: Buffer): boolean {
  if (buf.length < 7) return false;
  if (buf[0] !== 0xff || (buf[1] & 0xf6) !== 0xf0) return false;
  const frameLength =
    ((buf[3] & 0x03) << 11) | (buf[4] << 3) | ((buf[5] & 0xe0) >> 5);
  return frameLength >= 7 && frameLength <= buf.length;
}

function hasValidMp3FrameSync(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  // MPEG Audio frame sync: 11 bits set (0xFFE0), valid version (!=01), Layer III (layer == 01), valid bitrate (!=0000 & !=1111), valid sample rate (!=11)
  if (buf[0] !== 0xff || (buf[1] & 0xe0) !== 0xe0) return false;
  const versionBits = (buf[1] >> 3) & 0x03;
  const layerBits = (buf[1] >> 1) & 0x03;
  const bitrateIdx = (buf[2] >> 4) & 0x0f;
  const sampleRateIdx = (buf[2] >> 2) & 0x03;
  if (versionBits === 1 || layerBits === 0) return false;
  if (bitrateIdx === 0 || bitrateIdx === 15 || sampleRateIdx === 3) return false;
  return true;
}

/**
 * Inspects actual buffer magic bytes (not trusting declared MIME or filename extension alone).
 */
export function detectFileSignature(
  buffer: Buffer,
  declaredMime?: string | null
): DetectedFileType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  if (looksLikeTextMarkupOrExecutable(buffer)) return null;

  const cleanDeclared = String(declaredMime || '').split(';')[0].trim().toLowerCase();

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: '.jpg', category: 'image' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: '.png', category: 'image' };
  }

  // GIF: GIF87a / GIF89a
  if (buffer.length >= 6) {
    const gifHdr = buffer.subarray(0, 6).toString('ascii');
    if (gifHdr === 'GIF87a' || gifHdr === 'GIF89a') {
      return { mimeType: 'image/gif', ext: '.gif', category: 'image' };
    }
  }

  // RIFF containers: WebP or WAV
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF') {
    const subFormat = buffer.subarray(8, 12).toString('ascii');
    if (subFormat === 'WEBP') {
      return { mimeType: 'image/webp', ext: '.webp', category: 'image' };
    }
    if (subFormat === 'WAVE') {
      return { mimeType: 'audio/wav', ext: '.wav', category: 'audio' };
    }
  }

  // PDF: %PDF- (within first 16 bytes for optional BOM/whitespace)
  const pdfHead = buffer.subarray(0, Math.min(buffer.length, 16)).toString('latin1');
  if (pdfHead.includes('%PDF-')) {
    return { mimeType: 'application/pdf', ext: '.pdf', category: 'pdf' };
  }

  // OGG (WhatsApp voice notes / Opus): OggS
  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return { mimeType: 'audio/ogg', ext: '.ogg', category: 'audio' };
  }

  // AMR audio: #!AMR\n or #!AMR-WB\n
  if (
    buffer.length >= 6 &&
    (buffer.subarray(0, 6).toString('ascii') === '#!AMR\n' ||
      (buffer.length >= 9 && buffer.subarray(0, 9).toString('ascii') === '#!AMR-WB\n'))
  ) {
    return { mimeType: 'audio/amr', ext: '.amr', category: 'audio' };
  }

  // EBML / WebM: 1A 45 DF A3
  if (
    buffer.length >= 16 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    const ebmlSlice = buffer.subarray(0, Math.min(buffer.length, 64)).toString('latin1').toLowerCase();
    if (ebmlSlice.includes('webm') || ebmlSlice.includes('matroska')) {
      if (cleanDeclared === 'audio/webm') {
        return { mimeType: 'audio/webm', ext: '.webm', category: 'audio' };
      }
      return { mimeType: 'video/webm', ext: '.webm', category: 'video' };
    }
  }

  // ISO Base Media File Format: [4B size]['ftyp'][4B majorBrand]
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const boxSize = buffer.readUInt32BE(0);
    const majorBrand = buffer.subarray(8, 12).toString('ascii');
    const compatibleBrands: string[] = [];
    if (boxSize >= 16) {
      const scanEnd = Math.min(buffer.length, boxSize, 512);
      for (let off = 16; off + 4 <= scanEnd; off += 4) {
        compatibleBrands.push(buffer.subarray(off, off + 4).toString('ascii'));
      }
    }
    if (
      majorBrand === 'avif' ||
      majorBrand === 'avis' ||
      ((majorBrand === 'mif1' || majorBrand === 'msf1') &&
        (compatibleBrands.includes('avif') || compatibleBrands.includes('avis')))
    ) {
      return { mimeType: 'image/avif', ext: '.avif', category: 'image' };
    }
    if (majorBrand === 'qt  ') {
      return { mimeType: 'video/quicktime', ext: '.mov', category: 'video' };
    }
    if (majorBrand.startsWith('3gp') || majorBrand.startsWith('3g2')) {
      return { mimeType: 'video/3gpp', ext: '.3gp', category: 'video' };
    }
    if (majorBrand === 'M4A ' || majorBrand === 'M4B ' || majorBrand === 'M4P ') {
      return { mimeType: 'audio/mp4', ext: '.m4a', category: 'audio' };
    }
    if (
      ['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'f4v ', 'mp71', 'dash'].includes(majorBrand)
    ) {
      if (
        cleanDeclared === 'audio/mp4' ||
        cleanDeclared === 'audio/m4a' ||
        cleanDeclared === 'audio/x-m4a'
      ) {
        return { mimeType: 'audio/mp4', ext: '.m4a', category: 'audio' };
      }
      return { mimeType: 'video/mp4', ext: '.mp4', category: 'video' };
    }
  }

  // MP3 with ID3v2 header
  if (buffer.subarray(0, 3).toString('ascii') === 'ID3') {
    return { mimeType: 'audio/mpeg', ext: '.mp3', category: 'audio' };
  }

  // ADTS AAC frame
  if (hasValidAdtsAacFrame(buffer)) {
    return { mimeType: 'audio/aac', ext: '.aac', category: 'audio' };
  }

  // Raw MP3 frame sync (check valid frame header)
  if (hasValidMp3FrameSync(buffer)) {
    return { mimeType: 'audio/mpeg', ext: '.mp3', category: 'audio' };
  }

  return null;
}

function isDeclaredMimeCompatible(declaredMime: string, detected: DetectedFileType): boolean {
  const clean = String(declaredMime || '').split(';')[0].trim().toLowerCase();
  if (!clean || clean === 'application/octet-stream') return true;
  if (DANGEROUS_DECLARED_MIMES.has(clean)) return false;

  if (detected.category === 'image') {
    return clean.startsWith('image/');
  }
  if (detected.category === 'pdf') {
    return clean === 'application/pdf';
  }
  if (detected.category === 'audio') {
    return clean.startsWith('audio/') || clean === 'video/mp4' || clean === 'video/webm';
  }
  if (detected.category === 'video') {
    return clean.startsWith('video/') || clean === 'audio/mp4' || clean === 'audio/webm';
  }
  return false;
}

export interface ValidatedUploadAsset {
  folder: string;
  isPublic: boolean;
  mimeType: string;
  ext: string;
  category: MediaCategory;
}

/**
 * Validates folder allowlist, buffer magic bytes, declared MIME consistency, and per-folder size limits.
 */
export function validateUploadAsset(
  buffer: Buffer,
  rawFolder: unknown,
  declaredMime?: string | null,
  originalName?: string | null
): ValidatedUploadAsset {
  const folder = normalizeAllowedUploadFolder(rawFolder);
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new StorageValidationError(400, 'El archivo está vacío.');
  }

  const cleanDeclared = String(declaredMime || '').split(';')[0].trim().toLowerCase();
  if (cleanDeclared && DANGEROUS_DECLARED_MIMES.has(cleanDeclared)) {
    throw new StorageValidationError(400, `Tipo MIME no permitido: ${cleanDeclared}`);
  }

  const origExt = path.extname(String(originalName || '').trim()).toLowerCase();
  if (origExt && BLOCKED_EXTENSIONS.has(origExt)) {
    throw new StorageValidationError(400, `Extensión de archivo no permitida: ${origExt}`);
  }

  const detected = detectFileSignature(buffer, cleanDeclared);
  if (!detected) {
    throw new StorageValidationError(
      400,
      'Formato de archivo no válido o firma binaria no reconocida.'
    );
  }

  if (cleanDeclared && !isDeclaredMimeCompatible(cleanDeclared, detected)) {
    throw new StorageValidationError(
      400,
      `El tipo declarado (${cleanDeclared}) no coincide con el contenido real (${detected.mimeType}).`
    );
  }

  // Enforce per-folder allowed categories
  if (folder === 'products' || folder === 'design') {
    if (detected.category !== 'image') {
      throw new StorageValidationError(
        400,
        `La carpeta ${folder} solo acepta imágenes reales (JPG, PNG, WebP, AVIF o GIF).`
      );
    }
  } else if (folder === 'catalog') {
    if (detected.category !== 'image' && detected.category !== 'pdf') {
      throw new StorageValidationError(
        400,
        'La carpeta catalog solo acepta imágenes (JPG, PNG, WebP, AVIF, GIF) o PDF.'
      );
    }
  } else if (folder === 'receipts') {
    if (detected.category !== 'image' && detected.category !== 'pdf') {
      throw new StorageValidationError(
        400,
        'La carpeta receipts solo acepta imágenes (JPG, PNG, WebP, AVIF, GIF) o PDF.'
      );
    }
  } else if (folder === 'faq-media') {
    if (!['image', 'pdf', 'audio', 'video'].includes(detected.category)) {
      throw new StorageValidationError(400, 'Tipo de archivo no permitido en faq-media.');
    }
  } else if (folder === 'chatbot-media') {
    if (!['image', 'pdf', 'audio', 'video'].includes(detected.category)) {
      throw new StorageValidationError(400, 'Tipo de archivo no permitido en chatbot-media.');
    }
  }

  // Enforce per-folder / per-category byte limits
  const maxBytes =
    folder === 'faq-media'
      ? detected.category === 'image'
        ? MAX_FAQ_IMAGE_BYTES
        : detected.category === 'pdf'
          ? MAX_FAQ_PDF_BYTES
          : detected.category === 'video'
            ? MAX_FAQ_VIDEO_BYTES
            : MAX_AV_MEDIA_BYTES
      : detected.category === 'audio' || detected.category === 'video'
        ? MAX_AV_MEDIA_BYTES
        : MAX_IMAGE_OR_PDF_BYTES;
  if (buffer.length > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new StorageValidationError(
      413,
      `El archivo supera el límite máximo permitido de ${maxMb} MB.`
    );
  }

  return {
    folder,
    isPublic: isPublicStorageFolder(folder),
    mimeType: detected.mimeType,
    ext: detected.ext,
    category: detected.category,
  };
}

export type ParsedByteRange =
  | { kind: 'full' }
  | { kind: 'partial'; start: number; end: number }
  | { kind: 'unsatisfiable' };

/**
 * Strictly parses RFC 9110 HTTP `Range: bytes=...` headers.
 * Prevents NaN, start > end, start >= total, multi-range abuse, and signals 416 when unsatisfiable.
 */
export function parseHttpByteRange(
  rangeHeader: string | string[] | undefined,
  totalBytes: number
): ParsedByteRange {
  if (!rangeHeader) return { kind: 'full' };
  const raw = Array.isArray(rangeHeader) ? rangeHeader[0] : rangeHeader;
  if (typeof raw !== 'string' || !raw.trim()) return { kind: 'full' };

  const clean = raw.trim();
  if (!/^bytes=/i.test(clean)) {
    return { kind: 'full' };
  }

  if (totalBytes <= 0) {
    return { kind: 'unsatisfiable' };
  }

  const spec = clean.slice(6).trim();
  // Reject multi-range specs or malformed syntax
  if (!spec || spec.includes(',') || !/^\d*-\d*$/.test(spec) || spec === '-') {
    return { kind: 'unsatisfiable' };
  }

  const [startStr, endStr] = spec.split('-');

  // Suffix byte range: bytes=-<suffixLength>
  if (!startStr && endStr) {
    const suffixLen = Number.parseInt(endStr, 10);
    if (!Number.isSafeInteger(suffixLen) || suffixLen <= 0) {
      return { kind: 'unsatisfiable' };
    }
    const start = Math.max(0, totalBytes - suffixLen);
    return { kind: 'partial', start, end: totalBytes - 1 };
  }

  const start = Number.parseInt(startStr, 10);
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalBytes) {
    return { kind: 'unsatisfiable' };
  }

  if (!endStr) {
    return { kind: 'partial', start, end: totalBytes - 1 };
  }

  const rawEnd = Number.parseInt(endStr, 10);
  if (!Number.isSafeInteger(rawEnd) || rawEnd < start) {
    return { kind: 'unsatisfiable' };
  }

  return {
    kind: 'partial',
    start,
    end: Math.min(rawEnd, totalBytes - 1),
  };
}

/**
 * Redacts private keys and query tokens before logging so full keys/URLs never leak into logs.
 */
export function redactStorageKeyForLog(keyOrUrl: string | null | undefined): string {
  const raw = String(keyOrUrl || '').trim();
  if (!raw) return '<empty>';

  let target = raw;
  if (raw.includes('/api/media/private')) {
    try {
      const parsed = new URL(raw, 'http://local');
      target = parsed.searchParams.get('key') || '<private-media>';
    } catch {
      return '/api/media/private?key=<redacted>';
    }
  } else if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      target = `${parsed.host}${parsed.pathname}`;
    } catch {
      return '<redacted-url>';
    }
  }

  const parts = target.split('/').filter(Boolean);
  if (parts.length === 0) return '<redacted>';
  const last = parts[parts.length - 1];
  const extIdx = last.lastIndexOf('.');
  const ext = extIdx > 0 ? last.slice(extIdx) : '';
  const suffix = last.length > 6 ? `***${last.slice(-4 - ext.length)}` : '***';
  parts[parts.length - 1] = suffix;
  return parts.join('/');
}

/**
 * Validates that a URL saved to balance_transactions.receiptUrl or chatbot_messages.mediaUrl
 * uses the authenticated private proxy format.
 */
export function isValidPrivateMediaUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const clean = url.trim();
  if (!clean.startsWith('/api/media/private?')) return false;
  try {
    const parsed = new URL(clean, 'http://local');
    if (parsed.pathname !== '/api/media/private') return false;
    const key = (parsed.searchParams.get('key') || '').trim().replace(/^\/+/, '');
    if (!key || key.includes('..') || key.includes('\\') || key.includes('\0')) return false;
    return (
      key.startsWith('private/receipts/') ||
      key.startsWith('private/chatbot-media/')
    );
  } catch {
    return false;
  }
}

let rateLimiterCounter = 0;

export class SlidingWindowRateLimiter {
  private readonly backend: RateLimitBackend;

  constructor(options: { windowMs: number; maxHits: number; namespace?: string }) {
    rateLimiterCounter += 1;
    this.backend = createDistributedRateLimiter({
      namespace: options.namespace || `rl_${rateLimiterCounter}`,
      windowMs: options.windowMs,
      maxHits: options.maxHits,
    });
  }

  check(bucketKey: string, now = Date.now()): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
    return this.backend.checkSync(bucketKey, now);
  }

  checkAsync(bucketKey: string, now = Date.now()): Promise<{ allowed: boolean; retryAfterSeconds: number; remaining: number }> {
    return this.backend.checkAsync(bucketKey, now);
  }
}
