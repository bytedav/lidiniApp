-- Audit Normalization, Missing FKs, Promotion Relations, Customer/Conversation & Payment Sync, Stock-on-Test Fix

-- 1. Missing Foreign Keys on store_customer_events and chatbot_payment_requests
DELETE FROM public.store_customer_events e
WHERE NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = e."storeId");

DO $$ BEGIN
  ALTER TABLE public.store_customer_events
    ADD CONSTRAINT "store_customer_events_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES public.stores(id)
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

UPDATE public.chatbot_payment_requests r
SET "reviewedByUserId" = NULL
WHERE r."reviewedByUserId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = r."reviewedByUserId");

DO $$ BEGIN
  ALTER TABLE public.chatbot_payment_requests
    ADD CONSTRAINT "chatbot_payment_requests_reviewedByUserId_fkey"
    FOREIGN KEY ("reviewedByUserId") REFERENCES public.users(id)
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "chatbot_payment_requests_reviewedByUserId_idx"
  ON public.chatbot_payment_requests ("reviewedByUserId");

CREATE INDEX IF NOT EXISTS "promotion_history_targetPromotionId_idx"
  ON public.promotion_history ("targetPromotionId");

-- 2. Normalized Join Tables for Promotions (promotion_products & promotion_categories)
CREATE TABLE IF NOT EXISTS public.promotion_products (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "promotionId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "isExcluded" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "promotion_products_pkey" PRIMARY KEY (id),
  CONSTRAINT "promotion_products_promotionId_fkey"
    FOREIGN KEY ("promotionId") REFERENCES public.promotions(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "promotion_products_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES public.products(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "promotion_products_promotionId_productId_key"
  ON public.promotion_products ("promotionId", "productId");
CREATE INDEX IF NOT EXISTS "promotion_products_promotionId_isExcluded_idx"
  ON public.promotion_products ("promotionId", "isExcluded");
CREATE INDEX IF NOT EXISTS "promotion_products_productId_idx"
  ON public.promotion_products ("productId");

CREATE TABLE IF NOT EXISTS public.promotion_categories (
  id TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "promotionId" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "promotion_categories_pkey" PRIMARY KEY (id),
  CONSTRAINT "promotion_categories_promotionId_fkey"
    FOREIGN KEY ("promotionId") REFERENCES public.promotions(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "promotion_categories_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES public.categories(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "promotion_categories_promotionId_categoryId_key"
  ON public.promotion_categories ("promotionId", "categoryId");
CREATE INDEX IF NOT EXISTS "promotion_categories_promotionId_idx"
  ON public.promotion_categories ("promotionId");
CREATE INDEX IF NOT EXISTS "promotion_categories_categoryId_idx"
  ON public.promotion_categories ("categoryId");

-- Backfill promotion_products & promotion_categories from existing JSONB arrays
INSERT INTO public.promotion_products ("promotionId", "productId", "isExcluded")
SELECT p.id, pr.id, false
FROM public.promotions p
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(p."productIds"::jsonb) = 'array' THEN p."productIds"::jsonb ELSE '[]'::jsonb END
) AS pid(val)
JOIN public.products pr ON pr.id = pid.val AND pr."storeId" = p."storeId"
ON CONFLICT ("promotionId", "productId") DO NOTHING;

INSERT INTO public.promotion_products ("promotionId", "productId", "isExcluded")
SELECT p.id, pr.id, true
FROM public.promotions p
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(p."excludedProductIds"::jsonb) = 'array' THEN p."excludedProductIds"::jsonb ELSE '[]'::jsonb END
) AS pid(val)
JOIN public.products pr ON pr.id = pid.val AND pr."storeId" = p."storeId"
ON CONFLICT ("promotionId", "productId") DO UPDATE SET "isExcluded" = true;

INSERT INTO public.promotion_categories ("promotionId", "categoryId")
SELECT p.id, c.id
FROM public.promotions p
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(p."categoryNames"::jsonb) = 'array' THEN p."categoryNames"::jsonb ELSE '[]'::jsonb END
) AS cname(val)
JOIN public.categories c ON LOWER(TRIM(c.name)) = LOWER(TRIM(cname.val)) AND c."storeId" = p."storeId"
ON CONFLICT ("promotionId", "categoryId") DO NOTHING;

-- RLS & GRANTs for promotion_products & promotion_categories
ALTER TABLE public.promotion_products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "promotion_products_owner_all" ON public.promotion_products;
CREATE POLICY "promotion_products_owner_all"
  ON public.promotion_products FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.promotions pr
      WHERE pr.id = "promotionId" AND (public.owns_store(pr."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.promotions pr
      WHERE pr.id = "promotionId" AND (public.owns_store(pr."storeId"::text) OR public.is_admin())
    )
  );
DROP POLICY IF EXISTS "promotion_products_public_read" ON public.promotion_products;
CREATE POLICY "promotion_products_public_read"
  ON public.promotion_products FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.promotions pr
      JOIN public.stores s ON s.id = pr."storeId"
      WHERE pr.id = "promotionId"
        AND pr."isActive" = true
        AND s."deletedAt" IS NULL
    )
  );
