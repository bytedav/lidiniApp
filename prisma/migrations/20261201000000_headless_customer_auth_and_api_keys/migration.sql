-- CreateEnum (idempotent)
DO $$ BEGIN
  CREATE TYPE "StoreApiKeyType" AS ENUM ('secret', 'publishable');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CustomerOtpChannel" AS ENUM ('whatsapp', 'email');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable: store_api_keys
ALTER TABLE "store_api_keys"
  ADD COLUMN IF NOT EXISTS "keyType" "StoreApiKeyType" NOT NULL DEFAULT 'secret',
  ADD COLUMN IF NOT EXISTS "publicKey" TEXT,
  ADD COLUMN IF NOT EXISTS "allowedOrigins" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "store_api_keys_keyType_active_idx"
  ON "store_api_keys"("keyType", "active");

CREATE INDEX IF NOT EXISTS "store_api_keys_keyHash_idx"
  ON "store_api_keys"("keyHash");

-- CreateTable: customer_accounts
CREATE TABLE IF NOT EXISTS "customer_accounts" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "phone" TEXT,
  "phoneVerifiedAt" TIMESTAMPTZ(6),
  "emailNormalized" TEXT,
  "emailVerifiedAt" TIMESTAMPTZ(6),
  "googleSub" TEXT,
  "fullName" TEXT NOT NULL DEFAULT '',
  "avatarUrl" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_accounts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "customer_accounts_phone_key"
  ON "customer_accounts"("phone");

CREATE UNIQUE INDEX IF NOT EXISTS "customer_accounts_emailNormalized_key"
  ON "customer_accounts"("emailNormalized");

CREATE UNIQUE INDEX IF NOT EXISTS "customer_accounts_googleSub_key"
  ON "customer_accounts"("googleSub");

-- AlterTable: store_customers
ALTER TABLE "store_customers"
  ADD COLUMN IF NOT EXISTS "customerAccountId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "store_customers_storeId_customerAccountId_key"
  ON "store_customers"("storeId", "customerAccountId");

CREATE INDEX IF NOT EXISTS "store_customers_customerAccountId_idx"
  ON "store_customers"("customerAccountId");

DO $$ BEGIN
  ALTER TABLE "store_customers"
    ADD CONSTRAINT "store_customers_customerAccountId_fkey"
    FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable: customer_addresses
CREATE TABLE IF NOT EXISTS "customer_addresses" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "customerAccountId" TEXT NOT NULL,
  "label" TEXT NOT NULL DEFAULT 'Casa',
  "recipientName" TEXT NOT NULL DEFAULT '',
  "phone" TEXT NOT NULL DEFAULT '',
  "country" TEXT NOT NULL DEFAULT 'Perú',
  "department" TEXT NOT NULL DEFAULT '',
  "province" TEXT NOT NULL DEFAULT '',
  "district" TEXT NOT NULL DEFAULT '',
  "addressLine" TEXT NOT NULL,
  "reference" TEXT NOT NULL DEFAULT '',
  "postalCode" TEXT NOT NULL DEFAULT '',
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "customer_addresses_customerAccountId_isDefault_idx"
  ON "customer_addresses"("customerAccountId", "isDefault");

DO $$ BEGIN
  ALTER TABLE "customer_addresses"
    ADD CONSTRAINT "customer_addresses_customerAccountId_fkey"
    FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable: customer_otp_challenges
CREATE TABLE IF NOT EXISTS "customer_otp_challenges" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "channel" "CustomerOtpChannel" NOT NULL,
  "destination" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "consumedAt" TIMESTAMPTZ(6),
  "ipHash" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_otp_challenges_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "customer_otp_challenges_storeId_destination_createdAt_idx"
  ON "customer_otp_challenges"("storeId", "destination", "createdAt");

CREATE INDEX IF NOT EXISTS "customer_otp_challenges_expiresAt_idx"
  ON "customer_otp_challenges"("expiresAt");

DO $$ BEGIN
  ALTER TABLE "customer_otp_challenges"
    ADD CONSTRAINT "customer_otp_challenges_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "stores"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable: customer_sessions
CREATE TABLE IF NOT EXISTS "customer_sessions" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "tokenHash" TEXT NOT NULL,
  "customerAccountId" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "revokedAt" TIMESTAMPTZ(6),
  "userAgent" TEXT,
  "ipHash" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "customer_sessions_tokenHash_key"
  ON "customer_sessions"("tokenHash");

CREATE INDEX IF NOT EXISTS "customer_sessions_customerAccountId_storeId_idx"
  ON "customer_sessions"("customerAccountId", "storeId");

CREATE INDEX IF NOT EXISTS "customer_sessions_storeId_expiresAt_idx"
  ON "customer_sessions"("storeId", "expiresAt");

DO $$ BEGIN
  ALTER TABLE "customer_sessions"
    ADD CONSTRAINT "customer_sessions_customerAccountId_fkey"
    FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "customer_sessions"
    ADD CONSTRAINT "customer_sessions_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "stores"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable: customer_oauth_codes
CREATE TABLE IF NOT EXISTS "customer_oauth_codes" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "codeHash" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "customerAccountId" TEXT NOT NULL,
  "redirectUri" TEXT NOT NULL,
  "codeChallenge" TEXT NOT NULL,
  "codeChallengeMethod" TEXT NOT NULL DEFAULT 'S256',
  "scope" TEXT NOT NULL DEFAULT 'profile addresses orders',
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "usedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_oauth_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "customer_oauth_codes_codeHash_key"
  ON "customer_oauth_codes"("codeHash");

CREATE INDEX IF NOT EXISTS "customer_oauth_codes_storeId_createdAt_idx"
  ON "customer_oauth_codes"("storeId", "createdAt");

CREATE INDEX IF NOT EXISTS "customer_oauth_codes_expiresAt_idx"
  ON "customer_oauth_codes"("expiresAt");

DO $$ BEGIN
  ALTER TABLE "customer_oauth_codes"
    ADD CONSTRAINT "customer_oauth_codes_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "stores"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "customer_oauth_codes"
    ADD CONSTRAINT "customer_oauth_codes_customerAccountId_fkey"
    FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Row-Level Security: acceso exclusivo desde backend Prisma (sin acceso directo para anon/authenticated)
ALTER TABLE "customer_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_addresses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_otp_challenges" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_oauth_codes" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  REVOKE ALL ON TABLE "customer_accounts" FROM anon, authenticated;
  REVOKE ALL ON TABLE "customer_addresses" FROM anon, authenticated;
  REVOKE ALL ON TABLE "customer_otp_challenges" FROM anon, authenticated;
  REVOKE ALL ON TABLE "customer_sessions" FROM anon, authenticated;
  REVOKE ALL ON TABLE "customer_oauth_codes" FROM anon, authenticated;
EXCEPTION
  WHEN undefined_object THEN NULL;
END $$;
