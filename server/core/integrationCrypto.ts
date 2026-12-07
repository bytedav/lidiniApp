import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

let devEphemeralKey: Buffer | null = null;

function resolveEncryptionKey(): Buffer {
  const raw = String(
    process.env.INTEGRATION_ENCRYPTION_SECRET ||
      process.env.MP_TOKEN_ENCRYPTION_SECRET ||
      process.env.PRIVATE_MEDIA_SECRET ||
      ''
  ).trim();
  if (raw.length >= 16) {
    return crypto.createHash('sha256').update(raw, 'utf8').digest();
  }
  if (process.env.NODE_ENV === 'production' && process.env.DATABASE_URL) {
    throw new Error(
      'Falta INTEGRATION_ENCRYPTION_SECRET (o clave maestra equivalente de >= 32 caracteres) en producción.'
    );
  }
  if (!devEphemeralKey) {
    devEphemeralKey = crypto.randomBytes(32);
  }
  return devEphemeralKey;
}

export function encryptIntegrationSecret(plaintext: string): string {
  const clean = String(plaintext || '');
  if (!clean) return '';
  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptIntegrationSecret(payload: unknown): string | null {
  if (typeof payload !== 'string' || !payload.startsWith('v1:')) return null;
  const parts = payload.split(':');
  if (parts.length !== 4) return null;
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = resolveEncryptionKey();
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function maskSecretValue(secret: string): string {
  const clean = String(secret || '').trim();
  if (!clean) return '';
  if (clean.length <= 4) return '****';
  return `****${clean.slice(-4)}`;
}

export function sanitizeIntegrationConfigForClient(
  configJson: unknown
): Record<string, any> | null {
  if (!configJson || typeof configJson !== 'object' || Array.isArray(configJson)) {
    return null;
  }
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(configJson as Record<string, any>)) {
    if (k.startsWith('__enc_') || k.toLowerCase().includes('secret') && k.startsWith('__')) {
      continue;
    }
    clean[k] = v;
  }
  return clean;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = String(ip || '')
    .trim()
    .replace(/^\[|\]$/g, '')
    .toLowerCase();
  const ver = net.isIP(clean);
  if (ver === 4) {
    return isPrivateOrReservedIpv4(clean);
  }
  if (ver === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return true;
    const mappedV4 = clean.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedV4) {
      return isPrivateOrReservedIpv4(mappedV4[1]);
    }
    return false;
  }
  return true;
}

export function validateWebhookUrlSyntax(rawUrl: string): {
  ok: true;
  url: URL;
} | {
  ok: false;
  error: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: 'URL de webhook inválida o vacía.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Formato de URL de webhook inválido.' };
  }

  const isHttps = parsed.protocol === 'https:';
  const isDevHttp =
    parsed.protocol === 'http:' && process.env.NODE_ENV !== 'production';
  if (!isHttps && !isDevHttp) {
    return { ok: false, error: 'La URL de webhook debe usar HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'La URL no puede incluir credenciales embebidas.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { ok: false, error: 'El destino del webhook no puede apuntar a hosts locales o internos.' };
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    return { ok: false, error: 'El destino del webhook no puede ser una IP privada o reservada.' };
  }

  return { ok: true, url: parsed };
}

export async function assertSafeOutboundWebhookUrl(rawUrl: string): Promise<URL> {
  const syntax = validateWebhookUrlSyntax(rawUrl);
  if (!syntax.ok) {
    throw new Error(syntax.error);
  }
  const host = syntax.url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('La IP de destino no está permitida para webhooks salientes.');
    }
    return syntax.url;
  }

  const records = await dns.lookup(host, { all: true }).catch(() => []);
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error('No se pudo resolver el dominio del webhook.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('El dominio del webhook resuelve a una dirección interna no permitida.');
    }
  }
  return syntax.url;
}
