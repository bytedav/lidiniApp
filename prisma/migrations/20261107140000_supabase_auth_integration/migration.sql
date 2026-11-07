-- =========================================================================
-- MIGRATION: 20261107140000_supabase_auth_integration
-- 1. Eliminar columna passwordHash de users
-- 2. Vincular public.users.id con auth.users.id
-- 3. Trigger on_auth_user_created para auto-crear fila en public.users
-- =========================================================================

-- 1. Eliminar columna passwordHash
ALTER TABLE "users" DROP COLUMN IF EXISTS "passwordHash";

-- 2. Vincular public.users con auth.users si existe el esquema auth
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_id_fkey') THEN
      ALTER TABLE "public"."users" 
        ADD CONSTRAINT "users_id_fkey" 
        FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
    END IF;
  END IF;
END $$;

-- 3. Trigger en auth.users para auto-crear el registro en public.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
  VALUES (
    NEW.id,
    NEW.email,
    'user'::"Role",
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
