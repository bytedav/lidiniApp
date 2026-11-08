-- =========================================================================
-- MIGRATION: 20261108000000_tenant_rls_and_missing_rpcs
-- 1. Funciones que existían solo en scripts/apply_audit_fixes.ts:
--    is_admin, admin_update_plan, admin_save_news, admin_delete_news
-- 2. Helper owns_store() para aislar datos por empresa (tenant)
-- 3. RLS por tenant en TODAS las tablas con datos de empresa
-- 4. Tablas globales (plans, news): lectura para todas las empresas,
--    escritura solo mediante RPC de administrador
-- 5. Corrección del trigger validate_order_insert (usaba NEW.totalAmount)
-- Idempotente: se puede ejecutar más de una vez.
-- =========================================================================

-- -------------------------------------------------------------------------
-- 1. Funciones administrativas (movidas desde scripts/apply_audit_fixes.ts)
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
DECLARE
  v_role TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;
  
  SELECT role INTO v_role
  FROM public.users
  WHERE id = auth.uid()::text;
  
  RETURN v_role IN ('admin', 'superadmin');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_update_plan(
  p_plan_id TEXT,
  p_plan_data JSONB,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_real_ip TEXT;
  v_plan RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan_id OR "planKey" = p_plan_id;
  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'Plan no encontrado.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  UPDATE public.plans
  SET 
    name = COALESCE(p_plan_data->>'name', name),
    "monthlyRatePEN" = CASE WHEN p_plan_data ? 'monthlyRatePEN' THEN (p_plan_data->>'monthlyRatePEN')::NUMERIC ELSE "monthlyRatePEN" END,
    "trimestralMonthlyRatePEN" = CASE WHEN p_plan_data ? 'trimestralMonthlyRatePEN' THEN (p_plan_data->>'trimestralMonthlyRatePEN')::NUMERIC ELSE "trimestralMonthlyRatePEN" END,
    "trimestralTotalPricePEN" = CASE WHEN p_plan_data ? 'trimestralTotalPricePEN' THEN (p_plan_data->>'trimestralTotalPricePEN')::NUMERIC ELSE "trimestralTotalPricePEN" END,
    "trimestralDiscountPercent" = CASE WHEN p_plan_data ? 'trimestralDiscountPercent' THEN (p_plan_data->>'trimestralDiscountPercent')::INT ELSE "trimestralDiscountPercent" END,
    "anualMonthlyRatePEN" = CASE WHEN p_plan_data ? 'anualMonthlyRatePEN' THEN (p_plan_data->>'anualMonthlyRatePEN')::NUMERIC ELSE "anualMonthlyRatePEN" END,
    "anualTotalPricePEN" = CASE WHEN p_plan_data ? 'anualTotalPricePEN' THEN (p_plan_data->>'anualTotalPricePEN')::NUMERIC ELSE "anualTotalPricePEN" END,
    "anualDiscountPercent" = CASE WHEN p_plan_data ? 'anualDiscountPercent' THEN (p_plan_data->>'anualDiscountPercent')::INT ELSE "anualDiscountPercent" END,
    "features" = CASE 
      WHEN p_plan_data ? 'features' THEN ARRAY(SELECT jsonb_array_elements_text(p_plan_data->'features'))
      ELSE "features" 
    END,
    "isActive" = CASE WHEN p_plan_data ? 'isActive' THEN (p_plan_data->>'isActive')::BOOLEAN ELSE "isActive" END,
    "updatedAt" = NOW()
  WHERE id = v_plan.id;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'EDITAR_PLAN'::"AdminAuditAction",
    'Plan'::"AdminAuditTargetEntity",
    v_plan.id,
    v_plan.name,
    p_plan_data,
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_save_news(
  p_news_id TEXT,
  p_badge TEXT,
  p_title TEXT,
  p_description TEXT,
  p_target_audience TEXT,
  p_is_published BOOLEAN,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_id TEXT := COALESCE(NULLIF(p_news_id, ''), gen_random_uuid()::TEXT);
  v_real_ip TEXT;
  v_action "AdminAuditAction";
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  IF p_news_id IS NOT NULL AND p_news_id <> '' THEN
    v_action := 'EDITAR_NOVEDAD'::"AdminAuditAction";
    UPDATE public.news
    SET badge = COALESCE(p_badge, badge),
        title = COALESCE(p_title, title),
        description = COALESCE(p_description, description),
        "targetAudience" = COALESCE(p_target_audience::"NewsTargetAudience", "targetAudience"),
        "isPublished" = COALESCE(p_is_published, "isPublished"),
        "updatedAt" = NOW()
    WHERE id = p_news_id;
  ELSE
    v_action := 'CREAR_NOVEDAD'::"AdminAuditAction";
    INSERT INTO public.news (
      id, badge, "dateStr", title, description, "targetAudience", "isPublished", "authorId", "createdAt", "updatedAt"
    ) VALUES (
      v_id,
      COALESCE(p_badge, 'NUEVO'),
      TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      p_title,
      p_description,
      COALESCE(p_target_audience::"NewsTargetAudience", 'todos'::"NewsTargetAudience"),
      COALESCE(p_is_published, true),
      v_admin_id,
      NOW(),
      NOW()
    );
  END IF;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    v_action,
    'News'::"AdminAuditTargetEntity",
    v_id,
    p_title,
    jsonb_build_object('badge', p_badge, 'targetAudience', p_target_audience),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_delete_news(
  p_news_id TEXT,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_real_ip TEXT;
  v_title TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT title INTO v_title FROM public.news WHERE id = p_news_id;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  DELETE FROM public.news WHERE id = p_news_id;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'ELIMINAR_NOVEDAD'::"AdminAuditAction",
    'News'::"AdminAuditTargetEntity",
    p_news_id,
    COALESCE(v_title, p_news_id),
    jsonb_build_object('deletedId', p_news_id),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_plan(TEXT, JSONB, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_news(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_news(TEXT, TEXT) TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 2. Helpers de aislamiento por tenant
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.owns_store(p_store_id TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id::text = p_store_id
      AND s."userId"::text = auth.uid()::text
      AND s."deletedAt" IS NULL
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Tienda visible en el catálogo público (activa y no eliminada)
CREATE OR REPLACE FUNCTION public.is_public_store(p_store_id TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id::text = p_store_id
      AND s."isDisabled" = false
      AND s."deletedAt" IS NULL
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.owns_store(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_public_store(TEXT) TO anon, authenticated, service_role;

-- -------------------------------------------------------------------------
-- 3. RLS por tenant
-- -------------------------------------------------------------------------

-- 3.1 stores: el dueño puede editar su tienda; el saldo sigue protegido por
--     el trigger prevent_direct_store_balance_update. INSERT solo vía register_store().
DROP POLICY IF EXISTS "stores_update_owner" ON public.stores;
CREATE POLICY "stores_update_owner" ON public.stores
  FOR UPDATE
  USING ("userId"::text = auth.uid()::text OR public.is_admin())
  WITH CHECK ("userId"::text = auth.uid()::text OR public.is_admin());


-- 3.1b Campos administrativos de stores: solo el admin (o el servidor) puede cambiarlos.
--      Evita que una empresa suspendida se reactive sola o cambie de dueño/plan.
CREATE OR REPLACE FUNCTION public.protect_store_admin_fields()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW."isDisabled" IS DISTINCT FROM OLD."isDisabled"
       OR NEW."disabledReason" IS DISTINCT FROM OLD."disabledReason"
       OR NEW."adminNotes" IS DISTINCT FROM OLD."adminNotes"
       OR NEW."deletedAt" IS DISTINCT FROM OLD."deletedAt"
       OR NEW."userId" IS DISTINCT FROM OLD."userId"
       OR NEW."planConfigId" IS DISTINCT FROM OLD."planConfigId" THEN
      RAISE EXCEPTION 'Acción denegada: estos campos solo los gestiona un administrador.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_protect_store_admin_fields ON public.stores;
CREATE TRIGGER trg_protect_store_admin_fields
  BEFORE UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.protect_store_admin_fields();

-- 3.2 users: cada usuario ve su propia fila; el rol NUNCA se modifica desde el cliente
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "users_select_own" ON public.users;
CREATE POLICY "users_select_own" ON public.users
  FOR SELECT USING (id::text = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE USING (id::text = auth.uid()::text)
  WITH CHECK (id::text = auth.uid()::text);

CREATE OR REPLACE FUNCTION public.prevent_user_privilege_escalation()
RETURNS TRIGGER AS $$
BEGIN
  IF (NEW.role::text IS DISTINCT FROM OLD.role::text
      OR NEW."isActive" IS DISTINCT FROM OLD."isActive") THEN
    -- auth.uid() NULL = SQL Editor / service_role (p. ej. promote_superadmin.sql)
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Acción denegada: no puedes modificar rol ni estado de la cuenta.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_prevent_user_privilege_escalation ON public.users;
CREATE TRIGGER trg_prevent_user_privilege_escalation
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.prevent_user_privilege_escalation();

-- 3.3 Tablas con storeId directo: dueño = CRUD completo; público = lectura si la tienda es visible
DO $$
DECLARE
  t TEXT;
  public_read TEXT[] := ARRAY['categories','products','day_schedules','order_fields','store_payment_methods','coupons'];
  owner_only  TEXT[] := ARRAY[]::TEXT[];
BEGIN
  FOREACH t IN ARRAY public_read LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_owner_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL
         USING (public.owns_store("storeId"::text) OR public.is_admin())
         WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin())',
      t || '_owner_all', t);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_public_read', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT
         USING (public.is_public_store("storeId"::text))',
      t || '_public_read', t);
  END LOOP;
END $$;

-- 3.4 Tablas hijas (sin storeId): se resuelve el tenant a través del padre
ALTER TABLE public.time_ranges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "time_ranges_owner_all" ON public.time_ranges;
CREATE POLICY "time_ranges_owner_all" ON public.time_ranges FOR ALL
  USING (EXISTS (SELECT 1 FROM public.day_schedules d
                 WHERE d.id::text = "scheduleId"::text AND (public.owns_store(d."storeId"::text) OR public.is_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.day_schedules d
                 WHERE d.id::text = "scheduleId"::text AND (public.owns_store(d."storeId"::text) OR public.is_admin())));
DROP POLICY IF EXISTS "time_ranges_public_read" ON public.time_ranges;
CREATE POLICY "time_ranges_public_read" ON public.time_ranges FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.day_schedules d
                 WHERE d.id::text = "scheduleId"::text AND public.is_public_store(d."storeId"::text)));

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "product_variants_owner_all" ON public.product_variants;
CREATE POLICY "product_variants_owner_all" ON public.product_variants FOR ALL
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id::text = "productId"::text AND (public.owns_store(p."storeId"::text) OR public.is_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id::text = "productId"::text AND (public.owns_store(p."storeId"::text) OR public.is_admin())));
DROP POLICY IF EXISTS "product_variants_public_read" ON public.product_variants;
CREATE POLICY "product_variants_public_read" ON public.product_variants FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id::text = "productId"::text AND public.is_public_store(p."storeId"::text)));

ALTER TABLE public.product_variant_options ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "product_variant_options_owner_all" ON public.product_variant_options;
CREATE POLICY "product_variant_options_owner_all" ON public.product_variant_options FOR ALL
  USING (EXISTS (SELECT 1 FROM public.product_variants v JOIN public.products p ON p.id::text = v."productId"::text
                 WHERE v.id::text = "variantId"::text AND (public.owns_store(p."storeId"::text) OR public.is_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.product_variants v JOIN public.products p ON p.id::text = v."productId"::text
                 WHERE v.id::text = "variantId"::text AND (public.owns_store(p."storeId"::text) OR public.is_admin())));
DROP POLICY IF EXISTS "product_variant_options_public_read" ON public.product_variant_options;
CREATE POLICY "product_variant_options_public_read" ON public.product_variant_options FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.product_variants v JOIN public.products p ON p.id::text = v."productId"::text
                 WHERE v.id::text = "variantId"::text AND public.is_public_store(p."storeId"::text)));

-- 3.5 Pedidos: el cliente final (anónimo) puede crearlos; solo la empresa los lee/edita/borra
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "orders_owner_all" ON public.orders;
CREATE POLICY "orders_owner_all" ON public.orders FOR ALL
  USING (public.owns_store("storeId"::text) OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR public.is_admin());
DROP POLICY IF EXISTS "orders_public_insert" ON public.orders;
CREATE POLICY "orders_public_insert" ON public.orders FOR INSERT
  WITH CHECK (public.is_public_store("storeId"::text));

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "order_items_owner_all" ON public.order_items;
CREATE POLICY "order_items_owner_all" ON public.order_items FOR ALL
  USING (EXISTS (SELECT 1 FROM public.orders o
                 WHERE o.id::text = "orderId"::text AND (public.owns_store(o."storeId"::text) OR public.is_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.orders o
                 WHERE o.id::text = "orderId"::text AND (public.owns_store(o."storeId"::text) OR public.is_admin())));
DROP POLICY IF EXISTS "order_items_public_insert" ON public.order_items;
CREATE POLICY "order_items_public_insert" ON public.order_items FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.orders o
                 WHERE o.id::text = "orderId"::text AND public.is_public_store(o."storeId"::text)));

