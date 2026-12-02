import type { PrismaClient } from '@prisma/client';
import {
  decryptOidcSecret,
  generateOidcRsaKeyPair,
  hashClientSecret,
  hashOidcToken,
} from './oidcCrypto';

export type AccountRoleType = 'owner' | 'staff' | 'customer' | 'super_admin';

export interface OAuthClientRecord {
  id: string;
  clientId: string;
  clientSecretHash: string | null;
  name: string;
  logoUrl: string | null;
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  allowedScopes: string[];
  firstParty: boolean;
  isDynamic: boolean;
  isActive: boolean;
}

export interface IdpSessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  authTime: Date;
  mfaVerifiedAt: Date | null;
  amr: string[];
  userAgent: string | null;
  ipHash: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface OAuthAuthCodeRecord {
  id: string;
  codeHash: string;
  clientId: string;
  userId: string;
  storeId: string | null;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  state: string | null;
  nonce: string | null;
  scope: string;
  resource: string | null;
  acr: string | null;
  amr: string[];
  authTime: Date;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface OAuthTokenRecord {
  id: string;
  tokenHash: string;
  tokenType: 'access' | 'refresh';
  familyId: string;
  clientId: string;
  userId: string;
  storeId: string | null;
  scope: string;
  resource: string | null;
  rotatedFromId: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface OAuthConsentRecord {
  id: string;
  userId: string;
  clientId: string;
  storeId: string | null;
  scopes: string[];
  grantedAt: Date;
  revokedAt: Date | null;
}

export interface SigningKeyMaterial {
  kid: string;
  algorithm: 'RS256';
  publicJwk: Record<string, unknown>;
  privatePem: string;
}

export interface UserIdentityRecord {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  phoneCountryCode: string;
  isActive: boolean;
  role: string;
  accountRole: AccountRoleType;
  mfaEnabled: boolean;
  mfaSecretEncrypted: string | null;
  mfaVerifiedAt: Date | null;
  emailVerifiedAt: Date | null;
}

// ---------------------------------------------------------------------------
// Respaldo en memoria para entornos sin DATABASE_URL o previo a migración SQL
// ---------------------------------------------------------------------------
const memClients = new Map<string, OAuthClientRecord>();
const memIdpSessions = new Map<string, IdpSessionRecord>();
const memAuthCodes = new Map<string, OAuthAuthCodeRecord>();
const memTokens = new Map<string, OAuthTokenRecord>();
const memConsents = new Map<string, OAuthConsentRecord>();
const memAuditLogs: Array<Record<string, unknown>> = [];
const memUsers = new Map<string, Partial<UserIdentityRecord>>();
let memSigningKeys: SigningKeyMaterial[] = [];

function buildDefaultFirstPartyClients(): OAuthClientRecord[] {
  return [
    {
      id: 'fp_lidini_app',
      clientId: 'lidini-app',
      clientSecretHash: null,
      name: 'Lidini Panel Comercial',
      logoUrl: '/icon.svg',
      redirectUris: [
        'https://app.lidini.com/api/auth/oidc/callback',
        'http://app.localhost:3000/api/auth/oidc/callback',
      ],
      postLogoutRedirectUris: [
        'https://app.lidini.com',
        'https://app.lidini.com/',
        'http://app.localhost:3000',
        'http://app.localhost:3000/',
      ],
      allowedScopes: ['openid', 'profile', 'email', 'offline_access'],
      firstParty: true,
      isDynamic: false,
      isActive: true,
    },
    {
      id: 'fp_lidini_admin',
      clientId: 'lidini-admin',
      clientSecretHash: null,
      name: 'Lidini Super Admin',
      logoUrl: '/icon.svg',
      redirectUris: [
        'https://admin.lidini.com/api/admin/oidc/callback',
        'http://admin.localhost:3000/api/admin/oidc/callback',
      ],
      postLogoutRedirectUris: [
        'https://admin.lidini.com',
        'https://admin.lidini.com/',
        'http://admin.localhost:3000',
        'http://admin.localhost:3000/',
      ],
      allowedScopes: ['openid', 'profile', 'email', 'offline_access', 'admin:super'],
      firstParty: true,
      isDynamic: false,
      isActive: true,
    },
  ];
}

function ensureMemDefaults() {
  for (const c of buildDefaultFirstPartyClients()) {
    memClients.set(c.clientId, c);
  }
}
ensureMemDefaults();

function hasDb(prisma: PrismaClient): boolean {
  return Boolean(process.env.DATABASE_URL && (prisma as any)?.oAuthClient);
}

export async function ensureFirstPartyClientsInRepo(prisma: PrismaClient): Promise<void> {
  ensureMemDefaults();
  if (!hasDb(prisma)) return;
  for (const c of buildDefaultFirstPartyClients()) {
    try {
      await prisma.oAuthClient.upsert({
        where: { clientId: c.clientId },
        update: {
          name: c.name,
          logoUrl: c.logoUrl,
          redirectUris: c.redirectUris,
          postLogoutRedirectUris: c.postLogoutRedirectUris,
          allowedScopes: c.allowedScopes,
          firstParty: true,
          isActive: true,
        },
        create: {
          clientId: c.clientId,
          clientSecretHash: null,
          name: c.name,
          logoUrl: c.logoUrl,
          redirectUris: c.redirectUris,
          postLogoutRedirectUris: c.postLogoutRedirectUris,
          allowedScopes: c.allowedScopes,
          firstParty: true,
          isDynamic: false,
          isActive: true,
        },
      });
    } catch {
      // Si la migración aún no se aplicó, el respaldo en memoria mantiene operación continua
    }
  }
}

export async function findOAuthClientByIdInRepo(
  prisma: PrismaClient,
  clientId: string
): Promise<OAuthClientRecord | null> {
  ensureMemDefaults();
  if (hasDb(prisma)) {
    try {
      const row = await prisma.oAuthClient.findUnique({ where: { clientId } });
      if (row) {
        return {
          id: row.id,
          clientId: row.clientId,
          clientSecretHash: row.clientSecretHash,
          name: row.name,
          logoUrl: row.logoUrl,
          redirectUris: row.redirectUris || [],
          postLogoutRedirectUris: row.postLogoutRedirectUris || [],
          allowedScopes: row.allowedScopes || [],
          firstParty: row.firstParty,
          isDynamic: row.isDynamic,
          isActive: row.isActive,
        };
      }
    } catch {}
  }
  return memClients.get(clientId) || null;
}

export async function createDynamicOAuthClientInRepo(
  prisma: PrismaClient,
  input: {
    clientId: string;
    plainClientSecret?: string | null;
    name: string;
    logoUrl?: string | null;
    redirectUris: string[];
    postLogoutRedirectUris?: string[];
    allowedScopes: string[];
  }
): Promise<OAuthClientRecord> {
  const clientSecretHash = input.plainClientSecret ? hashClientSecret(input.plainClientSecret) : null;
  const record: OAuthClientRecord = {
    id: `cli_${Date.now().toString(36)}`,
    clientId: input.clientId,
    clientSecretHash,
    name: input.name,
    logoUrl: input.logoUrl || null,
    redirectUris: input.redirectUris,
    postLogoutRedirectUris: input.postLogoutRedirectUris || [],
    allowedScopes: input.allowedScopes,
    firstParty: false,
    isDynamic: true,
    isActive: true,
  };
  memClients.set(record.clientId, record);

  if (hasDb(prisma)) {
    try {
      const created = await prisma.oAuthClient.create({
        data: {
          clientId: record.clientId,
          clientSecretHash: record.clientSecretHash,
          name: record.name,
          logoUrl: record.logoUrl,
          redirectUris: record.redirectUris,
          postLogoutRedirectUris: record.postLogoutRedirectUris,
          allowedScopes: record.allowedScopes,
          firstParty: false,
          isDynamic: true,
          isActive: true,
        },
      });
      return {
        ...record,
        id: created.id,
      };
    } catch {}
  }
  return record;
}

export async function getOrCreateSigningKeysInRepo(
  prisma: PrismaClient
): Promise<SigningKeyMaterial[]> {
  if (hasDb(prisma)) {
    try {
      const rows = await prisma.oidcSigningKey.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
        take: 3,
      });
      if (rows.length > 0) {
        const loaded: SigningKeyMaterial[] = [];
        const staleIds: string[] = [];
        for (const r of rows) {
          try {
            loaded.push({
              kid: r.kid,
              algorithm: 'RS256',
              publicJwk: r.publicJwk as Record<string, unknown>,
              privatePem: decryptOidcSecret(r.privatePemEncrypted),
            });
          } catch {
            staleIds.push(r.id);
          }
        }
        if (staleIds.length > 0) {
          await prisma.oidcSigningKey
            .updateMany({ where: { id: { in: staleIds } }, data: { isActive: false } })
            .catch(() => {});
        }
        if (loaded.length > 0) {
          memSigningKeys = loaded;
          return loaded;
        }
      }
      const generated = generateOidcRsaKeyPair();
      await prisma.oidcSigningKey.create({
        data: {
          kid: generated.kid,
          algorithm: generated.algorithm,
          publicJwk: generated.publicJwk as any,
          privatePemEncrypted: generated.privatePemEncrypted,
          isActive: true,
        },
      });
      const mat: SigningKeyMaterial = {
        kid: generated.kid,
        algorithm: 'RS256',
        publicJwk: generated.publicJwk,
        privatePem: generated.privatePem,
      };
      memSigningKeys = [mat];
      return memSigningKeys;
    } catch {}
  }

  if (memSigningKeys.length === 0) {
    const generated = generateOidcRsaKeyPair();
    memSigningKeys = [
      {
        kid: generated.kid,
        algorithm: 'RS256',
        publicJwk: generated.publicJwk,
        privatePem: generated.privatePem,
      },
    ];
  }
  return memSigningKeys;
}

