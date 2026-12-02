import crypto from 'node:crypto';

const EPHEMERAL_OIDC_SECRET = crypto.randomBytes(32).toString('hex');
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function getOidcSecretMaterial(): string {
  const explicit =
    String(process.env.OIDC_ENCRYPTION_SECRET || '').trim() ||
    String(process.env.PRIVATE_MEDIA_SECRET || '').trim() ||
    String(process.env.MCP_OAUTH_SECRET || '').trim() ||
    String(process.env.MP_TOKEN_ENCRYPTION_SECRET || '').trim() ||
    String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (explicit) return explicit;

  const dbUrl = String(process.env.DATABASE_URL || '').trim();
  if (dbUrl) {
    return crypto
      .createHmac('sha256', dbUrl)
      .update('lidini-oidc-derived-secret-v1')
      .digest('hex');
  }

  return EPHEMERAL_OIDC_SECRET;
}

function deriveAesKey(): Buffer {
  return crypto
    .createHash('sha256')
    .update(`lidini-oidc-aes-v1:${getOidcSecretMaterial()}`)
    .digest();
}

export function encryptOidcSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveAesKey(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${enc.toString('base64url')}`;
}

export function decryptOidcSecret(payload: string): string {
  const parts = String(payload || '').split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Formato de secreto cifrado OIDC inválido.');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const data = Buffer.from(parts[3], 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveAesKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function hashOidcToken(rawToken: string): string {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function hashClientSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyClientSecretHash(secret: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !secret) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(secret, salt, 32);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!codeVerifier || codeVerifier.length < 43 || codeVerifier.length > 128) return false;
  if (!/^[A-Za-z0-9\-._~]+$/.test(codeVerifier)) return false;
  const computed = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const normalizedChallenge = String(codeChallenge || '').replace(/=+$/, '');
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(normalizedChallenge, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function generateRandomToken(prefix = '', bytes = 32): string {
  return `${prefix}${crypto.randomBytes(bytes).toString('base64url')}`;
}

// ---------------------------------------------------------------------------
// TOTP RFC 6238 (Base32 + HMAC-SHA1, 6 dígitos, ventana 30s)
// ---------------------------------------------------------------------------
function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = String(input || '')
    .toUpperCase()
    .replace(/=+$/, '')
    .replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildTotpOtpAuthUri(params: {
  email: string;
  secret: string;
  issuerLabel?: string;
}): string {
  const label = params.issuerLabel || 'Lidini';
  const account = encodeURIComponent(params.email);
  const issuer = encodeURIComponent(label);
  return `otpauth://totp/${issuer}:${account}?secret=${params.secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

function hotpAtCounter(key: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, rawCode: string, windowSteps = 1): boolean {
  const cleanCode = String(rawCode || '').replace(/\s+/g, '').trim();
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const key = base32Decode(secret);
  if (key.length === 0) return false;
  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  const providedBuf = Buffer.from(cleanCode, 'utf8');
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = hotpAtCounter(key, currentCounter + delta);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// RSA RS256 JWT Signing + JWK Export
// ---------------------------------------------------------------------------
export interface GeneratedRsaKeyMaterial {
  kid: string;
  algorithm: 'RS256';
  publicJwk: Record<string, unknown>;
  privatePem: string;
  privatePemEncrypted: string;
}

export function generateOidcRsaKeyPair(): GeneratedRsaKeyMaterial {
  const kid = `lidini-rsa-${crypto.randomBytes(6).toString('hex')}`;
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const keyObj = crypto.createPublicKey(publicKey);
  const jwk = keyObj.export({ format: 'jwk' }) as Record<string, unknown>;
  const publicJwk = {
    ...jwk,
    kid,
    use: 'sig',
    alg: 'RS256',
  };
  return {
    kid,
    algorithm: 'RS256',
    publicJwk,
    privatePem: privateKey,
    privatePemEncrypted: encryptOidcSecret(privateKey),
  };
}

export function signRs256Jwt(
  payload: Record<string, unknown>,
  kid: string,
  privatePem: string
): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }),
    'utf8'
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signingInput = `${header}.${body}`;
  const signature = crypto
    .sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), privatePem)
    .toString('base64url');
  return `${signingInput}.${signature}`;
}

export function verifyRs256Jwt<T extends Record<string, unknown>>(
  token: string,
  keysByKid: Map<string, Record<string, unknown>>
): T | null {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [rawHeader, rawPayload, rawSig] = parts;
    const header = JSON.parse(Buffer.from(rawHeader, 'base64url').toString('utf8'));
    if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
    const jwk = keysByKid.get(header.kid);
    if (!jwk) return null;
    const pubKey = crypto.createPublicKey({ key: jwk as any, format: 'jwk' });
    const ok = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${rawHeader}.${rawPayload}`, 'utf8'),
      pubKey,
      Buffer.from(rawSig, 'base64url')
    );
    if (!ok) return null;
    const payload = JSON.parse(Buffer.from(rawPayload, 'base64url').toString('utf8')) as T;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof (payload as any).exp === 'number' && (payload as any).exp <= nowSec) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Signed Local Session Envelopes (para cookies host-only en app.* y admin.*)
// ---------------------------------------------------------------------------
export function sealSignedEnvelope(purpose: string, payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getOidcSecretMaterial())
    .update(`${purpose}:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function openSignedEnvelope<T extends Record<string, unknown>>(
  purpose: string,
  raw: string | undefined | null
): T | null {
  if (!raw || typeof raw !== 'string') return null;
  const dot = raw.indexOf('.');
  if (dot <= 0 || dot >= raw.length - 1) return null;
  const encoded = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = crypto
    .createHmac('sha256', getOidcSecretMaterial())
    .update(`${purpose}:${encoded}`)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}
