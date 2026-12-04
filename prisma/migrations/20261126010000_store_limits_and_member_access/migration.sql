-- Add AdminAuditAction enum value for managing store access/members
ALTER TYPE "AdminAuditAction" ADD VALUE IF NOT EXISTS 'GESTIONAR_MIEMBRO_TIENDA';

-- 1. Add storeLimit to plans (1 for Free Plan, NULL = unlimited for paid plans by default)
ALTER TABLE "plans"
  ADD COLUMN IF NOT EXISTS "storeLimit" INTEGER;

UPDATE "plans"
SET "storeLimit" = 1
WHERE LOWER("planKey") = 'gratuito' AND "storeLimit" IS NULL;

-- 2. Enhance store_members to link to users, track granter and acceptance timestamp
ALTER TABLE "store_members"
  ADD COLUMN IF NOT EXISTS "userId" TEXT,
  ADD COLUMN IF NOT EXISTS "grantedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "acceptedAt" TIMESTAMPTZ(6);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'store_members_userId_fkey'
  ) THEN
    ALTER TABLE "store_members"
      ADD CONSTRAINT "store_members_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'store_members_grantedByUserId_fkey'
  ) THEN
    ALTER TABLE "store_members"
      ADD CONSTRAINT "store_members_grantedByUserId_fkey"
      FOREIGN KEY ("grantedByUserId") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "store_members_userId_idx" ON "store_members"("userId");
CREATE INDEX IF NOT EXISTS "store_members_email_idx" ON "store_members"("email");

-- Normalize emails & backfill userId and acceptedAt on existing rows
UPDATE "store_members" sm
SET "email" = LOWER(BTRIM(sm."email"))
WHERE sm."email" IS NOT NULL AND sm."email" <> LOWER(BTRIM(sm."email"));

UPDATE "store_members" sm
SET "userId" = u."id"
FROM "users" u
WHERE sm."userId" IS NULL
  AND LOWER(BTRIM(sm."email")) = LOWER(BTRIM(u."email"));

UPDATE "store_members"
SET "acceptedAt" = COALESCE("acceptedAt", "createdAt", NOW())
WHERE LOWER("status") = 'active' AND "acceptedAt" IS NULL;

-- Allow authenticated users in RLS to also read their own membership rows
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'store_members' AND c.relrowsecurity = true
  ) THEN
    DROP POLICY IF EXISTS "store_members_read_own" ON public."store_members";
    CREATE POLICY "store_members_read_own"
      ON public."store_members"
      FOR SELECT
      TO authenticated
      USING (
        "userId" = auth.uid()::text
        OR LOWER("email") = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
      );
  END IF;
END $$;
