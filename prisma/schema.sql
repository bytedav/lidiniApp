-- ============================================================================
-- LIDINI - DDL SCHEMA PARA POSTGRESQL / SUPABASE
-- Generado a partir de prisma/schema.prisma
-- ============================================================================

-- CreateEnum
CREATE TYPE "DayOfWeek" AS ENUM ('Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado', 'Domingo');
CREATE TYPE "DayScheduleMode" AS ENUM ('con_horarios', 'abierto_24h', 'cerrado');
CREATE TYPE "GroupingMode" AS ENUM ('fluida', 'colapsada');
CREATE TYPE "LayoutBlock" AS ENUM ('vertical', 'horizontal');
CREATE TYPE "VariantSelectionType" AS ENUM ('una', 'ilimitadas', 'definir');
CREATE TYPE "OrderFieldType" AS ENUM ('text', 'textarea', 'radio', 'note');
CREATE TYPE "PaymentAdjustmentOption" AS ENUM ('ninguna_opcion', 'descuento', 'recargo');
CREATE TYPE "PaymentAdjustmentUnit" AS ENUM ('dolar', 'porcentaje');
CREATE TYPE "CouponType" AS ENUM ('percentage', 'fixed');
CREATE TYPE "BalanceTransactionType" AS ENUM ('recarga_yape', 'recarga_transferencia', 'pago_plan');
CREATE TYPE "BalanceTransactionStatus" AS ENUM ('completado', 'pendiente_verificacion', 'rechazado');
CREATE TYPE "OrderStatus" AS ENUM ('Pendiente', 'Confirmado', 'Cobrado', 'Enviado', 'Entregado', 'Cancelado', 'Rechazado', 'Historico');
CREATE TYPE "PlanName" AS ENUM ('PRUEBA_GRATUITA', 'PLAN_INICIAL', 'PLAN_COMERCIAL', 'PLAN_PREMIUM');
CREATE TYPE "BillingCycle" AS ENUM ('mensual', 'trimestral', 'anual');

-- CreateTable: users
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable: stores
CREATE TABLE "stores" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT '',
    "whatsappNumber" TEXT NOT NULL DEFAULT '',
    "personalPhone" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'Perú',
    "email" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "highlightMessage" TEXT NOT NULL DEFAULT '',
    "keywords" TEXT NOT NULL DEFAULT '',
    "hasBusinessHours" BOOLEAN NOT NULL DEFAULT false,
    "businessHoursTimezone" TEXT NOT NULL DEFAULT 'America/Lima',
    "facebookPage" TEXT NOT NULL DEFAULT '',
    "instagramUser" TEXT NOT NULL DEFAULT '',
    "twitterUser" TEXT NOT NULL DEFAULT '',
    "tiktokUser" TEXT NOT NULL DEFAULT '',
    "primaryColor" TEXT NOT NULL DEFAULT '#2a9d8f',
    "isDarkMode" BOOLEAN NOT NULL DEFAULT false,
    "hideDecimals" BOOLEAN NOT NULL DEFAULT false,
    "groupingMode" "GroupingMode" NOT NULL DEFAULT 'colapsada',
    "layoutBlock" "LayoutBlock" NOT NULL DEFAULT 'horizontal',
    "logoUrl" TEXT,
    "bannerUrl" TEXT,
    "mobileBannerUrl" TEXT,
    "deliveryCost" DECIMAL(10,2),
    "balance" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "minOrderGeneral" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "minOrderPickup" DECIMAL(10,2),
    "minOrderDelivery" DECIMAL(10,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable: subscriptions
CREATE TABLE "subscriptions" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "planName" "PlanName" NOT NULL DEFAULT 'PRUEBA_GRATUITA',
    "billingCycle" "BillingCycle" NOT NULL DEFAULT 'trimestral',
    "planExpiryDate" TEXT,
    "planIsActive" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: day_schedules
CREATE TABLE "day_schedules" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "day" "DayOfWeek" NOT NULL,
    "mode" "DayScheduleMode" NOT NULL DEFAULT 'con_horarios',
    CONSTRAINT "day_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable: time_ranges
CREATE TABLE "time_ranges" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "open" TEXT NOT NULL,
    "close" TEXT NOT NULL,
    CONSTRAINT "time_ranges_pkey" PRIMARY KEY ("id")
);

-- CreateTable: categories
CREATE TABLE "categories" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable: products
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "categoryId" TEXT,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "categoryName" TEXT NOT NULL,
    "description" TEXT,
    "imageUrl" TEXT,
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "productType" TEXT,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "hasStock" BOOLEAN NOT NULL DEFAULT true,
    "stockQuantity" INTEGER,
    "manageStock" BOOLEAN DEFAULT false,
    "previousPrice" DECIMAL(10,2),
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "badges" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "weight" TEXT,
    "depth" TEXT,
    "height" TEXT,
    "width" TEXT,
    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable: product_variants
CREATE TABLE "product_variants" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "selectionType" "VariantSelectionType" NOT NULL DEFAULT 'una',
    "minSelections" INTEGER,
    "maxSelections" INTEGER,
    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable: product_variant_options
