-- =========================================================================
-- MIGRATION: 20261107150000_rls_policies
-- FASE 3: Row Level Security (RLS) Completo y Anti-Escalamiento
-- =========================================================================

-- 1. Helper function is_admin() con SECURITY DEFINER y SET search_path = public
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid()::text
      AND role IN ('admin', 'superadmin')
      AND "isActive" = true
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2. Trigger para evitar escalamiento de rol, modificación de isActive o notes por parte del usuario común
CREATE OR REPLACE FUNCTION public.prevent_user_role_escalation()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Acción denegada: No tienes permisos para modificar tu rol.';
    END IF;
    IF NEW."isActive" IS DISTINCT FROM OLD."isActive" THEN
      RAISE EXCEPTION 'Acción denegada: No tienes permisos para modificar tu estado activo.';
    END IF;
    IF NEW.notes IS DISTINCT FROM OLD.notes THEN
      RAISE EXCEPTION 'Acción denegada: No tienes permisos para modificar las notas administrativas.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_prevent_user_role_escalation ON public.users;
CREATE TRIGGER trg_prevent_user_role_escalation
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.prevent_user_role_escalation();

-- 3. Trigger para bloquear modificación directa de stores.balance desde el cliente
CREATE OR REPLACE FUNCTION public.prevent_direct_store_balance_update()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.balance IS DISTINCT FROM OLD.balance THEN
    -- Permitir solo si se activó explícitamente la variable de sesión 'app.allow_balance_update'
    -- o si se ejecuta bajo rol administrativo del servidor (postgres, service_role)
    IF current_setting('app.allow_balance_update', true) IS DISTINCT FROM 'true'
       AND NOT pg_has_role(current_user, 'postgres', 'MEMBER')
       AND NOT pg_has_role(current_user, 'service_role', 'MEMBER')
       AND current_user NOT IN ('postgres', 'supabase_admin') THEN
      IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acción denegada: No está permitido modificar el saldo directamente. Utilice los procedimientos autorizados de pago o recarga.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_prevent_direct_store_balance_update ON public.stores;
CREATE TRIGGER trg_prevent_direct_store_balance_update
  BEFORE UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_store_balance_update();

