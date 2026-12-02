-- Migración OIDC / OAuth 2.1 IdP y separación por subdominios
-- Crea roles de cuenta, campos MFA en users y tablas:
-- oauth_clients, idp_sessions, authorization_codes, oauth_tokens,
-- oauth_consents, oidc_signing_keys, oauth_audit_logs

DO $$ BEGIN
  CREATE TYPE "AccountRole" AS ENUM ('owner', 'staff', 'customer', 'super_admin');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "accountRole" "AccountRole" NOT NULL DEFAULT 'owner',
  ADD COLUMN IF NOT EXISTS "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "mfaSecretEncrypted" TEXT,
  ADD COLUMN IF NOT EXISTS "mfaVerifiedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMPTZ(6);

-- Sincronizar super_admin para cuentas existentes con rol admin/superadmin
UPDATE "users"
SET "accountRole" = 'super_admin'
WHERE "role" IN ('admin', 'superadmin') AND "accountRole" <> 'super_admin';

CREATE TABLE IF NOT EXISTS "oauth_clients" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "clientId" TEXT NOT NULL,
  "clientSecretHash" TEXT,
  "name" TEXT NOT NULL,
  "logoUrl" TEXT,
  "redirectUris" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "postLogoutRedirectUris" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "allowedScopes" TEXT[] NOT NULL DEFAULT ARRAY['openid', 'profile', 'email']::TEXT[],
  "firstParty" BOOLEAN NOT NULL DEFAULT false,
  "isDynamic" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oauth_clients_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "oauth_clients_clientId_key" ON "oauth_clients"("clientId");
CREATE INDEX IF NOT EXISTS "oauth_clients_firstParty_isActive_idx" ON "oauth_clients"("firstParty", "isActive");

CREATE TABLE IF NOT EXISTS "idp_sessions" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "tokenHash" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "authTime" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "mfaVerifiedAt" TIMESTAMPTZ(6),
  "amr" TEXT[] NOT NULL DEFAULT ARRAY['pwd']::TEXT[],
  "userAgent" TEXT,
  "ipHash" TEXT,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "revokedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "idp_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "idp_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "idp_sessions_tokenHash_key" ON "idp_sessions"("tokenHash");
CREATE INDEX IF NOT EXISTS "idp_sessions_userId_expiresAt_idx" ON "idp_sessions"("userId", "expiresAt");

CREATE TABLE IF NOT EXISTS "authorization_codes" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "codeHash" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "storeId" TEXT,
  "redirectUri" TEXT NOT NULL,
  "codeChallenge" TEXT NOT NULL,
  "codeChallengeMethod" TEXT NOT NULL DEFAULT 'S256',
  "state" TEXT,
  "nonce" TEXT,
  "scope" TEXT NOT NULL DEFAULT 'openid profile email',
  "resource" TEXT,
  "acr" TEXT,
  "amr" TEXT[] NOT NULL DEFAULT ARRAY['pwd']::TEXT[],
  "authTime" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "usedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "authorization_codes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "authorization_codes_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("clientId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "authorization_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "authorization_codes_codeHash_key" ON "authorization_codes"("codeHash");
CREATE INDEX IF NOT EXISTS "authorization_codes_clientId_userId_idx" ON "authorization_codes"("clientId", "userId");
CREATE INDEX IF NOT EXISTS "authorization_codes_expiresAt_idx" ON "authorization_codes"("expiresAt");

CREATE TABLE IF NOT EXISTS "oauth_tokens" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "tokenHash" TEXT NOT NULL,
  "tokenType" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "storeId" TEXT,
  "scope" TEXT NOT NULL DEFAULT 'openid profile email',
  "resource" TEXT,
  "rotatedFromId" TEXT,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "revokedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oauth_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oauth_tokens_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("clientId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "oauth_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "oauth_tokens_tokenHash_key" ON "oauth_tokens"("tokenHash");
CREATE INDEX IF NOT EXISTS "oauth_tokens_familyId_idx" ON "oauth_tokens"("familyId");
CREATE INDEX IF NOT EXISTS "oauth_tokens_clientId_userId_idx" ON "oauth_tokens"("clientId", "userId");
CREATE INDEX IF NOT EXISTS "oauth_tokens_expiresAt_idx" ON "oauth_tokens"("expiresAt");

CREATE TABLE IF NOT EXISTS "oauth_consents" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "userId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "storeId" TEXT,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "grantedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMPTZ(6),
  CONSTRAINT "oauth_consents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oauth_consents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "oauth_consents_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("clientId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "oauth_consents_userId_clientId_key" ON "oauth_consents"("userId", "clientId");
CREATE INDEX IF NOT EXISTS "oauth_consents_clientId_idx" ON "oauth_consents"("clientId");

CREATE TABLE IF NOT EXISTS "oidc_signing_keys" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "kid" TEXT NOT NULL,
  "algorithm" TEXT NOT NULL DEFAULT 'RS256',
  "publicJwk" JSONB NOT NULL,
  "privatePemEncrypted" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oidc_signing_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "oidc_signing_keys_kid_key" ON "oidc_signing_keys"("kid");
CREATE INDEX IF NOT EXISTS "oidc_signing_keys_isActive_createdAt_idx" ON "oidc_signing_keys"("isActive", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS "oauth_audit_logs" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "actorUserId" TEXT,
  "clientId" TEXT,
  "action" TEXT NOT NULL,
  "targetType" TEXT,
  "targetId" TEXT,
  "ip" TEXT,
  "userAgent" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oauth_audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "oauth_audit_logs_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "oauth_audit_logs_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("clientId") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "oauth_audit_logs_actorUserId_createdAt_idx" ON "oauth_audit_logs"("actorUserId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "oauth_audit_logs_clientId_createdAt_idx" ON "oauth_audit_logs"("clientId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "oauth_audit_logs_action_createdAt_idx" ON "oauth_audit_logs"("action", "createdAt" DESC);

-- Seed inicial de clientes OAuth de primera parte (app.lidini.com y admin.lidini.com)
INSERT INTO "oauth_clients" (
  "clientId",
  "clientSecretHash",
  "name",
  "logoUrl",
  "redirectUris",
  "postLogoutRedirectUris",
  "allowedScopes",
  "firstParty",
  "isDynamic",
  "isActive"
)
VALUES
  (
    'lidini-app',
    NULL,
    'Lidini Panel Comercial',
    '/icon.svg',
    ARRAY[
      'https://app.lidini.com/api/auth/oidc/callback',
      'http://app.localhost:3000/api/auth/oidc/callback'
    ],
    ARRAY[
      'https://app.lidini.com',
      'https://app.lidini.com/',
      'http://app.localhost:3000',
      'http://app.localhost:3000/'
    ],
    ARRAY['openid', 'profile', 'email', 'offline_access', 'store:read', 'store:write'],
    true,
    false,
    true
  ),
  (
    'lidini-admin',
    NULL,
    'Lidini Super Admin',
    '/icon.svg',
    ARRAY[
      'https://admin.lidini.com/api/auth/oidc/callback',
      'http://admin.localhost:3000/api/auth/oidc/callback'
    ],
    ARRAY[
      'https://admin.lidini.com',
      'https://admin.lidini.com/',
      'http://admin.localhost:3000',
      'http://admin.localhost:3000/'
    ],
    ARRAY['openid', 'profile', 'email', 'offline_access', 'admin:super'],
    true,
    false,
    true
  )
ON CONFLICT ("clientId") DO NOTHING;
