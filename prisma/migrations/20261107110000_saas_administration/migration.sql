-- =========================================================================
-- MIGRATION: 20261107110000_saas_administration
-- Tablas y relaciones para la administración del SaaS:
-- 1. Tabla de Planes (plans) editable por el SuperAdmin
-- 2. Rol y estado en usuarios (users: role, isActive, notes)
-- 3. Estado administrativo y notas en empresas (stores: disabledReason, adminNotes, planConfigId)
-- 4. Transacciones administrativas (balance_transactions: adminNotes, adminUserId)
-- 5. Novedades administrables (news: targetAudience, isPublished, authorId, updatedAt)
-- 6. Auditoría de acciones del administrador (admin_audit_logs)
-- =========================================================================

-- 1. Tabla de Planes del SaaS (plans)
CREATE TABLE IF NOT EXISTS "plans" (
    "id" TEXT NOT NULL,
    "planKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "maxProducts" TEXT NOT NULL DEFAULT 'Sin límite.',
    "productLimit" INTEGER,
    "badgeBg" TEXT NOT NULL DEFAULT 'bg-[#86efac]',
    "badgeText" TEXT NOT NULL DEFAULT 'text-slate-800',
    "monthlyRatePEN" DECIMAL(10,2) NOT NULL,
    "trimestralMonthlyRatePEN" DECIMAL(10,2) NOT NULL,
    "trimestralTotalPricePEN" DECIMAL(10,2) NOT NULL,
    "trimestralOriginalPricePEN" DECIMAL(10,2) NOT NULL,
    "trimestralDiscountPercent" INTEGER NOT NULL DEFAULT 0,
    "anualMonthlyRatePEN" DECIMAL(10,2) NOT NULL,
    "anualTotalPricePEN" DECIMAL(10,2) NOT NULL,
    "anualOriginalPricePEN" DECIMAL(10,2) NOT NULL,
    "anualDiscountPercent" INTEGER NOT NULL DEFAULT 0,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "plans_planKey_key" ON "plans"("planKey");

-- Seed de planes oficiales de la plataforma
INSERT INTO "plans" (
    "id", "planKey", "name", "maxProducts", "productLimit", "badgeBg", "badgeText",
    "monthlyRatePEN", "trimestralMonthlyRatePEN", "trimestralTotalPricePEN", "trimestralOriginalPricePEN", "trimestralDiscountPercent",
    "anualMonthlyRatePEN", "anualTotalPricePEN", "anualOriginalPricePEN", "anualDiscountPercent", "features", "isActive", "sortOrder"
) VALUES 
(
    'plan_inicial', 'inicial', 'PLAN INICIAL', 'Hasta 50 productos.', 50, 'bg-[#86efac]', 'text-slate-800',
    19.00, 15.00, 45.00, 57.00, 21,
    14.00, 168.00, 228.00, 26, ARRAY['Hasta 50 productos', 'Catálogo online en WhatsApp', 'Panel de pedidos y métricas', 'Soporte estándar'], true, 1
),
(
    'plan_comercial', 'comercial', 'PLAN COMERCIAL', 'Hasta 100 productos.', 100, 'bg-[#ff7b72]', 'text-white',
    30.00, 25.50, 76.50, 90.00, 15,
    22.50, 270.00, 360.00, 25, ARRAY['Hasta 100 productos', 'Catálogo online en WhatsApp', 'Seguimiento de pedidos en vivo', 'Personalización de colores y logo', 'Soporte prioritario'], true, 2
),
(
    'plan_premium', 'premium', 'PLAN PREMIUM', 'Sin límite.', NULL, 'bg-[#a855f7]', 'text-white',
    60.00, 51.00, 153.00, 180.00, 15,
    45.00, 540.00, 720.00, 25, ARRAY['Productos ilimitados', 'Catálogo online en WhatsApp', 'Seguimiento de pedidos en vivo', 'Personalización completa y dominio', 'Reportes avanzados y exportación', 'Soporte VIP 24/7'], true, 3
)
ON CONFLICT ("planKey") DO NOTHING;

-- 2. Actualizar tabla users con rol y estado
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role" TEXT NOT NULL DEFAULT 'user';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "notes" TEXT;

-- 3. Actualizar tabla stores con motivo de desactivación, notas y relación a plans
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "disabledReason" TEXT;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "adminNotes" TEXT;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "planConfigId" TEXT;

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stores_planConfigId_fkey'
  ) THEN
    ALTER TABLE "stores" ADD CONSTRAINT "stores_planConfigId_fkey" FOREIGN KEY ("planConfigId") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Actualizar tabla subscriptions con relación a plans
ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "planConfigId" TEXT;

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'subscriptions_planConfigId_fkey'
  ) THEN
    ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_planConfigId_fkey" FOREIGN KEY ("planConfigId") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Actualizar enum BalanceTransactionType y tabla balance_transactions
DO $$ 
BEGIN
  ALTER TYPE "BalanceTransactionType" ADD VALUE IF NOT EXISTS 'recarga_manual_admin';
  ALTER TYPE "BalanceTransactionType" ADD VALUE IF NOT EXISTS 'ajuste_admin';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "balance_transactions" ADD COLUMN IF NOT EXISTS "adminNotes" TEXT;
ALTER TABLE "balance_transactions" ADD COLUMN IF NOT EXISTS "adminUserId" TEXT;

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'balance_transactions_adminUserId_fkey'
  ) THEN
    ALTER TABLE "balance_transactions" ADD CONSTRAINT "balance_transactions_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 6. Actualizar tabla news con autor, visibilidad y audiencia
ALTER TABLE "news" ADD COLUMN IF NOT EXISTS "targetAudience" TEXT NOT NULL DEFAULT 'todos';
ALTER TABLE "news" ADD COLUMN IF NOT EXISTS "isPublished" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "news" ADD COLUMN IF NOT EXISTS "authorId" TEXT;
ALTER TABLE "news" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'news_authorId_fkey'
  ) THEN
    ALTER TABLE "news" ADD CONSTRAINT "news_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 7. Crear tabla de auditoría del administrador (admin_audit_logs)
CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT,
    "action" TEXT NOT NULL,
    "targetEntity" TEXT NOT NULL,
    "targetId" TEXT,
    "targetName" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "admin_audit_logs_adminUserId_idx" ON "admin_audit_logs"("adminUserId");
CREATE INDEX IF NOT EXISTS "admin_audit_logs_action_idx" ON "admin_audit_logs"("action");
CREATE INDEX IF NOT EXISTS "admin_audit_logs_createdAt_idx" ON "admin_audit_logs"("createdAt");

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'admin_audit_logs_adminUserId_fkey'
  ) THEN
    ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 8. Tabla de Configuración Global de la Plataforma (platform_settings)
CREATE TABLE IF NOT EXISTS "platform_settings" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "description" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "platform_settings_key_key" ON "platform_settings"("key");