-- 4. Actualizar pay_plan_with_balance para operar con SECURITY DEFINER y habilitar app.allow_balance_update
CREATE OR REPLACE FUNCTION pay_plan_with_balance(
  p_username TEXT,
  p_amount DECIMAL(10,2),
  p_tx_id TEXT,
  p_tx_title TEXT,
  p_plan_name TEXT,
  p_billing_cycle TEXT,
  p_expiry_date TIMESTAMP WITH TIME ZONE DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_store_id TEXT;
  v_user_id TEXT;
  v_new_balance DECIMAL(10,2);
  v_expiry_date TIMESTAMP(3);
  v_plan_enum "PlanName";
  v_cycle_enum "BillingCycle";
BEGIN
  -- Validar monto positivo
  IF p_amount <= 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'El monto del plan debe ser mayor a 0'
    );
  END IF;

  -- Validar que la tienda exista y que el usuario actual sea el dueño o admin
  SELECT id, "userId" INTO v_store_id, v_user_id
  FROM public.stores
  WHERE username = p_username;

  IF v_store_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'La tienda especificada no existe'
    );
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_admin() AND v_user_id != auth.uid()::text THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'No tienes autorización para debitar saldo de esta tienda'
    );
  END IF;

  -- Habilitar temporalmente la modificación autorizada de balance en esta transacción
  PERFORM set_config('app.allow_balance_update', 'true', true);

  -- 1. UPDATE atómico con WHERE balance >= p_amount en la misma consulta
  UPDATE "stores"
  SET "balance" = "balance" - p_amount,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "id" = v_store_id AND "balance" >= p_amount
  RETURNING "balance" INTO v_new_balance;

  -- Si ninguna fila fue afectada, el saldo es insuficiente
  IF v_new_balance IS NULL THEN
    RETURN jsonb_build_object(
      'success', false, 
      'error', 'Saldo insuficiente para activar el plan'
    );
  END IF;

  -- 2. Determinar fecha de expiración si no fue provista
  IF p_expiry_date IS NOT NULL THEN
    v_expiry_date := p_expiry_date::TIMESTAMP(3);
  ELSE
    v_expiry_date := (CURRENT_TIMESTAMP + CASE 
      WHEN LOWER(p_billing_cycle) = 'anual' THEN INTERVAL '1 year'
      WHEN LOWER(p_billing_cycle) = 'trimestral' THEN INTERVAL '3 months'
      ELSE INTERVAL '1 month'
    END)::TIMESTAMP(3);
  END IF;

  v_plan_enum := CASE 
    WHEN p_plan_name ILIKE '%COMERCIAL%' THEN 'PLAN_COMERCIAL'::"PlanName"
    WHEN p_plan_name ILIKE '%PREMIUM%' THEN 'PLAN_PREMIUM'::"PlanName"
    ELSE 'PLAN_INICIAL'::"PlanName"
  END;

  v_cycle_enum := CASE 
    WHEN LOWER(p_billing_cycle) = 'anual' THEN 'anual'::"BillingCycle"
    WHEN LOWER(p_billing_cycle) = 'trimestral' THEN 'trimestral'::"BillingCycle"
    ELSE 'mensual'::"BillingCycle"
  END;

  -- 3. Registrar la transacción en balance_transactions
  INSERT INTO "balance_transactions" (
    "id",
    "storeId",
    "type",
    "title",
    "amount",
    "date",
    "status",
    "planName",
    "createdAt"
  ) VALUES (
    p_tx_id,
    v_store_id,
    'pago_plan'::"BalanceTransactionType",
    p_tx_title,
    -p_amount,
    CURRENT_TIMESTAMP,
    'completado'::"BalanceTransactionStatus",
    p_plan_name,
    CURRENT_TIMESTAMP
  );

  -- 4. Actualizar o insertar suscripción
  INSERT INTO "subscriptions" (
    "id",
    "storeId",
    "planName",
    "billingCycle",
    "planExpiryDate",
    "planIsActive",
    "isCancelled"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_store_id,
    v_plan_enum,
    v_cycle_enum,
    v_expiry_date,
    true,
    false
  )
  ON CONFLICT ("storeId") DO UPDATE
  SET "planName" = v_plan_enum,
      "billingCycle" = v_cycle_enum,
      "planExpiryDate" = v_expiry_date,
      "planIsActive" = true,
      "isCancelled" = false;

  RETURN jsonb_build_object(
    'success', true,
    'newBalance', v_new_balance,
    'txId', p_tx_id,
    'expiryDate', v_expiry_date
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Activar Row Level Security (RLS) en todas las tablas
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.day_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_ranges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variant_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

-- 6. Vista pública segura de tiendas (public_stores)
CREATE OR REPLACE VIEW public.public_stores WITH (security_invoker = true) AS
SELECT 
  id,
  username,
  "businessName",
  description,
  category,
  keywords,
  country,
  "whatsappNumber",
  "isWhatsappVerified",
  address,
  "highlightMessage",
  "isDisabled",
  "hasBusinessHours",
  "businessHoursTimezone",
  "facebookPage",
  "instagramUser",
  "twitterUser",
  "tiktokUser",
  "primaryColor",
  "isDarkMode",
  "hideDecimals",
  "groupingMode",
  "layoutBlock",
  "logoUrl",
  "bannerUrl",
  "mobileBannerUrl",
  "deliveryCost",
  "minOrderGeneral",
  "minOrderPickup",
  "minOrderDelivery",
  "planConfigId",
  "createdAt"
FROM public.stores
WHERE "isDisabled" = false;

-- =========================================================================
-- 7. POLÍTICAS RLS ESPECÍFICAS
-- =========================================================================

-- TABLA: users
DROP POLICY IF EXISTS users_select ON public.users;
CREATE POLICY users_select ON public.users
  FOR SELECT USING (id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS users_insert ON public.users;
CREATE POLICY users_insert ON public.users
  FOR INSERT WITH CHECK (id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS users_update ON public.users;
CREATE POLICY users_update ON public.users
  FOR UPDATE USING (id = auth.uid()::text OR public.is_admin())
  WITH CHECK (id = auth.uid()::text OR public.is_admin());

-- TABLA: stores
DROP POLICY IF EXISTS stores_select ON public.stores;
CREATE POLICY stores_select ON public.stores
  FOR SELECT USING ("isDisabled" = false OR "userId" = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS stores_insert ON public.stores;
CREATE POLICY stores_insert ON public.stores
  FOR INSERT WITH CHECK ("userId" = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS stores_update ON public.stores;
CREATE POLICY stores_update ON public.stores
  FOR UPDATE USING ("userId" = auth.uid()::text OR public.is_admin())
  WITH CHECK ("userId" = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS stores_delete ON public.stores;
CREATE POLICY stores_delete ON public.stores
  FOR DELETE USING ("userId" = auth.uid()::text OR public.is_admin());

-- TABLA: subscriptions (Nadie público, solo dueño y admins)
DROP POLICY IF EXISTS subscriptions_select ON public.subscriptions;
CREATE POLICY subscriptions_select ON public.subscriptions
  FOR SELECT USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = subscriptions."storeId" AND stores."userId" = auth.uid()::text)
  );

DROP POLICY IF EXISTS subscriptions_write ON public.subscriptions;
CREATE POLICY subscriptions_write ON public.subscriptions
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- TABLA: categories
DROP POLICY IF EXISTS categories_select ON public.categories;
CREATE POLICY categories_select ON public.categories
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.stores 
      WHERE stores.id = categories."storeId" 
        AND (stores."isDisabled" = false OR stores."userId" = auth.uid()::text OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS categories_write ON public.categories;
CREATE POLICY categories_write ON public.categories
  FOR ALL USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = categories."storeId" AND stores."userId" = auth.uid()::text)
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = categories."storeId" AND stores."userId" = auth.uid()::text)
  );

-- TABLA: products
DROP POLICY IF EXISTS products_select ON public.products;
CREATE POLICY products_select ON public.products
  FOR SELECT USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = products."storeId" AND stores."userId" = auth.uid()::text) OR
    ("isAvailable" = true AND EXISTS (SELECT 1 FROM public.stores WHERE stores.id = products."storeId" AND stores."isDisabled" = false))
  );