export async function createIdpSessionInRepo(
  prisma: PrismaClient,
  input: {
    rawToken: string;
    userId: string;
    amr: string[];
    mfaVerifiedAt?: Date | null;
    userAgent?: string | null;
    ipHash?: string | null;
    expiresAt: Date;
  }
): Promise<IdpSessionRecord> {
  const tokenHash = hashOidcToken(input.rawToken);
  const now = new Date();
  const rec: IdpSessionRecord = {
    id: `idp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    tokenHash,
    userId: input.userId,
    authTime: now,
    mfaVerifiedAt: input.mfaVerifiedAt || null,
    amr: input.amr,
    userAgent: input.userAgent || null,
    ipHash: input.ipHash || null,
    expiresAt: input.expiresAt,
    revokedAt: null,
  };
  memIdpSessions.set(tokenHash, rec);

  if (hasDb(prisma)) {
    try {
      const row = await prisma.idpSession.create({
        data: {
          tokenHash,
          userId: input.userId,
          authTime: now,
          mfaVerifiedAt: input.mfaVerifiedAt || null,
          amr: input.amr,
          userAgent: input.userAgent || null,
          ipHash: input.ipHash || null,
          expiresAt: input.expiresAt,
        },
      });
      rec.id = row.id;
      memIdpSessions.set(tokenHash, rec);
    } catch {}
  }
  return rec;
}

export async function findValidIdpSessionInRepo(
  prisma: PrismaClient,
  rawToken: string
): Promise<IdpSessionRecord | null> {
  if (!rawToken) return null;
  const tokenHash = hashOidcToken(rawToken);
  const now = new Date();

  if (hasDb(prisma)) {
    try {
      const row = await prisma.idpSession.findUnique({ where: { tokenHash } });
      if (row) {
        if (row.revokedAt || row.expiresAt <= now) return null;
        return {
          id: row.id,
          tokenHash: row.tokenHash,
          userId: row.userId,
          authTime: row.authTime,
          mfaVerifiedAt: row.mfaVerifiedAt,
          amr: row.amr || ['pwd'],
          userAgent: row.userAgent,
          ipHash: row.ipHash,
          expiresAt: row.expiresAt,
          revokedAt: row.revokedAt,
        };
      }
    } catch {}
  }

  const mem = memIdpSessions.get(tokenHash);
  if (!mem || mem.revokedAt || mem.expiresAt <= now) return null;
  return mem;
}

export async function upgradeIdpSessionMfaInRepo(
  prisma: PrismaClient,
  rawToken: string
): Promise<IdpSessionRecord | null> {
  const tokenHash = hashOidcToken(rawToken);
  const now = new Date();
  const nextAmr = ['pwd', 'otp'];

  const mem = memIdpSessions.get(tokenHash);
  if (mem) {
    mem.mfaVerifiedAt = now;
    mem.authTime = now;
    mem.amr = nextAmr;
  }

  if (hasDb(prisma)) {
    try {
      const row = await prisma.idpSession.update({
        where: { tokenHash },
        data: {
          mfaVerifiedAt: now,
          authTime: now,
          amr: nextAmr,
        },
      });
      return {
        id: row.id,
        tokenHash: row.tokenHash,
        userId: row.userId,
        authTime: row.authTime,
        mfaVerifiedAt: row.mfaVerifiedAt,
        amr: row.amr,
        userAgent: row.userAgent,
        ipHash: row.ipHash,
        expiresAt: row.expiresAt,
        revokedAt: row.revokedAt,
      };
    } catch {}
  }
  return mem || null;
}

export async function revokeIdpSessionByTokenInRepo(
  prisma: PrismaClient,
  rawToken: string
): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashOidcToken(rawToken);
  const mem = memIdpSessions.get(tokenHash);
  if (mem) mem.revokedAt = new Date();
  if (hasDb(prisma)) {
    try {
      await prisma.idpSession.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } catch {}
  }
}

export async function revokeIdpSessionByIdInRepo(
  prisma: PrismaClient,
  sessionId: string,
  userId: string
): Promise<void> {
  for (const s of memIdpSessions.values()) {
    if (s.id === sessionId && s.userId === userId) {
      s.revokedAt = new Date();
    }
  }
  if (hasDb(prisma)) {
    try {
      await prisma.idpSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } catch {}
  }
}

export async function listUserIdpSessionsInRepo(
  prisma: PrismaClient,
  userId: string
): Promise<Array<{ id: string; userAgent: string | null; authTime: Date; mfaVerifiedAt: Date | null; expiresAt: Date }>> {
  const now = new Date();
  if (hasDb(prisma)) {
    try {
      return await prisma.idpSession.findMany({
        where: { userId, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { authTime: 'desc' },
        select: { id: true, userAgent: true, authTime: true, mfaVerifiedAt: true, expiresAt: true },
      });
    } catch {}
  }
  return Array.from(memIdpSessions.values())
    .filter((s) => s.userId === userId && !s.revokedAt && s.expiresAt > now)
    .map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      authTime: s.authTime,
      mfaVerifiedAt: s.mfaVerifiedAt,
      expiresAt: s.expiresAt,
    }));
}

export async function createAuthorizationCodeInRepo(
  prisma: PrismaClient,
  input: Omit<OAuthAuthCodeRecord, 'id' | 'codeHash' | 'usedAt'> & { rawCode: string }
): Promise<void> {
  const codeHash = hashOidcToken(input.rawCode);
  const rec: OAuthAuthCodeRecord = {
    id: `ac_${Date.now().toString(36)}`,
    codeHash,
    clientId: input.clientId,
    userId: input.userId,
    storeId: input.storeId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    codeChallengeMethod: input.codeChallengeMethod,
    state: input.state,
    nonce: input.nonce,
    scope: input.scope,
    resource: input.resource,
    acr: input.acr,
    amr: input.amr,
    authTime: input.authTime,
    expiresAt: input.expiresAt,
    usedAt: null,
  };
  memAuthCodes.set(codeHash, rec);

  if (hasDb(prisma)) {
    try {
      await prisma.oAuthAuthorizationCode.create({
        data: {
          codeHash,
          clientId: input.clientId,
          userId: input.userId,
          storeId: input.storeId,
          redirectUri: input.redirectUri,
          codeChallenge: input.codeChallenge,
          codeChallengeMethod: input.codeChallengeMethod,
          state: input.state,
          nonce: input.nonce,
          scope: input.scope,
          resource: input.resource,
          acr: input.acr,
          amr: input.amr,
          authTime: input.authTime,
          expiresAt: input.expiresAt,
        },
      });
    } catch {}
  }
}

export async function consumeAuthorizationCodeInRepo(
  prisma: PrismaClient,
  rawCode: string
): Promise<OAuthAuthCodeRecord | null> {
  const codeHash = hashOidcToken(rawCode);
  const now = new Date();

  if (hasDb(prisma)) {
    try {
      const updated = await prisma.$transaction(async (tx) => {
        const existing = await tx.oAuthAuthorizationCode.findUnique({ where: { codeHash } });
        if (!existing || existing.usedAt || existing.expiresAt <= now) return null;
        const countRes = await tx.oAuthAuthorizationCode.updateMany({
          where: { id: existing.id, usedAt: null },
          data: { usedAt: now },
        });
        if (countRes.count !== 1) return null;
        return existing;
      });
      if (updated) {
        return {
          id: updated.id,
          codeHash: updated.codeHash,
          clientId: updated.clientId,
          userId: updated.userId,
          storeId: updated.storeId,
          redirectUri: updated.redirectUri,
          codeChallenge: updated.codeChallenge,
          codeChallengeMethod: updated.codeChallengeMethod,
          state: updated.state,
          nonce: updated.nonce,
          scope: updated.scope,
          resource: updated.resource,
          acr: updated.acr,
          amr: updated.amr || ['pwd'],
          authTime: updated.authTime,
          expiresAt: updated.expiresAt,
          usedAt: now,
        };
      }
    } catch {}
  }

  const mem = memAuthCodes.get(codeHash);
  if (!mem || mem.usedAt || mem.expiresAt <= now) return null;
  mem.usedAt = now;
  return mem;
}

export async function persistOAuthTokenInRepo(
  prisma: PrismaClient,
  input: {
    rawToken: string;
    tokenType: 'access' | 'refresh';
    familyId: string;
    clientId: string;
    userId: string;
    storeId: string | null;
    scope: string;
    resource: string | null;
    rotatedFromId?: string | null;
    expiresAt: Date;
  }
): Promise<OAuthTokenRecord> {
  const tokenHash = hashOidcToken(input.rawToken);
  const rec: OAuthTokenRecord = {
    id: `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    tokenHash,
    tokenType: input.tokenType,
    familyId: input.familyId,
    clientId: input.clientId,
    userId: input.userId,
    storeId: input.storeId,
    scope: input.scope,
    resource: input.resource,
    rotatedFromId: input.rotatedFromId || null,
    expiresAt: input.expiresAt,
    revokedAt: null,
  };
  memTokens.set(tokenHash, rec);

  if (hasDb(prisma)) {
    try {
      const created = await prisma.oAuthToken.create({
        data: {
          tokenHash,
          tokenType: input.tokenType,
          familyId: input.familyId,
          clientId: input.clientId,
          userId: input.userId,
          storeId: input.storeId,
          scope: input.scope,
          resource: input.resource,
          rotatedFromId: input.rotatedFromId || null,
          expiresAt: input.expiresAt,
        },
      });
      rec.id = created.id;
      memTokens.set(tokenHash, rec);
    } catch {}
  }
  return rec;
}

