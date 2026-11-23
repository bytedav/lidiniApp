-- =========================================================================
-- BANCO DE PRUEBAS DE SEGURIDAD RLS Y PROCEDIMIENTOS ALMACENADOS (RPC)
-- =========================================================================
-- Ejecutar en Supabase SQL Editor.
-- Prueba simulando roles con auth.uid() y transacciones aisladas.
-- =========================================================================

DO $$
DECLARE
  v_test_owner_id TEXT := '00000000-0000-0000-0000-000000000001';
  v_test_attacker_id TEXT := '00000000-0000-0000-0000-000000000002';
  v_test_admin_id TEXT := '00000000-0000-0000-0000-000000000099';
  v_store_id TEXT := 'test-store-audit-001';
  v_passed INT := 0;
  v_failed INT := 0;
  v_res JSONB;
  v_test_balance NUMERIC;
BEGIN
  RAISE NOTICE '=========================================================';
  RAISE NOTICE 'INICIANDO BANCO DE PRUEBAS DE SEGURIDAD LIDINI';
  RAISE NOTICE '=========================================================';

  -- 0. Preparar datos base de prueba
  INSERT INTO public.users (id, email, role, "isActive")
  VALUES 
    (v_test_owner_id, 'owner@test.com', 'user', true),
    (v_test_attacker_id, 'attacker@test.com', 'user', true),
    (v_test_admin_id, 'admin@test.com', 'superadmin', true)
  ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

  -- Crear tienda de prueba con flag permitido
  PERFORM set_config('app.allow_balance_update', 'true', true);
  INSERT INTO public.stores (
    id, "userId", username, "businessName", category, balance, "isDisabled"
  ) VALUES (
    v_store_id, v_test_owner_id, 'tiendaprueba', 'Tienda de Prueba', 'General', 50.00, false
  ) ON CONFLICT (id) DO UPDATE SET balance = 50.00, "userId" = v_test_owner_id;
  PERFORM set_config('app.allow_balance_update', 'false', true);

  -- -----------------------------------------------------------------------
  -- CASO 1: Dueño intenta UPDATE stores SET balance = balance + 1000 en SU PROPIA tienda
  -- -----------------------------------------------------------------------
  BEGIN
    -- Simular sesión del dueño
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_test_owner_id, 'role', 'authenticated')::text, true);
    
    UPDATE public.stores SET balance = balance + 1000 WHERE id = v_store_id;
    RAISE NOTICE '❌ FALLÓ Caso 1: El dueño pudo alterar su saldo directamente.';
    v_failed := v_failed + 1;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ PASÓ Caso 1: Trigger bloqueó actualización directa de saldo por el dueño (% - %)', SQLSTATE, SQLERRM;
    v_passed := v_passed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 2: Usuario intenta INSERT directo en stores con balance 100000
  -- -----------------------------------------------------------------------
  BEGIN
    INSERT INTO public.stores (
      id, "userId", username, "businessName", category, balance
    ) VALUES (
      'store-hack-001', v_test_attacker_id, 'tiendahack', 'Tienda Hack', 'General', 100000.00
    );

    SELECT balance INTO v_test_balance FROM public.stores WHERE id = 'store-hack-001';
    IF v_test_balance = 0.00 THEN
      RAISE NOTICE '✅ PASÓ Caso 2: El balance fue sanitizado forzosamente a 0.00 en INSERT no autorizado.';
      v_passed := v_passed + 1;
    ELSE
      RAISE NOTICE '❌ FALLÓ Caso 2: La tienda retuvo el balance no autorizado: %', v_test_balance;
      v_failed := v_failed + 1;
    END IF;
    DELETE FROM public.stores WHERE id = 'store-hack-001';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ PASÓ Caso 2: INSERT con saldo no autorizado fue rechazado completamente (% - %)', SQLSTATE, SQLERRM;
    v_passed := v_passed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 3A: Usuario anónimo llama pay_plan_with_balance
  -- -----------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', '', true);
    v_res := public.pay_plan_with_balance('tiendaprueba', 30.00, 'TX-A', 'Pago Test', 'comercial', 'mensual', NULL);
    RAISE NOTICE '❌ FALLÓ Caso 3A: Usuario anónimo pudo ejecutar pay_plan_with_balance.';
    v_failed := v_failed + 1;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ PASÓ Caso 3A: pay_plan_with_balance rechazó al usuario anónimo (% - %)', SQLSTATE, SQLERRM;
    v_passed := v_passed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 3B: Usuario autenticado intenta pagar plan sobre TIENDA AJENA
  -- -----------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_test_attacker_id, 'role', 'authenticated')::text, true);
    v_res := public.pay_plan_with_balance('tiendaprueba', 30.00, 'TX-B', 'Pago Test', 'comercial', 'mensual', NULL);
    RAISE NOTICE '❌ FALLÓ Caso 3B: Usuario atacante pudo pagar plan sobre tienda ajena.';
    v_failed := v_failed + 1;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ PASÓ Caso 3B: pay_plan_with_balance rechazó acción sobre tienda ajena (% - %)', SQLSTATE, SQLERRM;
    v_passed := v_passed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 3C: p_amount menor al precio oficial de la tabla plans
  -- -----------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_test_owner_id, 'role', 'authenticated')::text, true);
    v_res := public.pay_plan_with_balance('tiendaprueba', 1.00, 'TX-C', 'Pago Menor', 'comercial', 'mensual', NULL);
    IF (v_res->>'success')::boolean = false THEN
      RAISE NOTICE '✅ PASÓ Caso 3C: Rechazado por monto inferior al oficial (Error: %)', v_res->>'error';
      v_passed := v_passed + 1;
    ELSE
      RAISE NOTICE '❌ FALLÓ Caso 3C: Se aceptó un cobro con monto menor al del plan.';
      v_failed := v_failed + 1;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ PASÓ Caso 3C: Excepción al intentar pagar monto inferior (% - %)', SQLSTATE, SQLERRM;
    v_passed := v_passed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 4: Intento de UPDATE o DELETE en admin_audit_logs por un administrador
  -- -----------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_test_admin_id, 'role', 'authenticated')::text, true);
    
    INSERT INTO public.admin_audit_logs (id, "adminUserId", action, "targetEntity", "createdAt")
    VALUES ('log-test-01', v_test_admin_id, 'EDITAR_CONFIG_SAAS'::"AdminAuditAction", 'SaasSetting'::"AdminAuditTargetEntity", NOW());

    UPDATE public.admin_audit_logs SET "targetName" = 'HACKED' WHERE id = 'log-test-01';
    RAISE NOTICE '❌ FALLÓ Caso 4: Se permitió UPDATE en admin_audit_logs.';
    v_failed := v_failed + 1;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ PASÓ Caso 4: Trigger bloqueó UPDATE en admin_audit_logs (% - %)', SQLSTATE, SQLERRM;
    v_passed := v_passed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 5: register_store crea tienda, suscripción y bono de bienvenida atómicamente
  -- -----------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_test_owner_id, 'role', 'authenticated')::text, true);
    DELETE FROM public.stores WHERE username = 'tiendanuevaatomic';

    v_res := public.register_store(
      'tiendanuevaatomic',
      'Tienda Nueva Atómica',
      'Calzado',
      'Perú',
      '51999888777',
      '51999888777'
    );

    IF (v_res->>'success')::boolean = true THEN
      IF EXISTS (SELECT 1 FROM public.subscriptions WHERE "storeId" = v_res->>'storeId') AND
         EXISTS (SELECT 1 FROM public.balance_transactions WHERE "storeId" = v_res->>'storeId') AND
         EXISTS (SELECT 1 FROM public.categories WHERE "storeId" = v_res->>'storeId') THEN
        RAISE NOTICE '✅ PASÓ Caso 5: register_store generó tienda, suscripción, bono y categoría en una sola transacción.';
        v_passed := v_passed + 1;
      ELSE
        RAISE NOTICE '❌ FALLÓ Caso 5: Alguna entidad complementaria no fue generada.';
        v_failed := v_failed + 1;
      END IF;
    ELSE
      RAISE NOTICE '❌ FALLÓ Caso 5: register_store retornó error: %', v_res->>'error';
      v_failed := v_failed + 1;
    END IF;

    -- Limpieza
    DELETE FROM public.stores WHERE username = 'tiendanuevaatomic';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '❌ FALLÓ Caso 5: Excepción en register_store (% - %)', SQLSTATE, SQLERRM;
    v_failed := v_failed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 6: Verificar RLS habilitada en chatbot_agent_configs y tablas de trazabilidad
  -- -----------------------------------------------------------------------
  BEGIN
    IF EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'chatbot_agent_configs' AND c.relrowsecurity = true
    ) AND EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'ai_action_logs' AND c.relrowsecurity = true
    ) AND EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'product_price_history' AND c.relrowsecurity = true
    ) THEN
      RAISE NOTICE '✅ PASÓ Caso 6: RLS habilitada en chatbot_agent_configs, ai_action_logs y product_price_history.';
      v_passed := v_passed + 1;
    ELSE
      RAISE NOTICE '❌ FALLÓ Caso 6: Alguna tabla de agente o auditoría no tiene RLS habilitada.';
      v_failed := v_failed + 1;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '❌ FALLÓ Caso 6: Error verificando RLS (% - %)', SQLSTATE, SQLERRM;
    v_failed := v_failed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 7: Verificar que admin_delete_store usa "pickupDayId" (sin bug dayScheduleId)
  -- -----------------------------------------------------------------------
  BEGIN
    IF EXISTS (
      SELECT 1 FROM pg_proc
      WHERE proname = 'admin_delete_store'
        AND prosrc LIKE '%pickupDayId%'
        AND prosrc NOT LIKE '%dayScheduleId%'
    ) THEN
      RAISE NOTICE '✅ PASÓ Caso 7: admin_delete_store referencia correctamente "pickupDayId".';
      v_passed := v_passed + 1;
    ELSE
      RAISE NOTICE '❌ FALLÓ Caso 7: admin_delete_store contiene referencia inválida a dayScheduleId.';
      v_failed := v_failed + 1;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '❌ FALLÓ Caso 7: Error inspeccionando admin_delete_store (% - %)', SQLSTATE, SQLERRM;
    v_failed := v_failed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 8: Verificar RLS habilitada en las 5 tablas workspace D6
  -- -----------------------------------------------------------------------
  BEGIN
    IF EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'store_members' AND c.relrowsecurity = true
    ) AND EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'store_maya_numbers' AND c.relrowsecurity = true
    ) AND EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'store_billing_cards' AND c.relrowsecurity = true
    ) AND EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'store_api_keys' AND c.relrowsecurity = true
    ) AND EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'store_integrations' AND c.relrowsecurity = true
    ) THEN
      RAISE NOTICE '✅ PASÓ Caso 8: RLS habilitada en las 5 tablas de configuración workspace.';
      v_passed := v_passed + 1;
    ELSE
      RAISE NOTICE '❌ FALLÓ Caso 8: Alguna tabla de workspace no tiene RLS habilitada.';
      v_failed := v_failed + 1;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '❌ FALLÓ Caso 8: Error verificando RLS workspace (% - %)', SQLSTATE, SQLERRM;
    v_failed := v_failed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 9: protect_store_admin_fields permite owner_pause pero bloquea admin_suspension
  -- -----------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_test_owner_id, 'role', 'authenticated')::text, true);
    UPDATE public.stores
    SET "isDisabled" = true,
        "disabledReason" = 'Pausada por el dueño',
        "suspensionReason" = 'owner_pause'::"StoreSuspensionReason"
    WHERE id = v_store_id;

    UPDATE public.stores
    SET "isDisabled" = false,
        "disabledReason" = NULL,
        "suspensionReason" = NULL
    WHERE id = v_store_id;

    BEGIN
      UPDATE public.stores
      SET "isDisabled" = true,
          "suspensionReason" = 'admin_suspension'::"StoreSuspensionReason"
      WHERE id = v_store_id;
      RAISE NOTICE '❌ FALLÓ Caso 9: El dueño pudo asignarse admin_suspension.';
      v_failed := v_failed + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE '✅ PASÓ Caso 9: Dueño puede pausar con owner_pause pero no asignar admin_suspension (%).', SQLERRM;
      v_passed := v_passed + 1;
    END;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '❌ FALLÓ Caso 9: Error probando owner_pause (% - %)', SQLSTATE, SQLERRM;
    v_failed := v_failed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 10: RLS y REVOKE ALL en store_mercadopago_credentials, mercadopago_oauth_states y order_online_payments
  -- -----------------------------------------------------------------------
  BEGIN
    IF EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'store_mercadopago_credentials' AND c.relrowsecurity = true
    ) AND EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'mercadopago_oauth_states' AND c.relrowsecurity = true
    ) AND EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'order_online_payments' AND c.relrowsecurity = true
    ) AND NOT has_table_privilege('anon', 'public.store_mercadopago_credentials', 'SELECT')
      AND NOT has_table_privilege('authenticated', 'public.store_mercadopago_credentials', 'SELECT')
      AND NOT has_table_privilege('anon', 'public.mercadopago_oauth_states', 'SELECT')
      AND NOT has_table_privilege('authenticated', 'public.mercadopago_oauth_states', 'SELECT')
      AND NOT has_table_privilege('anon', 'public.order_online_payments', 'SELECT')
      AND NOT has_table_privilege('authenticated', 'public.order_online_payments', 'SELECT') THEN
      RAISE NOTICE '✅ PASÓ Caso 10: RLS activo y privilegios anon/authenticated revocados en tablas de Mercado Pago.';
      v_passed := v_passed + 1;
    ELSE
      RAISE NOTICE '❌ FALLÓ Caso 10: Tablas de Mercado Pago accesibles por anon o authenticated.';
      v_failed := v_failed + 1;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '❌ FALLÓ Caso 10: Error verificando privilegios MP (% - %)', SQLSTATE, SQLERRM;
    v_failed := v_failed + 1;
  END;

  -- -----------------------------------------------------------------------
  -- CASO 11: protect_store_payment_config_mp_fields bloquea falsificación de MP / onlinePaymentEnabled
  -- -----------------------------------------------------------------------
  BEGIN
    PERFORM set_config('app.allow_mp_payment_sync', 'false', true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_test_owner_id, 'role', 'authenticated')::text, true);

    BEGIN
      INSERT INTO public.store_payment_configs (id, "storeId", "mercadoPagoConnected", "mercadoPagoAccountLabel")
      VALUES ('paycfg_hack_01', v_store_id, true, 'attacker@mp.com')
      ON CONFLICT ("storeId") DO UPDATE
        SET "mercadoPagoConnected" = true,
            "mercadoPagoAccountLabel" = 'attacker@mp.com';
      RAISE NOTICE '❌ FALLÓ Caso 11A: Se permitió fijar mercadoPagoConnected=true sin app.allow_mp_payment_sync.';
      v_failed := v_failed + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE '✅ PASÓ Caso 11A: Trigger bloqueó falsificación de mercadoPagoConnected (%).', SQLERRM;
      v_passed := v_passed + 1;
    END;

    BEGIN
      INSERT INTO public.store_payment_configs (id, "storeId", "onlinePaymentEnabled", "mercadoPagoConnected")
      VALUES ('paycfg_hack_02', v_store_id, true, false)
      ON CONFLICT ("storeId") DO UPDATE
        SET "onlinePaymentEnabled" = true;
      RAISE NOTICE '❌ FALLÓ Caso 11B: Se permitió activar onlinePaymentEnabled=true sin credencial activa.';
      v_failed := v_failed + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE '✅ PASÓ Caso 11B: Trigger bloqueó onlinePaymentEnabled=true sin credencial activa (%).', SQLERRM;
      v_passed := v_passed + 1;
    END;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '❌ FALLÓ Caso 11: Error inesperado (% - %)', SQLSTATE, SQLERRM;
    v_failed := v_failed + 1;
  END;

  -- Limpieza de pruebas
  DELETE FROM public.stores WHERE id = v_store_id;

  RAISE NOTICE '=========================================================';
  RAISE NOTICE 'RESUMEN FINAL: % PASADOS, % FALLADOS', v_passed, v_failed;
  RAISE NOTICE '=========================================================';
END $$;
