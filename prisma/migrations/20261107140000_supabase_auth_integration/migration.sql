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

-- 4. Migrar usuarios existentes en public.users a auth.users automáticamente si aún no están en auth.users
DO $$
DECLARE
  v_user RECORD;
  v_auth_id UUID;
  v_default_password TEXT := 'Lidini2026#Temporal';
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    CREATE EXTENSION IF NOT EXISTS pgcrypto;
    FOR v_user IN SELECT id, email FROM public.users LOOP
      SELECT id INTO v_auth_id FROM auth.users WHERE email = v_user.email;
      
      IF v_auth_id IS NULL THEN
        v_auth_id := gen_random_uuid();
        INSERT INTO auth.users (
          instance_id,
          id,
          aud,
          role,
          email,
          encrypted_password,
          email_confirmed_at,
          created_at,
          updated_at,
          raw_app_meta_data,
          raw_user_meta_data,
          is_super_admin
        ) VALUES (
          '00000000-0000-0000-0000-000000000000',
          v_auth_id,
          'authenticated',
          'authenticated',
          v_user.email,
          crypt(v_default_password, gen_salt('bf')),
          NOW(),
          NOW(),
          NOW(),
          '{"provider":"email","providers":["email"]}',
          '{}',
          false
        );
      END IF;

      -- Actualizar ID en public.users y foreign keys en stores
      IF v_user.id != v_auth_id::text THEN
        UPDATE public.stores SET "userId" = v_auth_id::text WHERE "userId" = v_user.id;
        UPDATE public.users SET id = v_auth_id::text WHERE id = v_user.id;
      END IF;
    END LOOP;
  END IF;
END $$;