DROP POLICY IF EXISTS products_write ON public.products;
CREATE POLICY products_write ON public.products
  FOR ALL USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = products."storeId" AND stores."userId" = auth.uid()::text)
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = products."storeId" AND stores."userId" = auth.uid()::text)
  );

-- TABLA: product_variants
DROP POLICY IF EXISTS product_variants_select ON public.product_variants;
CREATE POLICY product_variants_select ON public.product_variants
  FOR SELECT USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.products 
      JOIN public.stores ON stores.id = products."storeId"
      WHERE products.id = product_variants."productId"
        AND (stores."isDisabled" = false OR stores."userId" = auth.uid()::text)
    )
  );

DROP POLICY IF EXISTS product_variants_write ON public.product_variants;
CREATE POLICY product_variants_write ON public.product_variants
  FOR ALL USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.products 
      JOIN public.stores ON stores.id = products."storeId"
      WHERE products.id = product_variants."productId"
        AND stores."userId" = auth.uid()::text
    )
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.products 
      JOIN public.stores ON stores.id = products."storeId"
      WHERE products.id = product_variants."productId"
        AND stores."userId" = auth.uid()::text
    )
  );

-- TABLA: product_variant_options
DROP POLICY IF EXISTS product_variant_options_select ON public.product_variant_options;
CREATE POLICY product_variant_options_select ON public.product_variant_options
  FOR SELECT USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.product_variants
      JOIN public.products ON products.id = product_variants."productId"
      JOIN public.stores ON stores.id = products."storeId"
      WHERE product_variants.id = product_variant_options."variantId"
        AND (stores."userId" = auth.uid()::text OR (stores."isDisabled" = false AND product_variant_options.visible = true))
    )
  );

DROP POLICY IF EXISTS product_variant_options_write ON public.product_variant_options;
CREATE POLICY product_variant_options_write ON public.product_variant_options
  FOR ALL USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.product_variants
      JOIN public.products ON products.id = product_variants."productId"
      JOIN public.stores ON stores.id = products."storeId"
      WHERE product_variants.id = product_variant_options."variantId"
        AND stores."userId" = auth.uid()::text
    )
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.product_variants
      JOIN public.products ON products.id = product_variants."productId"
      JOIN public.stores ON stores.id = products."storeId"
      WHERE product_variants.id = product_variant_options."variantId"
        AND stores."userId" = auth.uid()::text
    )
  );