export async function findOAuthTokenByRawInRepo(
  prisma: PrismaClient,
  rawToken: string
): Promise<OAuthTokenRecord | null> {
  const tokenHash = hashOidcToken(rawToken);
  if (hasDb(prisma)) {
    try {
      const row = await prisma.oAuthToken.findUnique({ where: { tokenHash } });
      if (row) {
        return {
          id: row.id,
          tokenHash: row.tokenHash,
          tokenType: row.tokenType as 'access' | 'refresh',
          familyId: row.familyId,
          clientId: row.clientId,
          userId: row.userId,
          storeId: row.storeId,
          scope: row.scope,
          resource: row.resource,
          rotatedFromId: row.rotatedFromId,
          expiresAt: row.expiresAt,
          revokedAt: row.revokedAt,
        };
      }
    } catch {}
  }
  return memTokens.get(tokenHash) || null;
}

export async function revokeTokenFamilyInRepo(
  prisma: PrismaClient,
  familyId: string
): Promise<void> {
  const now = new Date();
  for (const t of memTokens.values()) {
    if (t.familyId === familyId && !t.revokedAt) {
      t.revokedAt = now;
    }
  }
  if (hasDb(prisma)) {
    try {
      await prisma.oAuthToken.updateMany({
        where: { familyId, revokedAt: null },
        data: { revokedAt: now },
      });
    } catch {}
  }
}

