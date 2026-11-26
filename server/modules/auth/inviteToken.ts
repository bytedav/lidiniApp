import crypto from 'crypto';

export const INVITE_TOKEN_TTL_SECONDS = 14 * 24 * 60 * 60; // 14 días

export interface StoreInviteTokenPayload {
  v: 1;
  m: string; // storeMember.id
  s: string; // store.id
  e: string; // email normalizado
  r: 'Admin' | 'Usuario';
  iat: number; // segundos epoch
  exp: number; // segundos epoch
}

let cachedFallbackSecret: Buffer | null = null;

function getInviteSigningSecret(): Buffer {
  const raw = (
    process.env.INVITE_TOKEN_SECRET ||
    process.env.PRIVATE_MEDIA_SECRET ||
    ''
  ).trim();
  if (raw.length >= 16) {
    return crypto.createHash('sha256').update(`lidini-store-invite:${raw}`).digest();
  }
  if (!cachedFallbackSecret) {
    cachedFallbackSecret = crypto.randomBytes(32);
  }
  return cachedFallbackSecret;
}

function signEncodedPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getInviteSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function createStoreInviteToken(params: {
  memberId: string;
  storeId: string;
  email: string;
  role: 'Admin' | 'Usuario';
  invitedAt?: Date | string | null;
  ttlSeconds?: number;
}): string {
  const parsedInvitedAt = params.invitedAt ? new Date(params.invitedAt) : null;
  const issuedAtSec =
    parsedInvitedAt && !Number.isNaN(parsedInvitedAt.getTime())
      ? Math.floor(parsedInvitedAt.getTime() / 1000)
      : Math.floor(Date.now() / 1000);
  const ttl = Math.max(300, Math.floor(params.ttlSeconds ?? INVITE_TOKEN_TTL_SECONDS));

  const payload: StoreInviteTokenPayload = {
    v: 1,
    m: String(params.memberId || '').trim(),
    s: String(params.storeId || '').trim(),
    e: String(params.email || '').trim().toLowerCase(),
    r: params.role === 'Admin' ? 'Admin' : 'Usuario',
    iat: issuedAtSec,
    exp: issuedAtSec + ttl,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signEncodedPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifyStoreInviteToken(
  token: string
): { ok: true; payload: StoreInviteTokenPayload } | { ok: false; error: string } {
  const clean = String(token || '').trim();
  const dotIdx = clean.indexOf('.');
  if (!clean || dotIdx <= 0 || dotIdx === clean.length - 1) {
    return { ok: false, error: 'El enlace de invitación no es válido.' };
  }

  const encoded = clean.slice(0, dotIdx);
  const sig = clean.slice(dotIdx + 1);
  if (!encoded || !sig || sig.includes('.')) {
    return { ok: false, error: 'El enlace de invitación no es válido.' };
  }

  const expectedSig = signEncodedPayload(encoded);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, error: 'El enlace de invitación no es válido o fue alterado.' };
  }

  try {
    const rawJson = Buffer.from(encoded, 'base64url').toString('utf8');
    const parsed = JSON.parse(rawJson) as Partial<StoreInviteTokenPayload>;
    if (
      parsed?.v !== 1 ||
      typeof parsed.m !== 'string' ||
      !parsed.m ||
      typeof parsed.s !== 'string' ||
      !parsed.s ||
      typeof parsed.e !== 'string' ||
      !parsed.e ||
      typeof parsed.exp !== 'number'
    ) {
      return { ok: false, error: 'El enlace de invitación está incompleto.' };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) {
      return { ok: false, error: 'Esta invitación venció. Pide al administrador un enlace nuevo.' };
    }

    return {
      ok: true,
      payload: {
        v: 1,
        m: parsed.m.trim(),
        s: parsed.s.trim(),
        e: parsed.e.trim().toLowerCase(),
        r: parsed.r === 'Admin' ? 'Admin' : 'Usuario',
        iat: typeof parsed.iat === 'number' ? parsed.iat : 0,
        exp: parsed.exp,
      },
    };
  } catch {
    return { ok: false, error: 'El enlace de invitación no es válido.' };
  }
}
