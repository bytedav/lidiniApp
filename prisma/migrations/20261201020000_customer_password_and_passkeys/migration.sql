-- AlterTable: customer_accounts (soporte de contraseña propia scrypt)
ALTER TABLE "customer_accounts"
  ADD COLUMN IF NOT EXISTS "passwordHash" TEXT,
  ADD COLUMN IF NOT EXISTS "passwordUpdatedAt" TIMESTAMPTZ(6);

-- CreateTable: customer_passkeys (WebAuthn / FIDO2 Passkeys del comprador)
CREATE TABLE IF NOT EXISTS "customer_passkeys" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "customerAccountId" TEXT NOT NULL,
  "credentialId" TEXT NOT NULL,
  "publicKey" BYTEA NOT NULL,
  "counter" BIGINT NOT NULL DEFAULT 0,
  "deviceType" TEXT NOT NULL DEFAULT 'singleDevice',
  "backedUp" BOOLEAN NOT NULL DEFAULT false,
  "transports" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "rpId" TEXT NOT NULL,
  "friendlyName" TEXT NOT NULL DEFAULT '',
  "lastUsedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_passkeys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "customer_passkeys_credentialId_key"
  ON "customer_passkeys"("credentialId");

CREATE INDEX IF NOT EXISTS "customer_passkeys_customerAccountId_idx"
  ON "customer_passkeys"("customerAccountId");

DO $$ BEGIN
  ALTER TABLE "customer_passkeys"
    ADD CONSTRAINT "customer_passkeys_customerAccountId_fkey"
    FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Row-Level Security: acceso exclusivo desde backend Prisma
ALTER TABLE "customer_passkeys" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  REVOKE ALL ON TABLE "customer_passkeys" FROM anon, authenticated;
EXCEPTION
  WHEN undefined_object THEN NULL;
END $$;