export async function revokeSingleOAuthTokenInRepo(
  prisma: PrismaClient,
  rawToken: string
): Promise<OAuthTokenRecord | null> {
  const tokenHash = hashOidcToken(rawToken);
  const now = new Date();
  const mem = memTokens.get(tokenHash);
  if (mem) mem.revokedAt = now;

  if (hasDb(prisma)) {
    try {
      const existing = await prisma.oAuthToken.findUnique({ where: { tokenHash } });
      if (existing) {
        await prisma.oAuthToken.updateMany({
          where: { tokenHash, revokedAt: null },
          data: { revokedAt: now },
        });
        if (existing.tokenType === 'refresh') {
          await revokeTokenFamilyInRepo(prisma, existing.familyId);
        }
        return {
          id: existing.id,
          tokenHash: existing.tokenHash,
          tokenType: existing.tokenType as 'access' | 'refresh',
          familyId: existing.familyId,
          clientId: existing.clientId,
          userId: existing.userId,
          storeId: existing.storeId,
          scope: existing.scope,
          resource: existing.resource,
          rotatedFromId: existing.rotatedFromId,
          expiresAt: existing.expiresAt,
          revokedAt: now,
        };
      }
    } catch {}
  }
  if (mem && mem.tokenType === 'refresh') {
    await revokeTokenFamilyInRepo(prisma, mem.familyId);
  }
  return mem || null;
}