-- TABLA: coupons, order_fields, store_payment_methods, day_schedules
-- Coupons
DROP POLICY IF EXISTS coupons_select ON public.coupons;
CREATE POLICY coupons_select ON public.coupons
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = coupons."storeId" AND (stores."isDisabled" = false OR stores."userId" = auth.uid()::text OR public.is_admin()))
  );

DROP POLICY IF EXISTS coupons_write ON public.coupons;
CREATE POLICY coupons_write ON public.coupons
  FOR ALL USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = coupons."storeId" AND stores."userId" = auth.uid()::text)
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = coupons."storeId" AND stores."userId" = auth.uid()::text)
  );

-- Order Fields
DROP POLICY IF EXISTS order_fields_select ON public.order_fields;
CREATE POLICY order_fields_select ON public.order_fields
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = order_fields."storeId" AND (stores."isDisabled" = false OR stores."userId" = auth.uid()::text OR public.is_admin()))
  );

DROP POLICY IF EXISTS order_fields_write ON public.order_fields;
CREATE POLICY order_fields_write ON public.order_fields
  FOR ALL USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = order_fields."storeId" AND stores."userId" = auth.uid()::text)
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = order_fields."storeId" AND stores."userId" = auth.uid()::text)
  );

-- Payment Methods
DROP POLICY IF EXISTS payment_methods_select ON public.store_payment_methods;
CREATE POLICY payment_methods_select ON public.store_payment_methods
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = store_payment_methods."storeId" AND (stores."isDisabled" = false OR stores."userId" = auth.uid()::text OR public.is_admin()))
  );

DROP POLICY IF EXISTS payment_methods_write ON public.store_payment_methods;
CREATE POLICY payment_methods_write ON public.store_payment_methods
  FOR ALL USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = store_payment_methods."storeId" AND stores."userId" = auth.uid()::text)
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = store_payment_methods."storeId" AND stores."userId" = auth.uid()::text)
  );

-- Day Schedules
DROP POLICY IF EXISTS day_schedules_select ON public.day_schedules;
CREATE POLICY day_schedules_select ON public.day_schedules
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = day_schedules."storeId" AND (stores."isDisabled" = false OR stores."userId" = auth.uid()::text OR public.is_admin()))
  );

DROP POLICY IF EXISTS day_schedules_write ON public.day_schedules;
CREATE POLICY day_schedules_write ON public.day_schedules
  FOR ALL USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = day_schedules."storeId" AND stores."userId" = auth.uid()::text)
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = day_schedules."storeId" AND stores."userId" = auth.uid()::text)
  );

-- Time Ranges
DROP POLICY IF EXISTS time_ranges_select ON public.time_ranges;
CREATE POLICY time_ranges_select ON public.time_ranges
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.day_schedules 
      JOIN public.stores ON stores.id = day_schedules."storeId"
      WHERE day_schedules.id = time_ranges."scheduleId"
        AND (stores."isDisabled" = false OR stores."userId" = auth.uid()::text OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS time_ranges_write ON public.time_ranges;
CREATE POLICY time_ranges_write ON public.time_ranges
  FOR ALL USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.day_schedules 
      JOIN public.stores ON stores.id = day_schedules."storeId"
      WHERE day_schedules.id = time_ranges."scheduleId"
        AND stores."userId" = auth.uid()::text
    )
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.day_schedules 
      JOIN public.stores ON stores.id = day_schedules."storeId"
      WHERE day_schedules.id = time_ranges."scheduleId"
        AND stores."userId" = auth.uid()::text
    )
  );

-- TABLA: orders
DROP POLICY IF EXISTS orders_insert ON public.orders;
CREATE POLICY orders_insert ON public.orders
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = orders."storeId" AND stores."isDisabled" = false)
  );

DROP POLICY IF EXISTS orders_select ON public.orders;
CREATE POLICY orders_select ON public.orders
  FOR SELECT USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = orders."storeId" AND stores."userId" = auth.uid()::text)
  );

