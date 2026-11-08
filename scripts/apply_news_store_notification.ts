import dotenv from 'dotenv';
dotenv.config();

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function exec(label: string, sql: string) {
  try {
    await prisma.$executeRawUnsafe(sql);
    console.log(`✅ ${label}`);
  } catch (err: any) {
    console.error(`❌ Failed: ${label}`, err.message);
    throw err;
  }
}

async function run() {
  console.log('--- Applying News Store Notification Migration ---');

  // 1. Column and Index
  await exec('Add storeId column', `
    ALTER TABLE public.news 
    ADD COLUMN IF NOT EXISTS "storeId" TEXT REFERENCES public.stores(id) ON DELETE CASCADE;
  `);

  await exec('Create index on storeId', `
    CREATE INDEX IF NOT EXISTS "news_storeId_idx" ON public.news("storeId");
  `);

  // 2. RLS Policies
  await exec('Drop old news select policy', `
    DROP POLICY IF EXISTS "news_select_published" ON public.news;
  `);

  await exec('Create new news select policy with storeId support', `
    CREATE POLICY "news_select_published" ON public.news FOR SELECT
    USING (
      public.is_admin()
      OR (
        "isPublished" = true
        AND (
          "storeId" IS NULL
          OR "storeId" IN (SELECT id FROM public.stores WHERE "userId" = auth.uid()::text)
        )
      )
    );
  `);

  // 3. Drop old functions to avoid signature conflicts
  await exec('Drop old admin_review_recharge(4 args)', `
    DROP FUNCTION IF EXISTS public.admin_review_recharge(TEXT, BOOLEAN, TEXT, TEXT);
  `);
  await exec('Drop old admin_review_recharge(5 args)', `
    DROP FUNCTION IF EXISTS public.admin_review_recharge(TEXT, BOOLEAN, TEXT, TEXT, TEXT);
  `);

  // 4. Create primary admin_review_recharge function
  await exec('Create primary admin_review_recharge(5 args)', `
    CREATE OR REPLACE FUNCTION public.admin_review_recharge(
      p_tx_id TEXT,
      p_approve BOOLEAN,
      p_notes TEXT DEFAULT '',
      p_user_agent TEXT DEFAULT NULL,
      p_badge TEXT DEFAULT 'AVISO'
    ) RETURNS JSONB AS $$
    DECLARE
      v_admin_id TEXT := auth.uid()::text;
      v_tx RECORD;
      v_credit_to_add NUMERIC;
      v_new_balance NUMERIC;
      v_new_status "BalanceTransactionStatus";
      v_action "AdminAuditAction";
      v_real_ip TEXT;
      v_news_id TEXT;
      v_news_title TEXT;
      v_news_desc TEXT;
      v_badge "NewsBadge";
      v_clean_notes TEXT;
    BEGIN
      IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
      END IF;

      SELECT bt.*, s.username AS store_username, s."businessName" AS store_business_name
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

      v_clean_notes := TRIM(COALESCE(p_notes, ''));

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

        -- Parse badge enum
        BEGIN
          IF p_badge IS NOT NULL AND p_badge <> '' THEN
            v_badge := UPPER(TRIM(p_badge))::"NewsBadge";
          ELSE
            v_badge := 'AVISO'::"NewsBadge";
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_badge := 'AVISO'::"NewsBadge";
        END;

        -- Construir notificación para Novedades
        v_news_id := gen_random_uuid()::TEXT;
        v_news_title := 'Recarga Rechazada (S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') || ')';
        
        IF v_clean_notes <> '' THEN
          v_news_desc := 'Tu comprobante de recarga por S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') || 
            CASE WHEN v_tx."operationCode" IS NOT NULL AND v_tx."operationCode" <> '' 
              THEN ' (Operación: ' || v_tx."operationCode" || ')' 
              ELSE '' 
            END || ' fue rechazado.' || E'\\n\\n' ||
            'Motivo / Observación: ' || v_clean_notes || E'\\n\\n' ||
            'Por favor verifica los datos o sube un nuevo comprobante legible desde la sección de Saldo.';
        ELSE
          v_news_desc := 'Tu comprobante de recarga por S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') || 
            CASE WHEN v_tx."operationCode" IS NOT NULL AND v_tx."operationCode" <> '' 
              THEN ' (Operación: ' || v_tx."operationCode" || ')' 
              ELSE '' 
            END || ' fue rechazado por el administrador.' || E'\\n\\n' ||
            'Por favor verifica tus datos o envía un nuevo comprobante legible desde la sección de Saldo.';
        END IF;

        -- Insertar en la tabla de novedades para este negocio en específico
        INSERT INTO public.news (
          id,
          badge,
          "dateStr",
          title,
          description,
          "targetAudience",
          "isPublished",
          "authorId",
          "storeId",
          "createdAt",
          "updatedAt"
        ) VALUES (
          v_news_id,
          v_badge,
          TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          v_news_title,
          v_news_desc,
          'todos'::"NewsTargetAudience",
          TRUE,
          v_admin_id,
          v_tx."storeId",
          NOW(),
          NOW()
        );
      END IF;

      UPDATE public.balance_transactions
      SET status = v_new_status,
          "approvedAt" = CASE WHEN p_approve THEN NOW()::text ELSE NULL END,
          "adminNotes" = v_clean_notes,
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
          'notes', v_clean_notes,
          'newBalance', v_new_balance,
          'storeId', v_tx."storeId",
          'storeUsername', v_tx.store_username,
          'newsCreated', (NOT p_approve)
        ),
        v_real_ip,
        p_user_agent,
        NOW()
      );

      RETURN jsonb_build_object(
        'success', true, 
        'status', v_new_status::text, 
        'newBalance', v_new_balance,
        'newsId', v_news_id
      );
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  // 5. Create backwards compatibility 4-args wrapper
  await exec('Create 4-args admin_review_recharge wrapper', `
    CREATE OR REPLACE FUNCTION public.admin_review_recharge(
      p_tx_id TEXT,
      p_approve BOOLEAN,
      p_notes TEXT DEFAULT '',
      p_user_agent TEXT DEFAULT NULL
    ) RETURNS JSONB AS $$
    BEGIN
      RETURN public.admin_review_recharge(p_tx_id, p_approve, p_notes, p_user_agent, 'AVISO');
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  await exec('Grant execute on 5-arg admin_review_recharge', `
    GRANT EXECUTE ON FUNCTION public.admin_review_recharge(TEXT, BOOLEAN, TEXT, TEXT, TEXT) TO authenticated, service_role;
  `);

  await exec('Grant execute on 4-arg admin_review_recharge', `
    GRANT EXECUTE ON FUNCTION public.admin_review_recharge(TEXT, BOOLEAN, TEXT, TEXT) TO authenticated, service_role;
  `);

  // 6. Drop old admin_save_news
  await exec('Drop old admin_save_news(7 args)', `
    DROP FUNCTION IF EXISTS public.admin_save_news(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT);
  `);
  await exec('Drop old admin_save_news(8 args)', `
    DROP FUNCTION IF EXISTS public.admin_save_news(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT);
  `);

  // 7. Create admin_save_news with storeId
  await exec('Create 8-args admin_save_news', `
    CREATE OR REPLACE FUNCTION public.admin_save_news(
      p_news_id TEXT,
      p_badge TEXT,
      p_title TEXT,
      p_description TEXT,
      p_target_audience TEXT,
      p_is_published BOOLEAN,
      p_user_agent TEXT DEFAULT NULL,
      p_store_id TEXT DEFAULT NULL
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

      BEGIN
        IF p_badge IS NOT NULL AND p_badge <> '' THEN
          v_badge := UPPER(TRIM(p_badge))::"NewsBadge";
        ELSE
          v_badge := 'NUEVO'::"NewsBadge";
        END IF;
      EXCEPTION WHEN OTHERS THEN
        v_badge := 'NUEVO'::"NewsBadge";
      END;

      IF p_news_id IS NOT NULL AND p_news_id <> '' THEN
        v_action := 'EDITAR_NOVEDAD'::"AdminAuditAction";
        UPDATE public.news
        SET badge = COALESCE(v_badge, badge),
            title = COALESCE(p_title, title),
            description = COALESCE(p_description, description),
            "targetAudience" = COALESCE(p_target_audience::"NewsTargetAudience", "targetAudience"),
            "isPublished" = COALESCE(p_is_published, "isPublished"),
            "storeId" = p_store_id,
            "updatedAt" = NOW()
        WHERE id = p_news_id;
      ELSE
        v_action := 'CREAR_NOVEDAD'::"AdminAuditAction";
        INSERT INTO public.news (
          id, badge, "dateStr", title, description, "targetAudience", "isPublished", "authorId", "storeId", "createdAt", "updatedAt"
        ) VALUES (
          v_id,
          v_badge,
          TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          p_title,
          p_description,
          COALESCE(p_target_audience::"NewsTargetAudience", 'todos'::"NewsTargetAudience"),
          COALESCE(p_is_published, TRUE),
          v_admin_id,
          p_store_id,
          NOW(),
          NOW()
        );
      END IF;

      INSERT INTO public.admin_audit_logs (
        "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
      ) VALUES (
        v_admin_id,
        v_action,
        'NewsItem'::"AdminAuditTargetEntity",
        v_id,
        p_title,
        jsonb_build_object(
          'badge', v_badge::TEXT,
          'title', p_title,
          'targetAudience', p_target_audience,
          'isPublished', p_is_published,
          'storeId', p_store_id
        ),
        v_real_ip,
        p_user_agent,
        NOW()
      );

      RETURN jsonb_build_object(
        'success', TRUE,
        'id', v_id,
        'badge', v_badge::TEXT,
        'action', v_action::TEXT
      );
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  await exec('Create 7-args admin_save_news wrapper', `
    CREATE OR REPLACE FUNCTION public.admin_save_news(
      p_news_id TEXT,
      p_badge TEXT,
      p_title TEXT,
      p_description TEXT,
      p_target_audience TEXT,
      p_is_published BOOLEAN,
      p_user_agent TEXT DEFAULT NULL
    ) RETURNS JSONB AS $$
    BEGIN
      RETURN public.admin_save_news(p_news_id, p_badge, p_title, p_description, p_target_audience, p_is_published, p_user_agent, NULL);
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
  `);

  await exec('Grant execute on 8-args admin_save_news', `
    GRANT EXECUTE ON FUNCTION public.admin_save_news(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT) TO authenticated, service_role;
  `);

  await exec('Grant execute on 7-args admin_save_news', `
    GRANT EXECUTE ON FUNCTION public.admin_save_news(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated, service_role;
  `);

  // 8. Backfill notification for the recent rejected transaction in screenshot
  const existingRejectNews = await prisma.$queryRawUnsafe(`
    SELECT id FROM public.news WHERE description LIKE '%intentar de nuevo no pudimos verificar el pago%'
  `) as any[];

  if (existingRejectNews.length === 0) {
    const store = await prisma.$queryRawUnsafe(`SELECT id FROM public.stores WHERE username = 'bytedav' LIMIT 1`) as any[];
    if (store.length > 0) {
      const storeId = store[0].id;
      await prisma.$executeRawUnsafe(`
        INSERT INTO public.news (
          id, badge, "dateStr", title, description, "targetAudience", "isPublished", "storeId", "createdAt", "updatedAt"
        ) VALUES (
          gen_random_uuid()::TEXT,
          'AVISO'::"NewsBadge",
          TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'Recarga Rechazada (S/ 12.00)',
          'Tu comprobante de recarga por S/ 12.00 (Operación: 4555) fue rechazado.' || E'\\n\\n' ||
          'Motivo / Observación: intentar de nuevo no pudimos verificar el pago' || E'\\n\\n' ||
          'Por favor verifica los datos o sube un nuevo comprobante legible desde la sección de Saldo.',
          'todos'::"NewsTargetAudience",
          TRUE,
          $1,
          NOW(),
          NOW()
        );
      `, storeId);
      console.log('✅ Backfilled notification for recent rejected test transaction');
    }
  }

  console.log('🎉 Migration finished successfully!');
}

run().catch((e) => {
  console.error('Error applying migration:', e);
  process.exit(1);
}).finally(() => prisma.$disconnect());