export async function findActiveConsentInRepo(
  prisma: PrismaClient,
  userId: string,
  clientId: string
): Promise<OAuthConsentRecord | null> {
  if (hasDb(prisma)) {
    try {
      const row = await prisma.oAuthConsent.findUnique({
        where: { userId_clientId: { userId, clientId } },
      });
      if (row && !row.revokedAt) {
        return row;
      }
      return null;
    } catch {}
  }
  const mem = memConsents.get(`${userId}:${clientId}`);
  return mem && !mem.revokedAt ? mem : null;
}

export async function upsertConsentInRepo(
  prisma: PrismaClient,
  input: { userId: string; clientId: string; storeId?: string | null; scopes: string[] }
): Promise<OAuthConsentRecord> {
  const now = new Date();
  const rec: OAuthConsentRecord = {
    id: `cns_${Date.now().toString(36)}`,
    userId: input.userId,
    clientId: input.clientId,
    storeId: input.storeId || null,
    scopes: input.scopes,
    grantedAt: now,
    revokedAt: null,
  };
  memConsents.set(`${input.userId}:${input.clientId}`, rec);

  if (hasDb(prisma)) {
    try {
      const row = await prisma.oAuthConsent.upsert({
        where: { userId_clientId: { userId: input.userId, clientId: input.clientId } },
        update: {
          storeId: input.storeId || null,
          scopes: input.scopes,
          grantedAt: now,
          revokedAt: null,
        },
        create: {
          userId: input.userId,
          clientId: input.clientId,
          storeId: input.storeId || null,
          scopes: input.scopes,
          grantedAt: now,
        },
      });
      return row;
    } catch {}
  }
  return rec;
}

