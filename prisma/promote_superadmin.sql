-- =========================================================================
-- Script SQL de Conveniencia: Promover Usuario a Superadministrador
-- =========================================================================
-- Ejecuta este script en el editor SQL de Supabase para otorgar permisos de
-- SuperAdmin a tu cuenta de correo electrónico.
-- =========================================================================

-- Reemplaza 'tu_email@ejemplo.com' con tu correo real de acceso:
DO $$
DECLARE
  v_target_email TEXT := 'tu_email@ejemplo.com'; -- <--- REEMPLAZA CON EL CORREO DEL ADMINISTRADOR
  v_user_id TEXT;
BEGIN
  -- 1. Buscar el usuario por email
  SELECT id INTO v_user_id FROM public.users WHERE LOWER(email) = LOWER(v_target_email);

  IF v_user_id IS NULL THEN
    RAISE NOTICE 'No se encontró el usuario con email: %. Verifique que se haya registrado previamente.', v_target_email;
  ELSE
    -- 2. Actualizar el rol a superadmin y asegurar isActive = true
    UPDATE public.users
    SET 
      role = 'superadmin',
      "isActive" = true,
      notes = COALESCE(notes || E'\n', '') || 'Promovido a SuperAdmin el ' || NOW()::TEXT,
      "updatedAt" = NOW()
    WHERE id = v_user_id;

    RAISE NOTICE '¡Éxito! El usuario % (ID: %) ha sido promovido a superadmin.', v_target_email, v_user_id;
  END IF;
END $$;

-- Consulta de verificación:
SELECT id, email, role, "isActive", "createdAt" 
FROM public.users 
WHERE role IN ('admin', 'superadmin');
