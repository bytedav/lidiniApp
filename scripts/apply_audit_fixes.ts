import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
dotenv.config();

const prisma = new PrismaClient();

async function exec(title: string, sql: string) {
  try {
    await prisma.$executeRawUnsafe(sql);
    console.log(`✅ ${title}`);
  } catch (err: any) {
    console.error(`❌ Error in ${title}:`, err.message);
    throw err;
  }
}

async function run() {
  console.log('🚀 Running database audit and synchronization fixes...');

  // 1. Column defaults on id
  const idTables = [
    'feedbacks', 'news', 'plans', 'admin_audit_logs', 'store_payment_methods',
    'subscriptions', 'day_schedules', 'time_ranges', 'coupons',
    'balance_transactions', 'order_items', 'order_fields', 'orders', 'platform_settings'
  ];

  for (const t of idTables) {
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE "${t}" ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;`);
      console.log(`✅ Table ${t}: id default set to gen_random_uuid()::text`);
    } catch (e: any) {
      console.warn(`Warning on ${t}:`, e.message);
    }
  }

  // 2. Seed plans table
  const plansData = [
    {
      id: 'plan_inicial',
      planKey: 'inicial',
      name: 'PLAN INICIAL',
      maxProducts: 'Hasta 50 productos.',
      productLimit: 50,
      badgeBg: 'bg-[#86efac]',
      badgeText: 'text-slate-800',
      monthlyRatePEN: 19.00,
      trimestralMonthlyRatePEN: 15.00,
      trimestralTotalPricePEN: 45.00,
      trimestralOriginalPricePEN: 57.00,
      trimestralDiscountPercent: 21,
      anualMonthlyRatePEN: 14.00,
      anualTotalPricePEN: 168.00,
      anualOriginalPricePEN: 228.00,
      anualDiscountPercent: 26,
      features: ['Hasta 50 productos', 'Catálogo online en WhatsApp', 'Panel de pedidos y métricas'],
      isActive: true,
      sortOrder: 1,
    },
    {
      id: 'plan_comercial',
      planKey: 'comercial',
      name: 'PLAN COMERCIAL',
      maxProducts: 'Sin límite.',
      productLimit: null,
      badgeBg: 'bg-[#bae6fd]',
      badgeText: 'text-slate-800',
      monthlyRatePEN: 29.00,
      trimestralMonthlyRatePEN: 25.50,
      trimestralTotalPricePEN: 76.50,
      trimestralOriginalPricePEN: 87.00,
      trimestralDiscountPercent: 12,
      anualMonthlyRatePEN: 22.50,
      anualTotalPricePEN: 270.00,
      anualOriginalPricePEN: 348.00,
      anualDiscountPercent: 22,
      features: ['Productos ilimitados', 'Catálogo online en WhatsApp', 'Soporte prioritario', 'Dominio personalizado'],
      isActive: true,
      sortOrder: 2,
    },
    {
      id: 'plan_premium',
      planKey: 'premium',
      name: 'PLAN PREMIUM',
      maxProducts: 'Sin límite.',
      productLimit: null,
      badgeBg: 'bg-[#fbcfe8]',
      badgeText: 'text-slate-800',
      monthlyRatePEN: 49.00,
      trimestralMonthlyRatePEN: 42.00,
      trimestralTotalPricePEN: 126.00,
      trimestralOriginalPricePEN: 147.00,
      trimestralDiscountPercent: 14,
      anualMonthlyRatePEN: 38.00,
      anualTotalPricePEN: 456.00,
      anualOriginalPricePEN: 588.00,
      anualDiscountPercent: 22,
      features: ['Todo lo de Comercial', 'Soporte VIP 24/7', 'Integraciones avanzadas', 'Sin comisiones por ventas'],
      isActive: true,
      sortOrder: 3,
    },
  ];

  for (const p of plansData) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO public.plans (
        id, "planKey", name, "maxProducts", "productLimit", "badgeBg", "badgeText",
        "monthlyRatePEN", "trimestralMonthlyRatePEN", "trimestralTotalPricePEN",
        "trimestralOriginalPricePEN", "trimestralDiscountPercent",
        "anualMonthlyRatePEN", "anualTotalPricePEN", "anualOriginalPricePEN",
        "anualDiscountPercent", features, "isActive", "sortOrder", "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, NOW(), NOW()
      )
      ON CONFLICT ("planKey") DO UPDATE SET
        name = EXCLUDED.name,
        "maxProducts" = EXCLUDED."maxProducts",
        "monthlyRatePEN" = EXCLUDED."monthlyRatePEN",
        "trimestralTotalPricePEN" = EXCLUDED."trimestralTotalPricePEN",
        "anualTotalPricePEN" = EXCLUDED."anualTotalPricePEN",
        features = EXCLUDED.features,
        "updatedAt" = NOW();
    `, p.id, p.planKey, p.name, p.maxProducts, p.productLimit, p.badgeBg, p.badgeText,
       p.monthlyRatePEN, p.trimestralMonthlyRatePEN, p.trimestralTotalPricePEN,
       p.trimestralOriginalPricePEN, p.trimestralDiscountPercent,
       p.anualMonthlyRatePEN, p.anualTotalPricePEN, p.anualOriginalPricePEN,
       p.anualDiscountPercent, p.features, p.isActive, p.sortOrder);
    console.log(`✅ Plan ${p.planKey} seeded in database.`);
  }

  // 3. Create public_stores view
  await exec('DROP VIEW IF EXISTS public.public_stores', `DROP VIEW IF EXISTS public.public_stores;`);
  await exec('CREATE VIEW public.public_stores', `
    CREATE VIEW public.public_stores WITH (security_invoker = false) AS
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
      "createdAt"
    FROM public.stores
    WHERE "isDisabled" = false AND "deletedAt" IS NULL;
  `);
  await exec('GRANT SELECT ON public.public_stores', `GRANT SELECT ON public.public_stores TO anon, authenticated, service_role;`);

  // 4. Create is_admin() function
  await exec('CREATE FUNCTION public.is_admin()', `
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
  `);
  await exec('GRANT EXECUTE ON public.is_admin()', `GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;`);

  // 5. Create admin_add_balance()
  await exec('CREATE FUNCTION public.admin_add_balance()', `
    CREATE OR REPLACE FUNCTION public.admin_add_balance(
      p_store_id TEXT,
      p_amount NUMERIC,
      p_bonus NUMERIC DEFAULT 0,
      p_reason TEXT DEFAULT '',
      p_user_agent TEXT DEFAULT NULL
    ) RETURNS JSONB AS $$
    DECLARE
      v_admin_id TEXT := auth.uid()::text;
      v_total_credit NUMERIC := ROUND(COALESCE(p_amount, 0) + COALESCE(p_bonus, 0), 2);
      v_new_balance NUMERIC;
      v_store_username TEXT;
      v_tx_id TEXT := 'ADM-' || FLOOR(100000 + RANDOM() * 900000)::TEXT;
      v_real_ip TEXT;
    BEGIN
      IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
      END IF;

      IF v_total_credit = 0 THEN
        RAISE EXCEPTION 'El monto total a acreditar no puede ser 0.';
      END IF;

      SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
      IF v_store_username IS NULL THEN
        RAISE EXCEPTION 'La tienda indicada no existe.';
      END IF;

      BEGIN
        v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
      EXCEPTION WHEN OTHERS THEN
        v_real_ip := '127.0.0.1';
      END;

      PERFORM set_config('app.allow_balance_update', 'true', true);

      UPDATE public.stores
      SET balance = balance + v_total_credit,
          "updatedAt" = NOW()
      WHERE id = p_store_id AND (v_total_credit >= 0 OR balance >= ABS(v_total_credit))
      RETURNING balance INTO v_new_balance;

      IF v_new_balance IS NULL THEN
        RAISE EXCEPTION 'Saldo insuficiente en la tienda para realizar el ajuste negativo.';
      END IF;

      INSERT INTO public.balance_transactions (
        id, "storeId", type, title, amount, "bonusAmount", "totalCredit",
        date, status, "adminNotes", "adminUserId", "approvedAt", "createdAt"
      ) VALUES (
        v_tx_id,
        p_store_id,
        'recarga_manual_admin'::"BalanceTransactionType",
        CASE WHEN v_total_credit >= 0 THEN 'Acreditación manual del Administrador' ELSE 'Ajuste de saldo del Administrador' END,
        p_amount,
        CASE WHEN p_bonus > 0 THEN p_bonus ELSE NULL END,
        v_total_credit,
        NOW()::text,
        'completado'::"BalanceTransactionStatus",
        p_reason,
        v_admin_id,
        NOW()::text,
        NOW()
      );

      INSERT INTO public.admin_audit_logs (
        id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
      ) VALUES (
        gen_random_uuid()::TEXT,
        v_admin_id,
        'AGREGAR_SALDO_MANUAL'::"AdminAuditAction",
        'Store'::"AdminAuditTargetEntity",
        p_store_id,
        v_store_username,
        jsonb_build_object(
          'amount', p_amount,
          'bonus', p_bonus,
          'totalCredit', v_total_credit,
          'newBalance', v_new_balance,
          'reason', p_reason
        ),
        v_real_ip,
        p_user_agent,
        NOW()
      );

      RETURN jsonb_build_object('success', true, 'newBalance', v_new_balance, 'txId', v_tx_id);
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);
  await exec('GRANT EXECUTE ON public.admin_add_balance()', `GRANT EXECUTE ON FUNCTION public.admin_add_balance(TEXT, NUMERIC, NUMERIC, TEXT, TEXT) TO authenticated, service_role;`);

  // 6. Create admin_review_recharge()
  await exec('CREATE FUNCTION public.admin_review_recharge()', `
    CREATE OR REPLACE FUNCTION public.admin_review_recharge(
      p_tx_id TEXT,
      p_approve BOOLEAN,
      p_notes TEXT DEFAULT '',
      p_user_agent TEXT DEFAULT NULL
    ) RETURNS JSONB AS $$
    DECLARE
      v_admin_id TEXT := auth.uid()::text;
      v_tx RECORD;
      v_credit_to_add NUMERIC;
      v_new_balance NUMERIC;
      v_new_status "BalanceTransactionStatus";
      v_action "AdminAuditAction";
      v_real_ip TEXT;
    BEGIN
      IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
      END IF;

      SELECT bt.*, s.username AS store_username
      INTO v_tx
      FROM public.balance_transactions bt
      JOIN public.stores s ON s.id = bt."storeId"
      WHERE bt.id = p_tx_id
      FOR UPDATE OF bt;

      IF v_tx.id IS NULL THEN
        RAISE EXCEPTION 'Transacción no encontrada.';
      END IF;

      IF v_tx.status != 'pendiente_verificacion' THEN
        RAISE EXCEPTION 'La transacción ya fue procesada anteriormente.';
      END IF;

      BEGIN
        v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
      EXCEPTION WHEN OTHERS THEN
        v_real_ip := '127.0.0.1';
      END;

      PERFORM set_config('app.allow_balance_update', 'true', true);

      IF p_approve THEN
        v_new_status := 'completado'::"BalanceTransactionStatus";
        v_action := 'APROBAR_RECARGA'::"AdminAuditAction";
        v_credit_to_add := ROUND(COALESCE(v_tx."totalCredit", v_tx.amount), 2);

        UPDATE public.stores
        SET balance = balance + v_credit_to_add,
            "updatedAt" = NOW()
        WHERE id = v_tx."storeId"
        RETURNING balance INTO v_new_balance;
      ELSE
        v_new_status := 'rechazado'::"BalanceTransactionStatus";
        v_action := 'RECHAZAR_RECARGA'::"AdminAuditAction";
        SELECT balance INTO v_new_balance FROM public.stores WHERE id = v_tx."storeId";
      END IF;

      UPDATE public.balance_transactions
      SET status = v_new_status,
          "approvedAt" = CASE WHEN p_approve THEN NOW()::text ELSE NULL END,
          "adminNotes" = p_notes,
          "adminUserId" = v_admin_id
      WHERE id = p_tx_id;

      INSERT INTO public.admin_audit_logs (
        id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
      ) VALUES (
        gen_random_uuid()::TEXT,
        v_admin_id,
        v_action,
        'BalanceTransaction'::"AdminAuditTargetEntity",
        p_tx_id,
        v_tx.title,
        jsonb_build_object(
          'amount', v_tx.amount,
          'approved', p_approve,
          'notes', p_notes,
          'newBalance', v_new_balance
        ),
        v_real_ip,
        p_user_agent,
        NOW()
      );

      RETURN jsonb_build_object('success', true, 'status', v_new_status::text, 'newBalance', v_new_balance);
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);
  await exec('GRANT EXECUTE ON public.admin_review_recharge()', `GRANT EXECUTE ON FUNCTION public.admin_review_recharge(TEXT, BOOLEAN, TEXT, TEXT) TO authenticated, service_role;`);

  // 7. Create admin_toggle_store()
  await exec('CREATE FUNCTION public.admin_toggle_store()', `
    CREATE OR REPLACE FUNCTION public.admin_toggle_store(
      p_store_id TEXT,
      p_disabled BOOLEAN,
      p_reason TEXT DEFAULT '',
      p_user_agent TEXT DEFAULT NULL
    ) RETURNS JSONB AS $$
    DECLARE
      v_admin_id TEXT := auth.uid()::text;
      v_store_username TEXT;
      v_action "AdminAuditAction";
      v_real_ip TEXT;
    BEGIN
      IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
      END IF;

      SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
      IF v_store_username IS NULL THEN
        RAISE EXCEPTION 'Tienda no encontrada.';
      END IF;

      BEGIN
        v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
      EXCEPTION WHEN OTHERS THEN
        v_real_ip := '127.0.0.1';
      END;

      UPDATE public.stores
      SET "isDisabled" = p_disabled,
          "disabledReason" = CASE WHEN p_disabled THEN p_reason ELSE NULL END,
          "updatedAt" = NOW()
      WHERE id = p_store_id;

      IF p_disabled THEN
        v_action := 'DESACTIVAR_EMPRESA'::"AdminAuditAction";
      ELSE
        v_action := 'ACTIVAR_EMPRESA'::"AdminAuditAction";
      END IF;

      INSERT INTO public.admin_audit_logs (
        id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
      ) VALUES (
        gen_random_uuid()::TEXT,
        v_admin_id,
        v_action,
        'Store'::"AdminAuditTargetEntity",
        p_store_id,
        v_store_username,
        jsonb_build_object('isDisabled', p_disabled, 'reason', p_reason),
        v_real_ip,
        p_user_agent,
        NOW()
      );

      RETURN jsonb_build_object('success', true, 'isDisabled', p_disabled);
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);
  await exec('GRANT EXECUTE ON public.admin_toggle_store()', `GRANT EXECUTE ON FUNCTION public.admin_toggle_store(TEXT, BOOLEAN, TEXT, TEXT) TO authenticated, service_role;`);

  // 8. Create admin_delete_store()
  await exec('CREATE FUNCTION public.admin_delete_store()', `
    CREATE OR REPLACE FUNCTION public.admin_delete_store(
      p_store_id TEXT,
      p_hard_delete BOOLEAN DEFAULT FALSE,
      p_user_agent TEXT DEFAULT NULL
    ) RETURNS JSONB AS $$
    DECLARE
      v_admin_id TEXT := auth.uid()::text;
      v_store_username TEXT;
      v_real_ip TEXT;
    BEGIN
      IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
      END IF;

      SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
      IF v_store_username IS NULL THEN
        RAISE EXCEPTION 'Tienda no encontrada.';
      END IF;

      BEGIN
        v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
      EXCEPTION WHEN OTHERS THEN
        v_real_ip := '127.0.0.1';
      END;

      IF p_hard_delete THEN
        DELETE FROM public.stores WHERE id = p_store_id;
      ELSE
        UPDATE public.stores
        SET "deletedAt" = NOW(),
            "isDisabled" = true,
            "disabledReason" = 'Eliminada por el administrador',
            "updatedAt" = NOW()
        WHERE id = p_store_id;
      END IF;

      INSERT INTO public.admin_audit_logs (
        id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
      ) VALUES (
        gen_random_uuid()::TEXT,
        v_admin_id,
        'ELIMINAR_EMPRESA'::"AdminAuditAction",
        'Store'::"AdminAuditTargetEntity",
        p_store_id,
        v_store_username,
        jsonb_build_object('hardDelete', p_hard_delete, 'deletedAt', NOW()),
        v_real_ip,
        p_user_agent,
        NOW()
      );

      RETURN jsonb_build_object('success', true);
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);
  await exec('GRANT EXECUTE ON public.admin_delete_store()', `GRANT EXECUTE ON FUNCTION public.admin_delete_store(TEXT, BOOLEAN, TEXT) TO authenticated, service_role;`);

  // 9. Create admin_update_plan()
  await exec('CREATE FUNCTION public.admin_update_plan()', `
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
  `);
  await exec('GRANT EXECUTE ON public.admin_update_plan()', `GRANT EXECUTE ON FUNCTION public.admin_update_plan(TEXT, JSONB, TEXT) TO authenticated, service_role;`);

  // 10. Create admin_save_news() & admin_delete_news()
  await exec('CREATE FUNCTION public.admin_save_news()', `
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
      v_badge "NewsBadge";
    BEGIN
      IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
      END IF;

      BEGIN
        v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
      EXCEPTION WHEN OTHERS THEN
        v_real_ip := '127.0.0.1';
      END;

      -- Validate and cast badge to NewsBadge enum
      BEGIN
        IF p_badge IS NOT NULL AND TRIM(p_badge) <> '' THEN
          v_badge := UPPER(TRIM(p_badge))::"NewsBadge";
        ELSE
          v_badge := 'NUEVO'::"NewsBadge";
        END IF;
      EXCEPTION WHEN OTHERS THEN
        v_badge := 'NUEVO'::"NewsBadge";
      END;

      IF p_news_id IS NOT NULL AND TRIM(p_news_id) <> '' THEN
        v_action := 'EDITAR_NOVEDAD'::"AdminAuditAction";
        UPDATE public.news
        SET badge = COALESCE(v_badge, badge),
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
          v_badge,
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
  `);
  await exec('GRANT EXECUTE ON public.admin_save_news()', `GRANT EXECUTE ON FUNCTION public.admin_save_news(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated, service_role;`);

  await exec('CREATE FUNCTION public.admin_delete_news()', `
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
  `);
  await exec('GRANT EXECUTE ON public.admin_delete_news()', `GRANT EXECUTE ON FUNCTION public.admin_delete_news(TEXT, TEXT) TO authenticated, service_role;`);

  // 11. Create pay_plan_with_balance()
  await exec('CREATE FUNCTION public.pay_plan_with_balance()', `
    CREATE OR REPLACE FUNCTION public.pay_plan_with_balance(
      p_username TEXT,
      p_amount NUMERIC,
      p_tx_id TEXT,
      p_tx_title TEXT,
      p_plan_name TEXT,
      p_billing_cycle TEXT,
      p_expiry_date TIMESTAMP WITH TIME ZONE DEFAULT NULL
    ) RETURNS JSONB AS $$
    DECLARE
      v_caller_id TEXT := auth.uid()::text;
      v_store RECORD;
      v_plan RECORD;
      v_expected_price NUMERIC;
      v_new_balance NUMERIC;
      v_cycle_lower TEXT := LOWER(TRIM(p_billing_cycle));
      v_plan_key TEXT;
      v_expiry_timestamp TIMESTAMP(3);
      v_tx_id TEXT := COALESCE(NULLIF(p_tx_id, ''), 'TX-' || FLOOR(100000 + RANDOM() * 900000)::TEXT);
      v_enum_plan "PlanName";
      v_enum_cycle "BillingCycle";
    BEGIN
      IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Acceso denegado: Se requiere autenticación válida.';
      END IF;

      SELECT id, "userId", balance, username INTO v_store
      FROM public.stores
      WHERE LOWER(username) = LOWER(TRIM(p_username))
        AND "deletedAt" IS NULL;

      IF v_store.id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Tienda no encontrada.');
      END IF;

      IF v_store."userId" IS DISTINCT FROM v_caller_id AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acceso denegado: No tienes permisos para administrar esta tienda.';
      END IF;

      IF LOWER(p_plan_name) LIKE '%comercial%' THEN
        v_plan_key := 'comercial';
        v_enum_plan := 'PLAN_COMERCIAL'::"PlanName";
      ELSIF LOWER(p_plan_name) LIKE '%premium%' THEN
        v_plan_key := 'premium';
        v_enum_plan := 'PLAN_PREMIUM'::"PlanName";
      ELSE
        v_plan_key := 'inicial';
        v_enum_plan := 'PLAN_INICIAL'::"PlanName";
      END IF;

      IF v_cycle_lower = 'anual' THEN
        v_enum_cycle := 'anual'::"BillingCycle";
      ELSIF v_cycle_lower = 'mensual' THEN
        v_enum_cycle := 'mensual'::"BillingCycle";
      ELSE
        v_enum_cycle := 'trimestral'::"BillingCycle";
      END IF;

      SELECT * INTO v_plan FROM public.plans WHERE LOWER("planKey") = v_plan_key;
      IF v_plan.id IS NULL THEN
        SELECT * INTO v_plan FROM public.plans LIMIT 1;
      END IF;

      IF v_cycle_lower = 'anual' THEN
        v_expected_price := ROUND(COALESCE(v_plan."anualTotalPricePEN", 168.00), 2);
      ELSIF v_cycle_lower = 'trimestral' THEN
        v_expected_price := ROUND(COALESCE(v_plan."trimestralTotalPricePEN", 45.00), 2);
      ELSE
        v_expected_price := ROUND(COALESCE(v_plan."monthlyRatePEN", 19.00), 2);
      END IF;

      IF v_store.balance < v_expected_price THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'Saldo insuficiente. Se requieren S/ ' || v_expected_price || ' y tu saldo actual es S/ ' || v_store.balance
        );
      END IF;

      IF p_expiry_date IS NOT NULL THEN
        v_expiry_timestamp := p_expiry_date::TIMESTAMP(3);
      ELSE
        IF v_cycle_lower = 'anual' THEN
          v_expiry_timestamp := (NOW() + INTERVAL '1 year')::TIMESTAMP(3);
        ELSIF v_cycle_lower = 'trimestral' THEN
          v_expiry_timestamp := (NOW() + INTERVAL '3 months')::TIMESTAMP(3);
        ELSE
          v_expiry_timestamp := (NOW() + INTERVAL '1 month')::TIMESTAMP(3);
        END IF;
      END IF;

      PERFORM set_config('app.allow_balance_update', 'true', true);

      UPDATE public.stores
      SET balance = balance - v_expected_price,
          "updatedAt" = NOW()
      WHERE id = v_store.id AND balance >= v_expected_price
      RETURNING balance INTO v_new_balance;

      IF v_new_balance IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'No se pudo debitar el saldo. Saldo insuficiente.');
      END IF;

      INSERT INTO public.balance_transactions (
        id, "storeId", type, title, amount, "totalCredit", date, status, "planName", "approvedAt", "createdAt"
      ) VALUES (
        v_tx_id,
        v_store.id,
        'pago_plan'::"BalanceTransactionType",
        COALESCE(p_tx_title, 'Pago Plan ' || v_plan.name),
        v_expected_price,
        v_expected_price,
        NOW()::text,
        'completado'::"BalanceTransactionStatus",
        v_enum_plan::text,
        NOW()::text,
        NOW()
      );

      INSERT INTO public.subscriptions (
        id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
      ) VALUES (
        gen_random_uuid()::TEXT,
        v_store.id,
        v_enum_plan,
        v_enum_cycle,
        v_expiry_timestamp::text,
        true,
        false,
        v_plan.id
      )
      ON CONFLICT ("storeId") DO UPDATE
      SET "planName" = EXCLUDED."planName",
          "billingCycle" = EXCLUDED."billingCycle",
          "planExpiryDate" = EXCLUDED."planExpiryDate",
          "planIsActive" = true,
          "isCancelled" = false,
          "planConfigId" = EXCLUDED."planConfigId";

      RETURN jsonb_build_object(
        'success', true,
        'newBalance', v_new_balance,
        'txId', v_tx_id,
        'expiryDate', v_expiry_timestamp::text
      );
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);
  await exec('GRANT EXECUTE ON public.pay_plan_with_balance()', `GRANT EXECUTE ON FUNCTION public.pay_plan_with_balance(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMP WITH TIME ZONE) TO authenticated, service_role;`);

  // 12. Create trigger handle_new_user on auth.users
  await exec('CREATE FUNCTION public.handle_new_user()', `
    CREATE OR REPLACE FUNCTION public.handle_new_user()
    RETURNS TRIGGER AS $$
    BEGIN
      INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
      VALUES (
        NEW.id::text,
        LOWER(NEW.email),
        'user',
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
  `);

  await exec('CREATE TRIGGER on_auth_user_created', `
    DO $trg$
    BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
        DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
        CREATE TRIGGER on_auth_user_created
          AFTER INSERT ON auth.users
          FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
      END IF;
    END $trg$;
  `);

  console.log('\n🎉 ALL DATABASE AUDIT FIXES AND RPC PROCEDURES SUCCESSFULLY APPLIED!');
  await prisma.$disconnect();
}

run().catch((e) => {
  console.error('Fatal error running migration script:', e);
  process.exit(1);
});