export async function listUserConsentsInRepo(
  prisma: PrismaClient,
  userId: string
): Promise<Array<{ clientId: string; clientName: string; logoUrl: string | null; scopes: string[]; grantedAt: Date }>> {
  if (hasDb(prisma)) {
    try {
      const rows = await prisma.oAuthConsent.findMany({
        where: { userId, revokedAt: null },
        include: { client: { select: { name: true, logoUrl: true } } },
        orderBy: { grantedAt: 'desc' },
      });
      return rows.map((r) => ({
        clientId: r.clientId,
        clientName: r.client?.name || r.clientId,
        logoUrl: r.client?.logoUrl || null,
        scopes: r.scopes || [],
        grantedAt: r.grantedAt,
      }));
    } catch {}
  }
  const out: Array<{ clientId: string; clientName: string; logoUrl: string | null; scopes: string[]; grantedAt: Date }> = [];
  for (const c of memConsents.values()) {
    if (c.userId === userId && !c.revokedAt) {
      const cli = memClients.get(c.clientId);
      out.push({
        clientId: c.clientId,
        clientName: cli?.name || c.clientId,
        logoUrl: cli?.logoUrl || null,
        scopes: c.scopes,
        grantedAt: c.grantedAt,
      });
    }
  }
  return out;
}

export async function revokeUserConsentInRepo(
  prisma: PrismaClient,
  userId: string,
  clientId: string
): Promise<void> {
  const now = new Date();
  const mem = memConsents.get(`${userId}:${clientId}`);
  if (mem) mem.revokedAt = now;
  for (const t of memTokens.values()) {
    if (t.userId === userId && t.clientId === clientId && !t.revokedAt) {
      t.revokedAt = now;
    }
  }
  if (hasDb(prisma)) {
    try {
      await prisma.$transaction([
        prisma.oAuthConsent.updateMany({
          where: { userId, clientId, revokedAt: null },
          data: { revokedAt: now },
        }),
        prisma.oAuthToken.updateMany({
          where: { userId, clientId, revokedAt: null },
          data: { revokedAt: now },
        }),
      ]);
    } catch {}
  }
}

