-- =========================================================================
-- MIGRATION: 20261107170000_core_auth_users_and_fk
-- 1. Homologación de columnas y tipos en public.users
-- 2. FKs con ON UPDATE CASCADE para integridad referencial
-- 3. Trigger on_auth_user_created para sincronizar auth.users -> public.users
-- 4. Invalidación de contraseñas temporales en auth.users
-- =========================================================================

-- 1. Asegurar tipo ENUM Role si no existe
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'Role') THEN
    CREATE TYPE "Role" AS ENUM ('user', 'admin', 'superadmin');
  END IF;
END $$;

-- 2. Asegurar columnas administrativas en public.users
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "role" TEXT NOT NULL DEFAULT 'user';
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3);

-- Asegurar restricción de valores válidos para role
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_role_check'
  ) THEN
    ALTER TABLE "public"."users" 
      ADD CONSTRAINT "users_role_check" 
      CHECK (role IN ('user', 'admin', 'superadmin'));
  END IF;
END $$;

-- 3. Configurar ON UPDATE CASCADE en todas las llaves foráneas que apuntan a public.users(id)
-- A. stores.userId -> users.id
ALTER TABLE "public"."stores" DROP CONSTRAINT IF EXISTS "stores_userId_fkey";
ALTER TABLE "public"."stores" 
  ADD CONSTRAINT "stores_userId_fkey" 
  FOREIGN KEY ("userId") REFERENCES "public"."users"("id") 
  ON UPDATE CASCADE ON DELETE RESTRICT;

-- B. feedbacks.userId -> users.id
ALTER TABLE "public"."feedbacks" DROP CONSTRAINT IF EXISTS "feedbacks_userId_fkey";
ALTER TABLE "public"."feedbacks" 
  ADD CONSTRAINT "feedbacks_userId_fkey" 
  FOREIGN KEY ("userId") REFERENCES "public"."users"("id") 
  ON UPDATE CASCADE ON DELETE SET NULL;

-- C. balance_transactions.adminUserId -> users.id
ALTER TABLE "public"."balance_transactions" DROP CONSTRAINT IF EXISTS "balance_transactions_adminUserId_fkey";
ALTER TABLE "public"."balance_transactions" 
  ADD CONSTRAINT "balance_transactions_adminUserId_fkey" 
  FOREIGN KEY ("adminUserId") REFERENCES "public"."users"("id") 
  ON UPDATE CASCADE ON DELETE SET NULL;

-- D. news.authorId -> users.id
ALTER TABLE "public"."news" DROP CONSTRAINT IF EXISTS "news_authorId_fkey";
ALTER TABLE "public"."news" 
  ADD CONSTRAINT "news_authorId_fkey" 
  FOREIGN KEY ("authorId") REFERENCES "public"."users"("id") 
  ON UPDATE CASCADE ON DELETE SET NULL;

-- E. admin_audit_logs.adminUserId -> users.id
ALTER TABLE "public"."admin_audit_logs" DROP CONSTRAINT IF EXISTS "admin_audit_logs_adminUserId_fkey";
ALTER TABLE "public"."admin_audit_logs" 
  ADD CONSTRAINT "admin_audit_logs_adminUserId_fkey" 
  FOREIGN KEY ("adminUserId") REFERENCES "public"."users"("id") 
  ON UPDATE CASCADE ON DELETE SET NULL;

-- 4. Trigger en auth.users para auto-crear e insertar en public.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
  VALUES (
    NEW.id::text,
    LOWER(NEW.email),
    'user',
    true,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      "updatedAt" = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $$;

-- 5. Invalidación preventiva de contraseñas temporales conocidas en auth.users
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    CREATE EXTENSION IF NOT EXISTS pgcrypto;
    -- Si algún usuario fue creado con la contraseña fija 'Lidini2026#Temporal', se sobreescribe con hash aleatorio seguro
    UPDATE auth.users 
    SET encrypted_password = crypt(encode(gen_random_bytes(32), 'hex'), gen_salt('bf')),
        updated_at = NOW()
    WHERE encrypted_password = crypt('Lidini2026#Temporal', encrypted_password);
  END IF;
END $$;
