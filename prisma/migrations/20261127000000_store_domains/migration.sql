-- CreateEnum (idempotent)
DO $$ BEGIN
  CREATE TYPE "StoreDomainType" AS ENUM ('subdominio', 'personalizado');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "StoreDomainStatus" AS ENUM ('pendiente', 'activo', 'error');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "StoreDomainSslStatus" AS ENUM ('pendiente', 'validando', 'activo', 'error');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable: add customDomainLimit per plan
ALTER TABLE "plans"
  ADD COLUMN IF NOT EXISTS "customDomainLimit" INTEGER NOT NULL DEFAULT 0;

UPDATE "plans"
  SET "customDomainLimit" = 5
  WHERE LOWER("planKey") = 'premium' AND "customDomainLimit" = 0;

-- CreateTable
CREATE TABLE IF NOT EXISTS "store_domains" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "tipo" "StoreDomainType" NOT NULL,
  "hostname" TEXT NOT NULL,
  "cfCustomHostnameId" TEXT,
  "estado" "StoreDomainStatus" NOT NULL DEFAULT 'pendiente',
  "sslEstado" "StoreDomainSslStatus" NOT NULL DEFAULT 'pendiente',
  "verificacionDetalle" JSONB,
  "errorMensaje" TEXT,
  "canonicalRedirect" BOOLEAN NOT NULL DEFAULT false,
  "creadoEn" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "verificadoEn" TIMESTAMPTZ(6),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "store_domains_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "store_domains_hostname_key" ON "store_domains"("hostname");

CREATE INDEX IF NOT EXISTS "store_domains_storeId_idx" ON "store_domains"("storeId");

CREATE INDEX IF NOT EXISTS "store_domains_storeId_tipo_idx" ON "store_domains"("storeId", "tipo");

-- AddForeignKey (idempotent)
DO $$ BEGIN
  ALTER TABLE "store_domains"
    ADD CONSTRAINT "store_domains_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "stores"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Row-Level Security (Supabase multi-tenant isolation)
ALTER TABLE "store_domains" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_domains_tenant_select" ON "store_domains";
CREATE POLICY "store_domains_tenant_select"
  ON "store_domains"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "stores" s
      WHERE s."id" = "store_domains"."storeId"
        AND (
          s."userId" = auth.uid()::text
          OR EXISTS (
            SELECT 1 FROM "store_members" sm
            WHERE sm."storeId" = s."id"
              AND sm."userId" = auth.uid()::text
              AND sm."status" = 'active'
          )
        )
    )
  );

DROP POLICY IF EXISTS "store_domains_owner_manage" ON "store_domains";
CREATE POLICY "store_domains_owner_manage"
  ON "store_domains"
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM "stores" s
      WHERE s."id" = "store_domains"."storeId"
        AND s."userId" = auth.uid()::text
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "stores" s
      WHERE s."id" = "store_domains"."storeId"
        AND s."userId" = auth.uid()::text
    )
  );
