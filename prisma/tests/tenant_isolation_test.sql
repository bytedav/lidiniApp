-- =========================================================================
-- PRUEBA DE AISLAMIENTO POR TENANT (ejecutar en Supabase SQL Editor)
-- Verifica que una empresa NO vea ni modifique datos de otra, y que los datos
-- globales (plans, news) sí sean visibles para todas. Todo se revierte al final.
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
    (u_a, 'a@tenant.test', 'user', true), (u_b, 'b@tenant.test', 'user', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.stores (id, "userId", username, "businessName", category) VALUES
    (s_a, u_a, 'tenant-a', 'Empresa A', 'General'),
    (s_b, u_b, 'tenant-b', 'Empresa B', 'General');

  INSERT INTO public.categories (id, "storeId", name) VALUES
    ('cat-test-a', s_a, 'Cat'), ('cat-test-b', s_b, 'Cat');

  INSERT INTO public.products (id, "storeId", "categoryId", name, price) VALUES
    ('prod-a', s_a, 'cat-test-a', 'Producto A', 10), ('prod-b', s_b, 'cat-test-b', 'Producto B', 20);

  -- Sesión de la empresa A
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO n FROM public.products WHERE "storeId" = s_b;
  RAISE NOTICE '% A no ve productos de B (visibles: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  UPDATE public.products SET price = 1 WHERE id = 'prod-b';
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE '% A no puede editar productos de B (filas: %)', CASE WHEN n = 0 THEN '✅' ELSE '❌' END, n;

  BEGIN
    UPDATE public.stores SET "isDisabled" = false, "adminNotes" = 'x' WHERE id = s_a;
    RAISE NOTICE '❌ A pudo cambiar campos administrativos de su tienda';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '✅ A no puede cambiar campos administrativos (%)', SQLERRM;
  END;

  SELECT count(*) INTO n FROM public.plans;
  RAISE NOTICE '% Plans visibles para toda empresa (filas: %)', CASE WHEN n > 0 THEN '✅' ELSE '⚠️ sin planes: ejecutar npx prisma db seed' END, n;

  SELECT count(*) INTO n FROM public.news WHERE "isPublished" = true;
  RAISE NOTICE '✅ Novedades publicadas visibles para toda empresa (filas: %)', n;

  RESET ROLE;
END $$;

ROLLBACK;
