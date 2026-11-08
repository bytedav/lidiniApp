-- =========================================================================
-- MIGRATION: 20261108100000_sync_store_email_on_account_email_change
-- Cuando Supabase Auth CONFIRMA un cambio de correo (auth.users.email),
-- además de public.users se actualiza stores.email, pero SOLO si el correo
-- de la tienda era el mismo que el de la cuenta (si el comercio puso un
-- correo de negocio distinto a propósito, no se pisa).
-- =========================================================================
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

  IF LOWER(NEW.email) IS DISTINCT FROM LOWER(OLD.email) THEN
    UPDATE public.stores s
       SET email = LOWER(NEW.email),
           "updatedAt" = NOW()
     WHERE s."userId"::text = NEW.id::text
       AND LOWER(s.email) = LOWER(OLD.email);
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