-- 3.6 Saldo y suscripciones: la empresa solo LEE lo suyo; las escrituras sensibles van por RPC
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "subscriptions_select_owner" ON public.subscriptions;
CREATE POLICY "subscriptions_select_owner" ON public.subscriptions FOR SELECT
  USING (public.owns_store("storeId"::text) OR public.is_admin());

ALTER TABLE public.balance_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "balance_transactions_select_owner" ON public.balance_transactions;
CREATE POLICY "balance_transactions_select_owner" ON public.balance_transactions FOR SELECT
  USING (public.owns_store("storeId"::text) OR public.is_admin());
-- La empresa solo puede registrar solicitudes de recarga PENDIENTES (el admin las aprueba por RPC)
DROP POLICY IF EXISTS "balance_transactions_insert_pending_recharge" ON public.balance_transactions;
CREATE POLICY "balance_transactions_insert_pending_recharge" ON public.balance_transactions FOR INSERT
  WITH CHECK (
    public.owns_store("storeId"::text)
    AND type::text IN ('recarga_yape', 'recarga_transferencia')
    AND status::text = 'pendiente_verificacion'
  );

-- 3.7 Feedbacks: cualquiera puede enviar; la empresa ve los suyos; el admin ve todos
ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "feedbacks_insert_any" ON public.feedbacks;
CREATE POLICY "feedbacks_insert_any" ON public.feedbacks FOR INSERT
  WITH CHECK ("storeId" IS NULL OR public.is_public_store("storeId"::text) OR public.owns_store("storeId"::text));
