import crypto from 'node:crypto';

export const MIN_MP_ENCRYPTION_SECRET_LENGTH = 32;
export const DEFAULT_MP_KEY_VERSION = 1;
export const MIN_MP_KEY_VERSION = 1;
export const MAX_MP_KEY_VERSION = 255;

const MP_HKDF_SALT = Buffer.from('lidini:mp-oauth:hkdf-salt:v1', 'utf8');
const MP_DEV_ONLY_FALLBACK_SECRET =
  'lidini-dev-only-mp-token-encryption-secret-do-not-use-prod-32';

export type MpTokenKind = 'access' | 'refresh';

export interface MpEncryptionConfig {
  activeSecret: string;
  previousSecret: string | null;
  keyVersion: number;
  isUsingDevFallback: boolean;
}

let mpDevFallbackWarned = false;

export function parseMpKeyVersion(rawVersion: string | undefined): number {
  if (!rawVersion || !String(rawVersion).trim()) {
    return DEFAULT_MP_KEY_VERSION;
  }
  const parsed = Number.parseInt(String(rawVersion).trim(), 10);
  if (!Number.isInteger(parsed) || parsed < MIN_MP_KEY_VERSION || parsed > MAX_MP_KEY_VERSION) {
    throw new Error(
      `[MercadoPago CRYPTO CRITICAL] MP_TOKEN_ENCRYPTION_KEY_VERSION debe ser un entero entre ${MIN_MP_KEY_VERSION} y ${MAX_MP_KEY_VERSION}.`
    );
  }
  return parsed;
}

export function resolveMpEncryptionConfig(
  env: NodeJS.ProcessEnv = process.env
): MpEncryptionConfig {
  const rawSecret = String(env.MP_TOKEN_ENCRYPTION_SECRET || '').trim();
  const previousSecret = String(env.MP_TOKEN_ENCRYPTION_SECRET_PREVIOUS || '').trim() || null;
  const keyVersion = parseMpKeyVersion(env.MP_TOKEN_ENCRYPTION_KEY_VERSION);
  const isProd = env.NODE_ENV === 'production';

  if (!rawSecret || rawSecret.length < MIN_MP_ENCRYPTION_SECRET_LENGTH) {
    if (isProd) {
      throw new Error(
        `[MercadoPago CRYPTO CRITICAL] MP_TOKEN_ENCRYPTION_SECRET es obligatorio en producción y debe tener al menos ${MIN_MP_ENCRYPTION_SECRET_LENGTH} caracteres. Genera uno con: openssl rand -base64 48`
      );
    }
    if (!mpDevFallbackWarned) {
      mpDevFallbackWarned = true;
      console.warn(
        `[MercadoPago DEV WARNING] MP_TOKEN_ENCRYPTION_SECRET no está configurado o tiene menos de ${MIN_MP_ENCRYPTION_SECRET_LENGTH} caracteres. Usando clave solo para desarrollo local; NO usar en producción.`
      );
    }
    return {
      activeSecret: MP_DEV_ONLY_FALLBACK_SECRET,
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

export function validateMpEncryptionConfig(
  env: NodeJS.ProcessEnv = process.env
): MpEncryptionConfig {
  return resolveMpEncryptionConfig(env);
}

function deriveMpTokenKey(secret: string, keyVersion: number): Buffer {
  const info = Buffer.from(`lidini:mp-oauth:aes-256-gcm:v${keyVersion}`, 'utf8');
  const keyBuffer = crypto.hkdfSync(
    'sha256',
    Buffer.from(secret, 'utf8'),
    MP_HKDF_SALT,
    info,
    32
  );
  return Buffer.from(keyBuffer);
}

function buildTokenAad(storeId: string, keyVersion: number, tokenKind: MpTokenKind): Buffer {
  return Buffer.from(`lidini:mp-oauth:v${keyVersion}:${storeId}:${tokenKind}`, 'utf8');
}

export function encryptMpToken(params: {
  storeId: string;
  tokenKind: MpTokenKind;
  plaintext: string;
  env?: NodeJS.ProcessEnv;
}): { ciphertext: string; keyVersion: number } {
  const storeId = String(params.storeId || '').trim();
  if (!storeId) {
    throw new Error('storeId es obligatorio para cifrar tokens OAuth.');
  }
  const plaintext = String(params.plaintext || '');
  if (!plaintext) {
    throw new Error('El token OAuth a cifrar no puede estar vacío.');
  }

  const cfg = resolveMpEncryptionConfig(params.env);
  const key = deriveMpTokenKey(cfg.activeSecret, cfg.keyVersion);
  const iv = crypto.randomBytes(12);
  const aad = buildTokenAad(storeId, cfg.keyVersion, params.tokenKind);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: `mp1:v${cfg.keyVersion}:${iv.toString('base64url')}:${authTag.toString('base64url')}:${encrypted.toString('base64url')}`,
    keyVersion: cfg.keyVersion,
  };
}

export function decryptMpToken(params: {
  storeId: string;
  tokenKind: MpTokenKind;
  encrypted: string;
  env?: NodeJS.ProcessEnv;
}): { plaintext: string; keyVersion: number; usedPreviousKey: boolean } {
  const storeId = String(params.storeId || '').trim();
  const raw = String(params.encrypted || '').trim();
  if (!storeId || !raw) {
    throw new Error('Credencial OAuth incompleta o vacía.');
  }

  const parts = raw.split(':');
  if (parts.length !== 5 || parts[0] !== 'mp1' || !parts[1].startsWith('v')) {
    throw new Error('Formato de token cifrado de Mercado Pago inválido.');
  }

  const keyVersion = Number.parseInt(parts[1].slice(1), 10);
  if (!Number.isInteger(keyVersion) || keyVersion < MIN_MP_KEY_VERSION || keyVersion > MAX_MP_KEY_VERSION) {
    throw new Error('Versión de clave OAuth inválida.');
  }

  const iv = Buffer.from(parts[2], 'base64url');
  const authTag = Buffer.from(parts[3], 'base64url');
  const ciphertext = Buffer.from(parts[4], 'base64url');
  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Estructura AES-GCM corrupta en credencial OAuth.');
  }

  const cfg = resolveMpEncryptionConfig(params.env);
  const aad = buildTokenAad(storeId, keyVersion, params.tokenKind);
  const candidates: Array<{ secret: string; isPrevious: boolean }> = [
    { secret: cfg.activeSecret, isPrevious: false },
  ];
  if (cfg.previousSecret) {
    candidates.push({ secret: cfg.previousSecret, isPrevious: true });
  }

  for (const candidate of candidates) {
    try {
      const key = deriveMpTokenKey(candidate.secret, keyVersion);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAAD(aad);
      decipher.setAuthTag(authTag);
      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      if (!plaintext) {
        throw new Error('Token descifrado vacío.');
      }
      return {
        plaintext,
        keyVersion,
        usedPreviousKey: candidate.isPrevious,
      };
    } catch {
      // Try previous secret if configured
    }
  }

  throw new Error('No se pudo descifrar la credencial de Mercado Pago.');
}

export function generateOAuthStateToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashOAuthState(rawState: string): string {
  return crypto.createHash('sha256').update(String(rawState || ''), 'utf8').digest('hex');
}
