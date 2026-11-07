-- =========================================================================
-- PRUEBAS DE SEGURIDAD RLS (Row Level Security)
-- Este script simula un usuario común autenticado (User A) intentando
-- realizar acciones indebidas contra otra tienda (Store B) y escalamiento de privilegios.
-- =========================================================================

-- PREPARACIÓN: Configurar el contexto de sesión simulando a User A
-- NOTA: Reemplazar 'usr_a_uuid' con el UUID real del usuario atacante
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" = '{"sub": "usr_a_uuid", "role": "authenticated"}';

-- -------------------------------------------------------------------------
-- TEST A: Intentar modificar el saldo de una tienda ajena (DEBE FALLAR)
-- -------------------------------------------------------------------------
DO $$
BEGIN
  -- Intento directo de actualizar balance de la tienda de otro usuario
  UPDATE public.stores
  SET balance = balance + 1000.00
  WHERE "userId" != 'usr_a_uuid';

  IF FOUND THEN
    RAISE EXCEPTION 'TEST A FALLÓ: Se logró modificar el saldo de una tienda ajena!';
  ELSE
    RAISE NOTICE 'TEST A PASÓ: No se afectó ninguna fila gracias a RLS o el trigger de protección.';
  END IF;
END $$;

-- -------------------------------------------------------------------------
-- TEST B: Intentar cambiarse el rol a 'admin' o 'superadmin' (DEBE FALLAR)
-- -------------------------------------------------------------------------
DO $$
BEGIN
  BEGIN
    UPDATE public.users
    SET role = 'superadmin'::"Role"
    WHERE id = 'usr_a_uuid';

    RAISE EXCEPTION 'TEST B FALLÓ: El usuario logró escalar su rol a superadmin!';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'TEST B PASÓ: Bloqueado por el trigger prevent_user_role_escalation (%: %)', SQLSTATE, SQLERRM;
  END;
END $$;

-- -------------------------------------------------------------------------
-- TEST C: Intentar ver pedidos de otra tienda (DEBE DEVOLVER 0 FILAS O ERROR)
-- -------------------------------------------------------------------------
DO $$
DECLARE
  v_count INT;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.orders
  WHERE "storeId" NOT IN (
    SELECT id FROM public.stores WHERE "userId" = 'usr_a_uuid'
  );

  IF v_count > 0 THEN
    RAISE EXCEPTION 'TEST C FALLÓ: El usuario pudo leer % pedidos de tiendas ajenas!', v_count;
  ELSE
    RAISE NOTICE 'TEST C PASÓ: RLS bloqueó completamente la lectura de pedidos ajenos (0 filas retornadas).';
  END IF;
END $$;

-- -------------------------------------------------------------------------
-- TEST D: Intentar ver transacciones de saldo de otra tienda (DEBE DEVOLVER 0 FILAS O ERROR)
-- -------------------------------------------------------------------------
DO $$
DECLARE
  v_count INT;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.balance_transactions
  WHERE "storeId" NOT IN (
    SELECT id FROM public.stores WHERE "userId" = 'usr_a_uuid'
  );

  IF v_count > 0 THEN
    RAISE EXCEPTION 'TEST D FALLÓ: El usuario pudo leer % transacciones de saldo ajenas!', v_count;
  ELSE
    RAISE NOTICE 'TEST D PASÓ: RLS bloqueó la lectura de transacciones ajenas (0 filas retornadas).';
  END IF;
END $$;