export async function findUserIdentityByIdInRepo(
  prisma: PrismaClient,
  userId: string
): Promise<UserIdentityRecord | null> {
  if (hasDb(prisma)) {
    try {
      const u = await prisma.user.findUnique({ where: { id: userId } });
      if (u) {
        const memPatch = memUsers.get(u.id);
        const rawRole = String(u.role || 'user').toLowerCase();
        const accountRole: AccountRoleType =
          rawRole === 'superadmin' || rawRole === 'admin' || (u as any).accountRole === 'super_admin'
            ? 'super_admin'
            : ((u as any).accountRole as AccountRoleType) || 'owner';
        return {
          id: u.id,
          email: u.email,
          fullName: u.fullName || '',
          phone: u.phone || '',
          phoneCountryCode: u.phoneCountryCode || '+51',
          isActive: u.isActive,
          role: rawRole,
          accountRole,
          mfaEnabled: Boolean((u as any).mfaEnabled ?? memPatch?.mfaEnabled ?? false),
          mfaSecretEncrypted: (u as any).mfaSecretEncrypted ?? memPatch?.mfaSecretEncrypted ?? null,
          mfaVerifiedAt: (u as any).mfaVerifiedAt ?? memPatch?.mfaVerifiedAt ?? null,
          emailVerifiedAt: (u as any).emailVerifiedAt ?? memPatch?.emailVerifiedAt ?? null,
        };
      }
    } catch {}
  }
  const mem = memUsers.get(userId);
  if (mem && mem.id && mem.email) {
    return {
      id: mem.id,
      email: mem.email,
      fullName: mem.fullName || '',
      phone: mem.phone || '',
      phoneCountryCode: mem.phoneCountryCode || '+51',
      isActive: mem.isActive !== false,
      role: mem.role || 'user',
      accountRole: mem.accountRole || 'owner',
      mfaEnabled: Boolean(mem.mfaEnabled),
      mfaSecretEncrypted: mem.mfaSecretEncrypted || null,
      mfaVerifiedAt: mem.mfaVerifiedAt || null,
      emailVerifiedAt: mem.emailVerifiedAt || null,
    };
  }
  return null;
}

export async function updateUserMfaInRepo(
  prisma: PrismaClient,
  userId: string,
  patch: {
    mfaEnabled?: boolean;
    mfaSecretEncrypted?: string | null;
    mfaVerifiedAt?: Date | null;
    accountRole?: AccountRoleType;
    email?: string;
    fullName?: string;
    role?: string;
  }
): Promise<void> {
  const prev = memUsers.get(userId) || { id: userId };
  memUsers.set(userId, { ...prev, ...patch });

  if (hasDb(prisma)) {
    try {
      await prisma.user.update({
        where: { id: userId },
        data: {
          ...(patch.mfaEnabled !== undefined ? { mfaEnabled: patch.mfaEnabled } : {}),
          ...(patch.mfaSecretEncrypted !== undefined
            ? { mfaSecretEncrypted: patch.mfaSecretEncrypted }
            : {}),
          ...(patch.mfaVerifiedAt !== undefined ? { mfaVerifiedAt: patch.mfaVerifiedAt } : {}),
          ...(patch.accountRole !== undefined ? { accountRole: patch.accountRole as any } : {}),
        },
      });
    } catch {}
  }
}

export async function insertOAuthAuditLogInRepo(
  prisma: PrismaClient,
  input: {
    actorUserId?: string | null;
    clientId?: string | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    metadata?: Record<string, unknown> | null;
  }
): Promise<void> {
  memAuditLogs.unshift({
    ...input,
    createdAt: new Date().toISOString(),
  });
  if (memAuditLogs.length > 500) memAuditLogs.length = 500;

  if (hasDb(prisma)) {
    try {
      await prisma.oAuthAuditLog.create({
        data: {
          actorUserId: input.actorUserId || null,
          clientId: input.clientId || null,
          action: input.action,
          targetType: input.targetType || null,
          targetId: input.targetId || null,
          ip: input.ip || null,
          userAgent: input.userAgent || null,
          metadata: (input.metadata as any) || undefined,
        },
      });
    } catch {}
  }
}
