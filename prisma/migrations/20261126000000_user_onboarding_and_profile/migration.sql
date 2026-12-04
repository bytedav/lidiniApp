-- User Onboarding, Contact Capture & Business Personalization Migration
-- 1. Add fullName, phone, phoneCountryCode, onboardingCompletedAt columns on users
-- 2. Create user_onboarding_profiles table linked to users & stores
-- 3. Ensure core onboarding industries exist in business_categories without breaking existing rubros

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "fullName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "phone" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "phoneCountryCode" TEXT NOT NULL DEFAULT '+51',
  ADD COLUMN IF NOT EXISTS "onboardingCompletedAt" TIMESTAMPTZ(6);

CREATE TABLE IF NOT EXISTS "user_onboarding_profiles" (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "userId" TEXT NOT NULL,
  "storeId" TEXT,
  "salesChannels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "dailyOrdersRange" TEXT NOT NULL DEFAULT '',
  "businessModel" TEXT NOT NULL DEFAULT '',
  "catalogSizeRange" TEXT NOT NULL DEFAULT '',
  "monthlyAdSpendRange" TEXT NOT NULL DEFAULT '',
  "acquisitionSource" TEXT NOT NULL DEFAULT '',
  "acquisitionOtherDetail" TEXT,
  "whatsappOnboardingOptIn" BOOLEAN NOT NULL DEFAULT true,
  "completedSteps" INTEGER NOT NULL DEFAULT 0,
  "completedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_onboarding_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_onboarding_profiles_userId_key"
  ON "user_onboarding_profiles"("userId");

CREATE INDEX IF NOT EXISTS "user_onboarding_profiles_storeId_idx"
  ON "user_onboarding_profiles"("storeId");

CREATE INDEX IF NOT EXISTS "user_onboarding_profiles_acquisitionSource_idx"
  ON "user_onboarding_profiles"("acquisitionSource");

CREATE INDEX IF NOT EXISTS "user_onboarding_profiles_completedAt_idx"
  ON "user_onboarding_profiles"("completedAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_onboarding_profiles_userId_fkey'
  ) THEN
    ALTER TABLE "user_onboarding_profiles"
      ADD CONSTRAINT "user_onboarding_profiles_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_onboarding_profiles_storeId_fkey'
  ) THEN
    ALTER TABLE "user_onboarding_profiles"
      ADD CONSTRAINT "user_onboarding_profiles_storeId_fkey"
      FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

ALTER TABLE "user_onboarding_profiles" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_onboarding_profiles'
      AND policyname = 'Users manage own onboarding profile'
  ) THEN
    CREATE POLICY "Users manage own onboarding profile"
      ON "user_onboarding_profiles"
      FOR ALL
      TO authenticated
      USING (auth.uid()::text = "userId")
      WITH CHECK (auth.uid()::text = "userId");
  END IF;
END
$$;

INSERT INTO "business_categories" ("id", "name", "sortOrder", "isActive")
VALUES
  ('rubro_suplementos_bienestar', 'Suplementos y Bienestar', 29, true),
  ('rubro_tienda_productos_variados', 'Tienda de productos variados', 30, true),
  ('rubro_mayorista', 'Mayorista', 31, true),
  ('rubro_cursos_productos_digitales', 'Cursos y productos digitales', 32, true),
  ('rubro_restaurantes_inmobiliarias_servicios', 'Restaurantes, inmobiliarias, consultorías y servicios', 33, true)
ON CONFLICT ("name") DO NOTHING;