GRANT SELECT ON public.promotion_products TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.promotion_products TO authenticated, service_role;

ALTER TABLE public.promotion_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "promotion_categories_owner_all" ON public.promotion_categories;
CREATE POLICY "promotion_categories_owner_all"
  ON public.promotion_categories FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.promotions pr
      WHERE pr.id = "promotionId" AND (public.owns_store(pr."storeId"::text) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.promotions pr
      WHERE pr.id = "promotionId" AND (public.owns_store(pr."storeId"::text) OR public.is_admin())
    )
  );
DROP POLICY IF EXISTS "promotion_categories_public_read" ON public.promotion_categories;
CREATE POLICY "promotion_categories_public_read"
  ON public.promotion_categories FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.promotions pr
      JOIN public.stores s ON s.id = pr."storeId"
      WHERE pr.id = "promotionId"
        AND pr."isActive" = true
        AND s."deletedAt" IS NULL
    )
  );
GRANT SELECT ON public.promotion_categories TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.promotion_categories TO authenticated, service_role;

-- 3. Case-insensitive email normalization on users & stores
UPDATE public.users
SET email = LOWER(TRIM(email)), "updatedAt" = NOW()
WHERE email IS DISTINCT FROM LOWER(TRIM(email));

UPDATE public.stores
SET email = LOWER(TRIM(email)), "updatedAt" = NOW()
WHERE email <> '' AND email IS DISTINCT FROM LOWER(TRIM(email));

CREATE INDEX IF NOT EXISTS "users_email_lower_idx"
  ON public.users (LOWER(email));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
  VALUES (NEW.id::text, LOWER(TRIM(NEW.email)), 'user', true, COALESCE(NEW.created_at, NOW()), NOW())
  ON CONFLICT (id) DO UPDATE
    SET email = LOWER(TRIM(EXCLUDED.email)),
        "updatedAt" = NOW();
  RETURN NEW;
EXCEPTION WHEN unique_violation THEN
  UPDATE public.users
     SET id = NEW.id::text,
         email = LOWER(TRIM(NEW.email)),
         "updatedAt" = NOW()
   WHERE LOWER(TRIM(email)) = LOWER(TRIM(NEW.email));
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_auth_user_updated()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.users u
     SET email       = LOWER(TRIM(NEW.email)),
         "updatedAt" = NOW()
   WHERE u.id = NEW.id::text
     AND u.email IS DISTINCT FROM LOWER(TRIM(NEW.email));
  IF LOWER(TRIM(NEW.email)) IS DISTINCT FROM LOWER(TRIM(OLD.email)) THEN
    UPDATE public.stores s
       SET email = LOWER(TRIM(NEW.email)),
           "updatedAt" = NOW()
     WHERE s."userId"::text = NEW.id::text
       AND LOWER(TRIM(s.email)) = LOWER(TRIM(OLD.email));
  END IF;
  RETURN NEW;
END;
$function$;