CREATE TABLE "product_variant_options" (
    "id" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "hasStock" BOOLEAN NOT NULL DEFAULT true,
    "stockQuantity" INTEGER,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "product_variant_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable: order_fields
CREATE TABLE "order_fields" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "clientNote" TEXT,
    "type" "OrderFieldType" DEFAULT 'text',
    CONSTRAINT "order_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable: store_payment_methods
CREATE TABLE "store_payment_methods" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "methodKey" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "instructions" TEXT,
    "bankName" TEXT,
    "accountHolder" TEXT,
    "accountNumber" TEXT,
    "cciOrAlias" TEXT,
    "phone" TEXT,
    "holderName" TEXT,
    "adjustmentOption" "PaymentAdjustmentOption" NOT NULL DEFAULT 'ninguna_opcion',
    "adjustmentUnit" "PaymentAdjustmentUnit" NOT NULL DEFAULT 'dolar',
    "adjustmentAmount" TEXT NOT NULL DEFAULT '',
    "clientNote" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "store_payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable: coupons
CREATE TABLE "coupons" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT,
    "description" TEXT,
    "type" "CouponType" NOT NULL DEFAULT 'percentage',
    "value" DECIMAL(10,2) NOT NULL,
    "minPurchase" DECIMAL(10,2) DEFAULT 0.00,
    "expirationDate" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable: balance_transactions
CREATE TABLE "balance_transactions" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "type" "BalanceTransactionType" NOT NULL,
    "title" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "bonusAmount" DECIMAL(10,2),
    "totalCredit" DECIMAL(10,2),
    "date" TEXT NOT NULL,
    "status" "BalanceTransactionStatus" NOT NULL DEFAULT 'pendiente_verificacion',
    "receiptUrl" TEXT,
    "receiptName" TEXT,
    "operationCode" TEXT,
    "planName" TEXT,
    "approvedAt" TEXT,
    CONSTRAINT "balance_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: orders
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "dateStr" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PEN',
    "status" "OrderStatus" NOT NULL DEFAULT 'Pendiente',
    "customerName" TEXT,
    "customerPhone" TEXT,
    "paymentMethod" TEXT,
    "deliveryMethod" TEXT,
    "shippingAddress" TEXT,
    "notes" TEXT,
    "additionalFieldValues" JSONB,
    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable: order_items
CREATE TABLE "order_items" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- Índices y Restricciones de Unicidad
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "stores_username_key" ON "stores"("username");
CREATE INDEX "stores_username_idx" ON "stores"("username");
CREATE INDEX "stores_userId_idx" ON "stores"("userId");
CREATE UNIQUE INDEX "subscriptions_storeId_key" ON "subscriptions"("storeId");
CREATE INDEX "day_schedules_storeId_idx" ON "day_schedules"("storeId");
CREATE UNIQUE INDEX "day_schedules_storeId_day_key" ON "day_schedules"("storeId", "day");
CREATE INDEX "time_ranges_scheduleId_idx" ON "time_ranges"("scheduleId");
CREATE UNIQUE INDEX "time_ranges_scheduleId_open_close_key" ON "time_ranges"("scheduleId", "open", "close");
CREATE INDEX "categories_storeId_idx" ON "categories"("storeId");
CREATE UNIQUE INDEX "categories_storeId_name_key" ON "categories"("storeId", "name");
CREATE UNIQUE INDEX "categories_storeId_id_key" ON "categories"("storeId", "id");
CREATE INDEX "products_storeId_idx" ON "products"("storeId");
CREATE INDEX "products_storeId_categoryId_idx" ON "products"("storeId", "categoryId");
CREATE UNIQUE INDEX "products_storeId_name_key" ON "products"("storeId", "name");
CREATE INDEX "product_variants_productId_idx" ON "product_variants"("productId");
CREATE UNIQUE INDEX "product_variants_productId_title_key" ON "product_variants"("productId", "title");
CREATE INDEX "product_variant_options_variantId_idx" ON "product_variant_options"("variantId");
CREATE UNIQUE INDEX "product_variant_options_variantId_name_key" ON "product_variant_options"("variantId", "name");
CREATE INDEX "order_fields_storeId_idx" ON "order_fields"("storeId");
CREATE UNIQUE INDEX "order_fields_storeId_name_key" ON "order_fields"("storeId", "name");
CREATE INDEX "store_payment_methods_storeId_idx" ON "store_payment_methods"("storeId");
CREATE UNIQUE INDEX "store_payment_methods_storeId_methodKey_key" ON "store_payment_methods"("storeId", "methodKey");
CREATE INDEX "coupons_storeId_idx" ON "coupons"("storeId");
CREATE UNIQUE INDEX "coupons_storeId_code_key" ON "coupons"("storeId", "code");
CREATE INDEX "balance_transactions_storeId_idx" ON "balance_transactions"("storeId");
CREATE INDEX "balance_transactions_storeId_status_idx" ON "balance_transactions"("storeId", "status");
CREATE INDEX "balance_transactions_storeId_operationCode_idx" ON "balance_transactions"("storeId", "operationCode");
CREATE INDEX "orders_storeId_idx" ON "orders"("storeId");
CREATE INDEX "orders_storeId_status_idx" ON "orders"("storeId", "status");
CREATE INDEX "order_items_orderId_idx" ON "order_items"("orderId");

-- Claves Foráneas Relacionales
ALTER TABLE "stores" ADD CONSTRAINT "stores_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "day_schedules" ADD CONSTRAINT "day_schedules_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "time_ranges" ADD CONSTRAINT "time_ranges_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "day_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "categories" ADD CONSTRAINT "categories_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "products" ADD CONSTRAINT "products_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "products" ADD CONSTRAINT "products_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_variant_options" ADD CONSTRAINT "product_variant_options_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_fields" ADD CONSTRAINT "order_fields_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "store_payment_methods" ADD CONSTRAINT "store_payment_methods_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "balance_transactions" ADD CONSTRAINT "balance_transactions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