DROP POLICY IF EXISTS "feedbacks_select_owner_or_admin" ON public.feedbacks;
CREATE POLICY "feedbacks_select_owner_or_admin" ON public.feedbacks FOR SELECT
  USING (public.is_admin() OR ("storeId" IS NOT NULL AND public.owns_store("storeId"::text)));

-- -------------------------------------------------------------------------
-- 4. Tablas GLOBALES (sin tenant): visibles para todas las empresas
-- -------------------------------------------------------------------------
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "plans_select_all" ON public.plans;
CREATE POLICY "plans_select_all" ON public.plans FOR SELECT
  USING ("isActive" = true OR public.is_admin());

ALTER TABLE public.news ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "news_select_published" ON public.news;
CREATE POLICY "news_select_published" ON public.news FOR SELECT
  USING ("isPublished" = true OR public.is_admin());

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "platform_settings_admin" ON public.platform_settings;
CREATE POLICY "platform_settings_admin" ON public.platform_settings FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Revocar escritura directa en tablas globales y de auditoría (solo RPC SECURITY DEFINER)
REVOKE INSERT, UPDATE, DELETE ON public.plans, public.news, public.admin_audit_logs FROM anon, authenticated;
REVOKE ALL ON public.users FROM anon;

-- -------------------------------------------------------------------------
-- 5. Corrección: validate_order_insert usaba NEW.totalAmount (columna inexistente)
--    y comparaba el enum OrderStatus con '' (error de cast). Ambos rompían todos los INSERT en orders.
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_order_insert()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.amount IS NOT NULL AND NEW.amount < 0 THEN
    RAISE EXCEPTION 'El monto total del pedido no puede ser negativo.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