-- 4. Unify Chatbot Conversation CRM Fields <-> StoreCustomer & Remove Stale cartData.crmMeta
UPDATE public.chatbot_conversations
SET
  "isSale" = COALESCE("isSale", COALESCE(("cartData"::jsonb #>> '{crmMeta,isSale}')::boolean, false)),
  "pauseReason" = COALESCE(
    "pauseReason",
    CASE
      WHEN ("cartData"::jsonb #>> '{crmMeta,pauseReason}') IN ('manual', 'handoff', 'sale', 'cell_reply', 'history')
      THEN ("cartData"::jsonb #>> '{crmMeta,pauseReason}')::"ChatbotPauseRuleKey"
      ELSE NULL
    END
  ),
  unsubscribed = COALESCE(unsubscribed, COALESCE(("cartData"::jsonb #>> '{crmMeta,unsubscribed}')::boolean, false)),
  "contactEmail" = COALESCE("contactEmail", NULLIF(TRIM("cartData"::jsonb #>> '{crmMeta,contactEmail}'), '')),
  "contactCountry" = COALESCE("contactCountry", NULLIF(TRIM("cartData"::jsonb #>> '{crmMeta,contactCountry}'), '')),
  "contactLanguage" = COALESCE("contactLanguage", NULLIF(TRIM("cartData"::jsonb #>> '{crmMeta,contactLanguage}'), '')),
  "contactPermission" = COALESCE("contactPermission", COALESCE(("cartData"::jsonb #>> '{crmMeta,contactPermission}')::boolean, true)),
  "cartData" = ("cartData"::jsonb - 'crmMeta')::jsonb
WHERE ("cartData"::jsonb ? 'crmMeta');

CREATE OR REPLACE FUNCTION public.sync_store_customer_to_convs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;
  IF (
    NEW.name IS DISTINCT FROM OLD.name
    OR NEW.email IS DISTINCT FROM OLD.email
    OR NEW.country IS DISTINCT FROM OLD.country
    OR NEW.language IS DISTINCT FROM OLD.language
    OR NEW."optInStatus" IS DISTINCT FROM OLD."optInStatus"
  ) THEN
    UPDATE public.chatbot_conversations
    SET
      "customerName" = COALESCE(NULLIF(TRIM(NEW.name), ''), "customerName"),
      "contactEmail" = NEW.email,
      "contactCountry" = NEW.country,
      "contactLanguage" = NEW.language,
      unsubscribed = (NEW."optInStatus" = 'de_baja'::"ContactOptInStatus"),
      "contactPermission" = (NEW."optInStatus" <> 'de_baja'::"ContactOptInStatus"),
      "updatedAt" = NOW()
    WHERE "customerId" = NEW.id;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_store_customer_to_convs ON public.store_customers;
CREATE TRIGGER trg_sync_store_customer_to_convs
AFTER UPDATE ON public.store_customers
FOR EACH ROW
EXECUTE FUNCTION public.sync_store_customer_to_convs();

CREATE OR REPLACE FUNCTION public.sync_chatbot_conv_to_customer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF pg_trigger_depth() > 1 OR NEW."customerId" IS NULL THEN
    RETURN NEW;
  END IF;
  IF (
    NEW."customerName" IS DISTINCT FROM OLD."customerName"
    OR NEW."contactEmail" IS DISTINCT FROM OLD."contactEmail"
    OR NEW."contactCountry" IS DISTINCT FROM OLD."contactCountry"
    OR NEW."contactLanguage" IS DISTINCT FROM OLD."contactLanguage"
    OR NEW.unsubscribed IS DISTINCT FROM OLD.unsubscribed
    OR NEW."contactPermission" IS DISTINCT FROM OLD."contactPermission"
  ) THEN
    UPDATE public.store_customers
    SET
      name = CASE WHEN COALESCE(TRIM(NEW."customerName"), '') <> '' THEN TRIM(NEW."customerName") ELSE name END,
      email = COALESCE(NEW."contactEmail", email),
      country = COALESCE(NEW."contactCountry", country),
      language = COALESCE(NEW."contactLanguage", language),
      "optInStatus" = CASE
        WHEN NEW.unsubscribed = true OR NEW."contactPermission" = false THEN 'de_baja'::"ContactOptInStatus"
        WHEN "optInStatus" = 'de_baja'::"ContactOptInStatus" AND NEW.unsubscribed = false AND NEW."contactPermission" = true THEN 'sin_confirmar'::"ContactOptInStatus"
        ELSE "optInStatus"
      END,
      "updatedAt" = NOW()
    WHERE id = NEW."customerId";
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_chatbot_conv_to_customer ON public.chatbot_conversations;
CREATE TRIGGER trg_sync_chatbot_conv_to_customer
AFTER UPDATE ON public.chatbot_conversations
FOR EACH ROW
EXECUTE FUNCTION public.sync_chatbot_conv_to_customer();

-- 5. Payment Config Normalization Backfill (ensure every active store has store_payment_configs & store_manual_payment_methods)
INSERT INTO public.store_payment_configs (
  id, "storeId", "onlinePaymentEnabled", "mercadoPagoConnected", "mercadoPagoAccountLabel",
  "paymentTiming", "qrAttachmentEnabled", "qrImages", "notifyNewReceipts", "notifyBuyerRejection"
)
SELECT
  'paycfg_' || s.id,
  s.id,
  false,
  false,
  '',
  'al_confirmar'::"OnlinePaymentTiming",
  false,
  ARRAY[]::text[],
  false,
  true
FROM public.stores s
WHERE s."deletedAt" IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.store_payment_configs c WHERE c."storeId" = s.id)
ON CONFLICT ("storeId") DO NOTHING;

-- Backfill manual methods for stores that have paymentConfig but 0 manualMethods (syncing from legacy store_payment_methods where present)
INSERT INTO public.store_manual_payment_methods (
  id, "storeId", "paymentConfigId", name, instructions, category, "isActive", "sortOrder"
)
SELECT
  s.id || '_' || spm."methodKey",
  s.id,
  cfg.id,
  CASE spm."methodKey"
    WHEN 'yapePlin' THEN 'Yape / Plin'
    WHEN 'transfer' THEN COALESCE(NULLIF(TRIM(spm."bankName"), ''), 'Transferencia bancaria')
    WHEN 'cash' THEN 'Efectivo'
    ELSE COALESCE(NULLIF(TRIM(spm.name), ''), 'A coordinar')
  END,
  TRIM(BOTH ' · ' FROM CONCAT_WS(' · ',
    NULLIF(TRIM(spm.instructions), ''),
    NULLIF(TRIM(spm."accountHolder"), ''),
    NULLIF(TRIM(spm."accountNumber"), ''),
    NULLIF(TRIM(spm."cciOrAlias"), ''),
    NULLIF(TRIM(spm.phone), '')
  )),
  CASE spm."methodKey"
    WHEN 'yapePlin' THEN 'Billetera digital'
    WHEN 'transfer' THEN 'Transferencia bancaria'
    WHEN 'cash' THEN 'Efectivo'
    ELSE 'Otro'
  END,
  spm."isActive",
  CASE spm."methodKey"
    WHEN 'yapePlin' THEN 0
    WHEN 'transfer' THEN 1
    WHEN 'cash' THEN 2
    ELSE 3
  END
FROM public.stores s
JOIN public.store_payment_configs cfg ON cfg."storeId" = s.id
JOIN public.store_payment_methods spm ON spm."storeId" = s.id
WHERE s."deletedAt" IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.store_manual_payment_methods smm WHERE smm."storeId" = s.id)
ON CONFLICT (id) DO NOTHING;

-- For any remaining active store without either legacy or manual payment methods, seed default Cash + Yape inactive
INSERT INTO public.store_manual_payment_methods (
  id, "storeId", "paymentConfigId", name, instructions, category, "isActive", "sortOrder"
)
SELECT
  s.id || '_pm_cash',
  s.id,
  cfg.id,
  'Efectivo',
  'Pago en efectivo al recibir el pedido.',
  'Efectivo',
  true,
  0
FROM public.stores s
JOIN public.store_payment_configs cfg ON cfg."storeId" = s.id
WHERE s."deletedAt" IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.store_manual_payment_methods smm WHERE smm."storeId" = s.id)
ON CONFLICT (id) DO NOTHING;

-- 6. Fix Test Orders Stock Bug + Automatic Customer Stats Trigger & Backfill
CREATE OR REPLACE FUNCTION public.orders_before_insert_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
BEGIN
  IF v_jwt_role = 'anon' THEN
    NEW.status := 'Pendiente';
  ELSIF v_jwt_role <> '' AND NOT (public.owns_store(NEW."storeId"::text) OR public.is_admin()) THEN
    NEW.status := 'Pendiente';
  END IF;
  IF COALESCE(NEW."isTestOrder", false) THEN
    NEW."stockCommitted" := false;
  ELSE
    NEW."stockCommitted" := public.order_status_commits_stock(NEW.status::text);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.orders_after_status_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
  v_new  TEXT := NEW.status::text;
BEGIN
  IF COALESCE(NEW."isTestOrder", false) THEN
    IF NEW."stockCommitted" THEN
      FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
        PERFORM public.restore_item_stock(v_item.id::text);
      END LOOP;
      UPDATE public.orders SET "stockCommitted" = false WHERE id::text = NEW.id::text;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW."isTestOrder" IS NOT DISTINCT FROM OLD."isTestOrder" THEN
    RETURN NEW;
  END IF;

  IF public.order_status_commits_stock(v_new) AND NOT NEW."stockCommitted" THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.deduct_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = true WHERE id::text = NEW.id::text;
  ELSIF v_new IN ('Pendiente', 'Cancelado', 'Rechazado') AND NEW."stockCommitted" THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.restore_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = false WHERE id::text = NEW.id::text;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_orders_after_status_stock ON public.orders;
CREATE TRIGGER trg_orders_after_status_stock
AFTER UPDATE OF status, "isTestOrder" ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.orders_after_status_stock();

CREATE OR REPLACE FUNCTION public.recompute_store_customer_stats(p_customer_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF p_customer_id IS NULL OR TRIM(p_customer_id) = '' THEN
    RETURN;
  END IF;
  UPDATE public.store_customers sc
  SET
    "ordersCount" = sub.cnt,
    "totalSpent"  = sub.spent,
    "lastOrderAt" = sub.last_dt,
    "lastActivityAt" = CASE
      WHEN sub.last_dt IS NOT NULL AND (sc."lastActivityAt" IS NULL OR sub.last_dt > sc."lastActivityAt")
      THEN sub.last_dt
      ELSE sc."lastActivityAt"
    END,
    "updatedAt" = NOW()
  FROM (
    SELECT
      COUNT(o.id) FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      )::int AS cnt,
      COALESCE(SUM(o.amount) FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      ), 0.00)::numeric(10,2) AS spent,
      MAX(o."createdAt") FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      ) AS last_dt
    FROM public.orders o
    WHERE o."customerId" = p_customer_id
  ) sub
  WHERE sc.id = p_customer_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.orders_sync_customer_stats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."customerId" IS NOT NULL THEN
      PERFORM public.recompute_store_customer_stats(OLD."customerId");
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD."customerId" IS NOT NULL AND OLD."customerId" IS DISTINCT FROM NEW."customerId" THEN
      PERFORM public.recompute_store_customer_stats(OLD."customerId");
    END IF;
    IF NEW."customerId" IS NOT NULL THEN
      PERFORM public.recompute_store_customer_stats(NEW."customerId");
    END IF;
    RETURN NEW;
  ELSE
    IF NEW."customerId" IS NOT NULL THEN
      PERFORM public.recompute_store_customer_stats(NEW."customerId");
    END IF;
    RETURN NEW;
  END IF;
END;
$function$;

DROP TRIGGER IF EXISTS trg_orders_sync_customer_stats ON public.orders;
CREATE TRIGGER trg_orders_sync_customer_stats
AFTER INSERT OR UPDATE OF amount, status, "isTestOrder", "customerId" OR DELETE ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.orders_sync_customer_stats();

-- 7. Backfill orphan orders.customerId -> matching store_customers, backfill missing orderNumber, and recompute all customer stats
UPDATE public.orders o
SET "customerId" = (
  SELECT sc.id
  FROM public.store_customers sc
  WHERE sc."storeId" = o."storeId"
    AND RIGHT(REGEXP_REPLACE(sc.phone, '\D', '', 'g'), 9) = RIGHT(REGEXP_REPLACE(o."customerPhone", '\D', '', 'g'), 9)
  ORDER BY sc."createdAt" ASC
  LIMIT 1
)
WHERE o."customerId" IS NULL
  AND COALESCE(TRIM(o."customerPhone"), '') <> ''
  AND LENGTH(REGEXP_REPLACE(o."customerPhone", '\D', '', 'g')) >= 5;

UPDATE public.orders o
SET "customerId" = (
  SELECT sc.id
  FROM public.store_customers sc
  WHERE sc."storeId" = o."storeId"
    AND LOWER(TRIM(sc.name)) = LOWER(TRIM(o."customerName"))
  ORDER BY (CASE WHEN COALESCE(TRIM(sc.phone), '') <> '' THEN 0 ELSE 1 END) ASC, sc."createdAt" ASC
  LIMIT 1
)
WHERE o."customerId" IS NULL
  AND COALESCE(TRIM(o."customerName"), '') <> ''
  AND LOWER(TRIM(o."customerName")) NOT IN ('cliente', 'cliente mostrador');

-- Ensure missing orderNumbers on existing orders are filled uniquely per store
WITH numbered AS (
  SELECT
    o.id,
    o."storeId",
    ROW_NUMBER() OVER (PARTITION BY o."storeId" ORDER BY o."createdAt" ASC, o.id ASC) AS rn,
    COALESCE((
      SELECT MAX(CASE WHEN o2."orderNumber" ~ '^\d+$' THEN o2."orderNumber"::bigint ELSE 0 END)
      FROM public.orders o2
      WHERE o2."storeId" = o."storeId"
    ), 177500) AS base_num
  FROM public.orders o
  WHERE o."orderNumber" IS NULL OR TRIM(o."orderNumber") = ''
)
UPDATE public.orders o
SET "orderNumber" = (GREATEST(numbered.base_num, 177500) + numbered.rn)::text
FROM numbered
WHERE o.id = numbered.id;

-- Recompute every store_customer's stats atomically to remove any historical drift
SELECT public.recompute_store_customer_stats(id) FROM public.store_customers;
