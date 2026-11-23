-- =========================================================================
-- PRUEBA AMPLIADA DE AISLAMIENTO POR TENANT (ejecutar en Supabase SQL Editor)
-- Verifica que una empresa A NO vea ni modifique datos de B en las tablas
-- multi-tenant críticas, y que datos globales (plans, news) sí sean visibles.
-- Todo se revierte al final mediante ROLLBACK.
-- =========================================================================
BEGIN;

DO $$
DECLARE
  u_a TEXT := '00000000-0000-0000-0000-0000000000a1';
  u_b TEXT := '00000000-0000-0000-0000-0000000000b1';
  s_a TEXT := 'tenant-test-a';
  s_b TEXT := 'tenant-test-b';
  n INT;
BEGIN
  INSERT INTO public.users (id, email, role, "isActive") VALUES
    (u_a, 'a@tenant.test', 'user', true),
    (u_b, 'b@tenant.test', 'user', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.stores (id, "userId", username, "businessName", category) VALUES
    (s_a, u_a, 'tenant-a', 'Empresa A', 'General'),
    (s_b, u_b, 'tenant-b', 'Empresa B', 'General');

  INSERT INTO public.categories (id, "storeId", name) VALUES
    ('cat-test-a', s_a, 'Cat'), ('cat-test-b', s_b, 'Cat');

  INSERT INTO public.products (id, "storeId", "categoryId", name, price) VALUES
    ('prod-a', s_a, 'cat-test-a', 'Producto A', 10), ('prod-b', s_b, 'cat-test-b', 'Producto B', 20);

  INSERT INTO public.store_customers (id, "storeId", name, phone) VALUES
    ('cust-a', s_a, 'Cliente A', '51900000001'), ('cust-b', s_b, 'Cliente B', '51900000002');

  INSERT INTO public.promotions (id, "storeId", name) VALUES
    ('promo-a', s_a, 'Promo A'), ('promo-b', s_b, 'Promo B');

  INSERT INTO public.shipping_zones (id, "storeId", name) VALUES
    ('ship-a', s_a, 'Lima'), ('ship-b', s_b, 'Cusco');

  INSERT INTO public.store_payment_configs (id, "storeId") VALUES
    ('paycfg-a', s_a), ('paycfg-b', s_b);

  INSERT INTO public.chatbot_conversations (id, "storeId", "customerPhone") VALUES
    ('conv-a', s_a, '51900000001'), ('conv-b', s_b, '51900000002');

  INSERT INTO public.chatbot_agent_configs ("storeId", "draftJson") VALUES
    (s_a, '{"secret":"A"}'::jsonb), (s_b, '{"secret":"B"}'::jsonb);

  INSERT INTO public.product_price_history (id, "storeId", "productId", "oldPrice", "newPrice") VALUES
    ('pph-a', s_a, 'prod-a', 10, 12), ('pph-b', s_b, 'prod-b', 20, 25);

  INSERT INTO public.stock_movements (id, "storeId", "productId", delta, "movementType") VALUES
    ('stk-a', s_a, 'prod-a', 5, 'manual'), ('stk-b', s_b, 'prod-b', -2, 'sale');

  INSERT INTO public.ai_action_logs (id, "storeId", "toolName", summary) VALUES
    ('ai-a', s_a, 'catalog_list_products', 'A'), ('ai-b', s_b, 'catalog_list_products', 'B');

  INSERT INTO public.store_members (id, "storeId", name, email, role) VALUES
    ('mem-a', s_a, 'Miembro A', 'a@a.com', 'Dueño'), ('mem-b', s_b, 'Miembro B', 'b@b.com', 'Dueño');

  INSERT INTO public.store_maya_numbers (id, "storeId", label, phone) VALUES
    ('maya-a', s_a, 'Principal A', '51900000001'), ('maya-b', s_b, 'Principal B', '51900000002');

  INSERT INTO public.store_billing_cards (id, "storeId", brand, last4, expiry) VALUES
    ('card-a', s_a, 'Visa', '4242', '12/29'), ('card-b', s_b, 'Mastercard', '5555', '12/29');

  INSERT INTO public.store_api_keys (id, "storeId", name, "secretPreview", "keyHash") VALUES
    ('key-a', s_a, 'Key A', '****1111', 'hash-a'), ('key-b', s_b, 'Key B', '****2222', 'hash-b');

  INSERT INTO public.store_integrations (id, "storeId", "providerKey", "isConnected") VALUES
    ('int-a', s_a, 'woocommerce', true), ('int-b', s_b, 'woocommerce', true);

  -- Sesión autenticada de la empresa A
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO n FROM public.products WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve products de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  UPDATE public.products SET price = 1 WHERE id = 'prod-b';
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE '% A no puede editar products de B (filas: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.store_customers WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve store_customers de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.promotions WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve promotions de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.shipping_zones WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve shipping_zones de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.store_payment_configs WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve store_payment_configs de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.chatbot_conversations WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve chatbot_conversations de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.chatbot_agent_configs WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve chatbot_agent_configs de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.product_price_history WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve product_price_history de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.stock_movements WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve stock_movements de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.ai_action_logs WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve ai_action_logs de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.store_members WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve store_members de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.store_maya_numbers WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve store_maya_numbers de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.store_billing_cards WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve store_billing_cards de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.store_api_keys WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve store_api_keys de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  SELECT count(*) INTO n FROM public.store_integrations WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve store_integrations de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  BEGIN
    UPDATE public.stores SET "isDisabled" = false, "adminNotes" = 'x' WHERE id = s_a;
    RAISE NOTICE '❌ A pudo cambiar campos administrativos de su tienda';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ A no puede cambiar campos administrativos (%)', SQLERRM;
  END;

  BEGIN
    SELECT count(*) INTO n FROM public.store_mercadopago_credentials;
    RAISE NOTICE '❌ authenticated pudo leer store_mercadopago_credentials (%)', n;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ authenticated no puede leer store_mercadopago_credentials (%)', SQLERRM;
  END;

  BEGIN
    SELECT count(*) INTO n FROM public.mercadopago_oauth_states;
    RAISE NOTICE '❌ authenticated pudo leer mercadopago_oauth_states (%)', n;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ authenticated no puede leer mercadopago_oauth_states (%)', SQLERRM;
  END;

  BEGIN
    SELECT count(*) INTO n FROM public.order_online_payments;
    RAISE NOTICE '❌ authenticated pudo leer order_online_payments (%)', n;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ authenticated no puede leer order_online_payments (%)', SQLERRM;
  END;

  SELECT count(*) INTO n FROM public.plans;
  RAISE NOTICE '% Plans visibles para toda empresa (filas: %)', CASE WHEN n > 0 THEN '✅' ELSE '⚠️ sin planes: ejecutar npx prisma db seed' END, n;

  SELECT count(*) INTO n FROM public.news WHERE "isPublished" = true;
  RAISE NOTICE '✅ Novedades publicadas visibles para toda empresa (filas: %)', n;

  RESET ROLE;
END $$;

ROLLBACK;
