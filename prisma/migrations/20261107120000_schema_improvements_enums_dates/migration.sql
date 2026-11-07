-- =========================================================================
-- MIGRATION: 20261107120000_schema_improvements_enums_dates
-- 1. Enums: Role, NewsTargetAudience, AdminAuditAction, AdminAuditTargetEntity
-- 2. Fechas como DateTime: planExpiryDate, expirationDate, approvedAt, date, dateStr
-- 3. Índices en Subscription, eliminación de redundantes en Store y Category
-- 4. Order: DEFAULT uuid en id, OrderItem: productId con FK e índice
-- 5. User: lastLoginAt, AdminAuditLog: ip, userAgent
-- 6. StorePaymentMethod: adjustmentAmount a DECIMAL(10,2) seguro
-- =========================================================================

-- 1. ENUMS
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'Role') THEN
    CREATE TYPE "Role" AS ENUM ('user', 'admin', 'superadmin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'NewsTargetAudience') THEN
    CREATE TYPE "NewsTargetAudience" AS ENUM ('todos', 'inicial', 'comercial', 'premium');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AdminAuditAction') THEN
    CREATE TYPE "AdminAuditAction" AS ENUM (
      'AGREGAR_SALDO',
      'AGREGAR_SALDO_MANUAL',
      'EDITAR_PLAN',
      'DESACTIVAR_EMPRESA',
      'ACTIVAR_EMPRESA',
      'ELIMINAR_EMPRESA',
      'CREAR_NOVEDAD',
      'PUBLICAR_NOVEDAD',
      'EDITAR_NOVEDAD',
      'ELIMINAR_NOVEDAD',
      'APROBAR_RECARGA',
      'RECHAZAR_RECARGA'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AdminAuditTargetEntity') THEN
    CREATE TYPE "AdminAuditTargetEntity" AS ENUM (
      'Store',
      'Plan',
      'PlanConfig',
      'News',
      'NewsItem',
      'User',
      'BalanceTransaction'
    );
  END IF;
END $$;

-- 2. USUARIOS: Role y lastLoginAt
UPDATE "users" 
SET "role" = 'user' 
WHERE "role" NOT IN ('user', 'admin', 'superadmin');

ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "role" TYPE "Role" USING "role"::"Role";
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'user'::"Role";

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3);

-- 3. NOVEDADES: NewsTargetAudience y dateStr
UPDATE "news" 
SET "targetAudience" = 'todos' 
WHERE "targetAudience" NOT IN ('todos', 'inicial', 'comercial', 'premium');

ALTER TABLE "news" ALTER COLUMN "targetAudience" DROP DEFAULT;
ALTER TABLE "news" ALTER COLUMN "targetAudience" TYPE "NewsTargetAudience" USING "targetAudience"::"NewsTargetAudience";
ALTER TABLE "news" ALTER COLUMN "targetAudience" SET DEFAULT 'todos'::"NewsTargetAudience";

ALTER TABLE "news" ALTER COLUMN "dateStr" DROP NOT NULL;
ALTER TABLE "news" 
  ALTER COLUMN "dateStr" TYPE TIMESTAMP(3) 
  USING CASE 
    WHEN "dateStr" IS NULL OR TRIM("dateStr") = '' THEN "createdAt"
    WHEN "dateStr" ~ '^\d{4}-\d{2}-\d{2}' THEN "dateStr"::TIMESTAMP(3)
    ELSE "createdAt"
  END;

-- 4. AUDITORÍA: Enums, ip, userAgent
UPDATE "admin_audit_logs" 
SET "action" = 'AGREGAR_SALDO' 
WHERE "action" NOT IN (
  'AGREGAR_SALDO', 'AGREGAR_SALDO_MANUAL', 'EDITAR_PLAN', 'DESACTIVAR_EMPRESA', 
  'ACTIVAR_EMPRESA', 'ELIMINAR_EMPRESA', 'CREAR_NOVEDAD', 'PUBLICAR_NOVEDAD', 
  'EDITAR_NOVEDAD', 'ELIMINAR_NOVEDAD', 'APROBAR_RECARGA', 'RECHAZAR_RECARGA'
);

UPDATE "admin_audit_logs" 
SET "targetEntity" = 'Store' 
WHERE "targetEntity" NOT IN (
  'Store', 'Plan', 'PlanConfig', 'News', 'NewsItem', 'User', 'BalanceTransaction'
);

ALTER TABLE "admin_audit_logs" 
  ALTER COLUMN "action" TYPE "AdminAuditAction" USING "action"::"AdminAuditAction";

ALTER TABLE "admin_audit_logs" 
  ALTER COLUMN "targetEntity" TYPE "AdminAuditTargetEntity" USING "targetEntity"::"AdminAuditTargetEntity";

ALTER TABLE "admin_audit_logs" ADD COLUMN IF NOT EXISTS "ip" TEXT;
ALTER TABLE "admin_audit_logs" ADD COLUMN IF NOT EXISTS "userAgent" TEXT;

-- 5. FECHAS: Subscription, Coupon, BalanceTransaction, Order
ALTER TABLE "subscriptions" 
  ALTER COLUMN "planExpiryDate" TYPE TIMESTAMP(3) 
  USING CASE 
    WHEN "planExpiryDate" IS NULL OR TRIM("planExpiryDate") = '' THEN NULL
    WHEN "planExpiryDate" ~ '^\d{4}-\d{2}-\d{2}' THEN "planExpiryDate"::TIMESTAMP(3)
    WHEN "planExpiryDate" ~ '^\d{1,2}/\d{1,2}/\d{4}' THEN to_timestamp("planExpiryDate", 'DD/MM/YYYY')
    ELSE NULL
  END;

ALTER TABLE "coupons" 
  ALTER COLUMN "expirationDate" TYPE TIMESTAMP(3) 
  USING CASE 
    WHEN "expirationDate" IS NULL OR TRIM("expirationDate") = '' THEN NULL
    WHEN "expirationDate" ~ '^\d{4}-\d{2}-\d{2}' THEN "expirationDate"::TIMESTAMP(3)
    WHEN "expirationDate" ~ '^\d{1,2}/\d{1,2}/\d{4}' THEN to_timestamp("expirationDate", 'DD/MM/YYYY')
    ELSE NULL
  END;

ALTER TABLE "balance_transactions" 
  ALTER COLUMN "approvedAt" TYPE TIMESTAMP(3) 
  USING CASE 
    WHEN "approvedAt" IS NULL OR TRIM("approvedAt") = '' THEN NULL
    WHEN "approvedAt" ~ '^\d{4}-\d{2}-\d{2}' THEN "approvedAt"::TIMESTAMP(3)
    ELSE "createdAt"
  END;

ALTER TABLE "balance_transactions" ALTER COLUMN "date" DROP NOT NULL;
ALTER TABLE "balance_transactions" 
  ALTER COLUMN "date" TYPE TIMESTAMP(3) 
  USING CASE 
    WHEN "date" IS NULL OR TRIM("date") = '' THEN "createdAt"
    WHEN "date" ~ '^\d{4}-\d{2}-\d{2}' THEN "date"::TIMESTAMP(3)
    ELSE "createdAt"
  END;

ALTER TABLE "orders" ALTER COLUMN "dateStr" DROP NOT NULL;
ALTER TABLE "orders" 
  ALTER COLUMN "dateStr" TYPE TIMESTAMP(3) 
  USING CASE 
    WHEN "dateStr" IS NULL OR TRIM("dateStr") = '' THEN "createdAt"
    WHEN "dateStr" ~ '^\d{4}-\d{2}-\d{2}' THEN "dateStr"::TIMESTAMP(3)
    ELSE "createdAt"
  END;

-- 6. ÍNDICES: Subscription, Store, Category
CREATE INDEX IF NOT EXISTS "subscriptions_planExpiryDate_idx" ON "subscriptions"("planExpiryDate");
CREATE INDEX IF NOT EXISTS "subscriptions_planIsActive_idx" ON "subscriptions"("planIsActive");

DROP INDEX IF EXISTS "stores_username_idx";
DROP INDEX IF EXISTS "categories_storeId_id_key";

-- 7. PEDIDOS: Default UUID en Order y productId en OrderItem
ALTER TABLE "orders" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();

ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "productId" TEXT;
CREATE INDEX IF NOT EXISTS "order_items_productId_idx" ON "order_items"("productId");

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_items_productId_fkey'
  ) THEN
    ALTER TABLE "order_items" ADD CONSTRAINT "order_items_productId_fkey" 
      FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 8. MÉTODOS DE PAGO: adjustmentAmount a DECIMAL(10,2) seguro
ALTER TABLE "store_payment_methods" ALTER COLUMN "adjustmentAmount" DROP DEFAULT;
ALTER TABLE "store_payment_methods" ALTER COLUMN "adjustmentAmount" DROP NOT NULL;
ALTER TABLE "store_payment_methods" 
  ALTER COLUMN "adjustmentAmount" TYPE DECIMAL(10,2) 
  USING NULLIF(TRIM("adjustmentAmount"), '')::DECIMAL(10,2);