DROP POLICY IF EXISTS orders_update ON public.orders;
CREATE POLICY orders_update ON public.orders
  FOR UPDATE USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = orders."storeId" AND stores."userId" = auth.uid()::text)
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = orders."storeId" AND stores."userId" = auth.uid()::text)
  );

DROP POLICY IF EXISTS orders_delete ON public.orders;
CREATE POLICY orders_delete ON public.orders
  FOR DELETE USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = orders."storeId" AND stores."userId" = auth.uid()::text)
  );

-- TABLA: order_items
DROP POLICY IF EXISTS order_items_insert ON public.order_items;
CREATE POLICY order_items_insert ON public.order_items
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orders 
      JOIN public.stores ON stores.id = orders."storeId"
      WHERE orders.id = order_items."orderId" AND stores."isDisabled" = false
    )
  );

DROP POLICY IF EXISTS order_items_select ON public.order_items;
CREATE POLICY order_items_select ON public.order_items
  FOR SELECT USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.orders 
      JOIN public.stores ON stores.id = orders."storeId"
      WHERE orders.id = order_items."orderId" AND stores."userId" = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS order_items_update ON public.order_items;
CREATE POLICY order_items_update ON public.order_items
  FOR UPDATE USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.orders 
      JOIN public.stores ON stores.id = orders."storeId"
      WHERE orders.id = order_items."orderId" AND stores."userId" = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS order_items_delete ON public.order_items;
CREATE POLICY order_items_delete ON public.order_items
  FOR DELETE USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.orders 
      JOIN public.stores ON stores.id = orders."storeId"
      WHERE orders.id = order_items."orderId" AND stores."userId" = auth.uid()::text
    )
  );

-- TABLA: balance_transactions
DROP POLICY IF EXISTS balance_transactions_select ON public.balance_transactions;
CREATE POLICY balance_transactions_select ON public.balance_transactions
  FOR SELECT USING (
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.stores WHERE stores.id = balance_transactions."storeId" AND stores."userId" = auth.uid()::text)
  );

DROP POLICY IF EXISTS balance_transactions_insert ON public.balance_transactions;
CREATE POLICY balance_transactions_insert ON public.balance_transactions
  FOR INSERT WITH CHECK (
    public.is_admin() OR (
      status = 'pendiente_verificacion'::"BalanceTransactionStatus" AND
      EXISTS (SELECT 1 FROM public.stores WHERE stores.id = balance_transactions."storeId" AND stores."userId" = auth.uid()::text)
    )
  );

DROP POLICY IF EXISTS balance_transactions_update ON public.balance_transactions;
CREATE POLICY balance_transactions_update ON public.balance_transactions
  FOR UPDATE USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS balance_transactions_delete ON public.balance_transactions;
CREATE POLICY balance_transactions_delete ON public.balance_transactions
  FOR DELETE USING (public.is_admin());

-- TABLA: plans
DROP POLICY IF EXISTS plans_select ON public.plans;
CREATE POLICY plans_select ON public.plans
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS plans_write ON public.plans;
CREATE POLICY plans_write ON public.plans
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- TABLA: news
DROP POLICY IF EXISTS news_select ON public.news;
CREATE POLICY news_select ON public.news
  FOR SELECT USING (auth.role() = 'authenticated' AND ("isPublished" = true OR public.is_admin()));

DROP POLICY IF EXISTS news_write ON public.news;
CREATE POLICY news_write ON public.news
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- TABLA: feedbacks
DROP POLICY IF EXISTS feedbacks_insert ON public.feedbacks;
CREATE POLICY feedbacks_insert ON public.feedbacks
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS feedbacks_admin ON public.feedbacks;
CREATE POLICY feedbacks_admin ON public.feedbacks
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- TABLA: admin_audit_logs
DROP POLICY IF EXISTS admin_audit_logs_select ON public.admin_audit_logs;
CREATE POLICY admin_audit_logs_select ON public.admin_audit_logs
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS admin_audit_logs_write ON public.admin_audit_logs;
CREATE POLICY admin_audit_logs_write ON public.admin_audit_logs
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- TABLA: platform_settings
DROP POLICY IF EXISTS platform_settings_select ON public.platform_settings;
CREATE POLICY platform_settings_select ON public.platform_settings
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS platform_settings_write ON public.platform_settings;
CREATE POLICY platform_settings_write ON public.platform_settings
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());
