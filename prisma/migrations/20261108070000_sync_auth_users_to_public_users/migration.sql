-- =========================================================================
-- MIGRATION: 20261108070000_sync_auth_users_to_public_users
-- Sincronización auth.users -> public.users en INSERT *y* UPDATE.
--   * email            (cambio de correo confirmado)
--   * passwordHash     (solo el hash bcrypt; nunca texto plano)
--   * lastLoginAt      (last_sign_in_at)
-- Además: limpia contraseñas en texto plano heredadas y bloquea que el
-- cliente modifique "email"/"passwordHash" directamente en public.users.
-- =========================================================================

-- 1. INSERT: ahora también copia el hash
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, "passwordHash", role, "isActive", "createdAt", "updatedAt")
  VALUES (NEW.id::text, LOWER(NEW.email), NEW.encrypted_password, 'user', true, NOW(), NOW())
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        "passwordHash" = EXCLUDED."passwordHash",
        "updatedAt" = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2. UPDATE: lo que faltaba
CREATE OR REPLACE FUNCTION public.handle_auth_user_updated()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.users u
     SET email          = LOWER(NEW.email),
         "passwordHash" = NEW.encrypted_password,
         "lastLoginAt"  = COALESCE(NEW.last_sign_in_at, u."lastLoginAt"),
         "updatedAt"    = NOW()
   WHERE u.id = NEW.id::text
     AND (   u.email          IS DISTINCT FROM LOWER(NEW.email)
          OR u."passwordHash" IS DISTINCT FROM NEW.encrypted_password
          OR u."lastLoginAt"  IS DISTINCT FROM COALESCE(NEW.last_sign_in_at, u."lastLoginAt"));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
    CREATE TRIGGER on_auth_user_updated
      AFTER UPDATE OF email, encrypted_password, last_sign_in_at ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_updated();
  END IF;
END $$;

-- 3. Backfill: alinear lo que ya está desfasado (incluye el texto plano "123456789")
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    UPDATE public.users u
       SET email          = LOWER(a.email),
           "passwordHash" = a.encrypted_password,
           "updatedAt"    = NOW()
      FROM auth.users a
     WHERE a.id::text = u.id
       AND (u.email IS DISTINCT FROM LOWER(a.email)
            OR u."passwordHash" IS DISTINCT FROM a.encrypted_password);

    -- Filas sin cuenta en auth: no deben conservar una contraseña en texto plano
    UPDATE public.users u
       SET "passwordHash" = NULL
     WHERE NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id::text = u.id)
       AND u."passwordHash" IS NOT NULL
       AND u."passwordHash" NOT LIKE '$2%';
  END IF;
END $$;

-- 4. Guardia: el cliente (rol authenticated) no puede tocar email/passwordHash.
--    Solo cambian vía auth.users (trigger) o vía el servidor (service role / Prisma).
CREATE OR REPLACE FUNCTION public.protect_user_auth_fields()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.email IS DISTINCT FROM OLD.email
       OR NEW."passwordHash" IS DISTINCT FROM OLD."passwordHash" THEN
      RAISE EXCEPTION 'El correo y la contraseña se cambian desde la autenticación, no desde la tabla de usuarios.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_protect_user_auth_fields ON public.users;
CREATE TRIGGER trg_protect_user_auth_fields
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.protect_user_auth_fields();
