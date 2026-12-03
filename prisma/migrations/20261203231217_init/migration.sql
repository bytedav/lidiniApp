-- CreateEnum
CREATE TYPE "Role" AS ENUM ('user', 'admin', 'superadmin');

-- CreateEnum
CREATE TYPE "StoreSuspensionReason" AS ENUM ('owner_pause', 'admin_suspension', 'admin_deleted');

-- CreateEnum
CREATE TYPE "NewsBadge" AS ENUM ('NUEVO', 'MEJORA', 'ACTUALIZACION', 'AVISO', 'IMPORTANTE', 'MANTENIMIENTO', 'PROMO');

-- CreateEnum
CREATE TYPE "AdminAuditAction" AS ENUM ('AGREGAR_SALDO', 'AGREGAR_SALDO_MANUAL', 'AJUSTAR_SALDO', 'EDITAR_PLAN', 'MODIFICAR_SUSCRIPCION', 'DESACTIVAR_EMPRESA', 'ACTIVAR_EMPRESA', 'ELIMINAR_EMPRESA', 'EDITAR_NOTAS_EMPRESA', 'CREAR_NOVEDAD', 'PUBLICAR_NOVEDAD', 'EDITAR_NOVEDAD', 'ELIMINAR_NOVEDAD', 'APROBAR_RECARGA', 'RECHAZAR_RECARGA', 'GESTIONAR_RUBRO', 'EDITAR_CONFIG_SAAS', 'GESTIONAR_ROL_ADMIN', 'GESTIONAR_MIEMBRO_TIENDA');

-- CreateEnum
CREATE TYPE "AdminAuditTargetEntity" AS ENUM ('Store', 'Plan', 'News', 'User', 'BalanceTransaction', 'Subscription', 'BusinessCategory', 'SaasSetting');

-- CreateEnum
CREATE TYPE "DayOfWeek" AS ENUM ('Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado', 'Domingo');

-- CreateEnum
CREATE TYPE "DayScheduleMode" AS ENUM ('con_horarios', 'abierto_24h', 'cerrado');

-- CreateEnum
CREATE TYPE "GroupingMode" AS ENUM ('fluida', 'colapsada');

-- CreateEnum
CREATE TYPE "LayoutBlock" AS ENUM ('vertical', 'horizontal');

-- CreateEnum
CREATE TYPE "VariantSelectionType" AS ENUM ('una', 'ilimitadas', 'definir');

-- CreateEnum
CREATE TYPE "BalanceTransactionType" AS ENUM ('recarga_yape', 'recarga_transferencia', 'pago_plan', 'recarga_manual_admin', 'ajuste_admin');

-- CreateEnum
CREATE TYPE "BalanceTransactionStatus" AS ENUM ('completado', 'pendiente_verificacion', 'rechazado');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('Pendiente', 'Confirmado', 'Cobrado', 'Enviado', 'Entregado', 'Cancelado', 'Rechazado', 'Historico');

-- CreateEnum
CREATE TYPE "OrderWorkflowStage" AS ENUM ('en_validacion', 'en_preparacion', 'listo_para_envio', 'enviado', 'entregado', 'finalizado', 'rechazado', 'cancelado');

-- CreateEnum
CREATE TYPE "OrderPaymentCondition" AS ENUM ('pendiente', 'parcial', 'completo', 'por_validar', 'contra_entrega');

-- CreateEnum
CREATE TYPE "BillingCycle" AS ENUM ('mensual', 'trimestral', 'anual');

-- CreateEnum
CREATE TYPE "ContactOptInStatus" AS ENUM ('sin_confirmar', 'confirmado', 'de_baja');

-- CreateEnum
CREATE TYPE "ChatbotPlanStatus" AS ENUM ('inactive', 'trial', 'active', 'expired', 'pending_payment');

-- CreateEnum
CREATE TYPE "ChatbotConnectionStatus" AS ENUM ('disconnected', 'connecting', 'qr', 'connected');

-- CreateEnum
CREATE TYPE "ChatbotConversationMode" AS ENUM ('IA', 'PERSONAL');

-- CreateEnum
CREATE TYPE "ChatbotChannel" AS ENUM ('whatsapp');

-- CreateEnum
CREATE TYPE "ChatbotLeadTemperature" AS ENUM ('frio', 'tibio', 'caliente');

-- CreateEnum
CREATE TYPE "ChatbotPauseRuleKey" AS ENUM ('manual', 'handoff', 'sale', 'cell_reply', 'history');

-- CreateEnum
CREATE TYPE "ChatbotMessageSender" AS ENUM ('client', 'bot', 'store');

-- CreateEnum
CREATE TYPE "ChatbotDeliveryStatus" AS ENUM ('sent', 'delivered', 'read', 'failed');

-- CreateEnum
CREATE TYPE "ShippingDeliveryTemplate" AS ENUM ('motorizado', 'olva', 'shalom', 'recojo_tienda', 'personalizado');

-- CreateEnum
CREATE TYPE "ShippingCostMode" AS ENUM ('gratis', 'fijo', 'rango', 'transportista');

-- CreateEnum
CREATE TYPE "OnlinePaymentTiming" AS ENUM ('al_confirmar', 'antes_enviar', 'contraentrega');

-- CreateEnum
CREATE TYPE "MercadoPagoCredentialStatus" AS ENUM ('active', 'revoked', 'expired');

-- CreateEnum
CREATE TYPE "OnlinePaymentStatus" AS ENUM ('pending', 'approved', 'rejected', 'refunded', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "StoreApiKeyType" AS ENUM ('secret', 'publishable');

-- CreateEnum
CREATE TYPE "StoreDomainType" AS ENUM ('subdominio', 'personalizado');

-- CreateEnum
CREATE TYPE "StoreDomainStatus" AS ENUM ('pendiente', 'activo', 'error');

-- CreateEnum
CREATE TYPE "StoreDomainSslStatus" AS ENUM ('pendiente', 'validando', 'activo', 'error');

-- CreateEnum
CREATE TYPE "CustomerOtpChannel" AS ENUM ('whatsapp', 'email');

-- CreateEnum
CREATE TYPE "AccountRole" AS ENUM ('owner', 'staff', 'customer', 'super_admin');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "phoneCountryCode" TEXT NOT NULL DEFAULT '+51',
    "onboardingCompletedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "role" "Role" NOT NULL DEFAULT 'user',
    "accountRole" "AccountRole" NOT NULL DEFAULT 'owner',
    "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mfaSecretEncrypted" TEXT,
    "mfaVerifiedAt" TIMESTAMPTZ(6),
    "emailVerifiedAt" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stores" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "userId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT '',
    "whatsappNumber" TEXT NOT NULL DEFAULT '',
    "personalPhone" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'Perú',
    "email" TEXT NOT NULL DEFAULT '',
    "emailNormalized" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "highlightMessage" TEXT NOT NULL DEFAULT '',
    "keywords" TEXT NOT NULL DEFAULT '',
    "hasBusinessHours" BOOLEAN NOT NULL DEFAULT false,
    "businessHoursTimezone" TEXT NOT NULL DEFAULT 'America/Lima',
    "facebookPage" TEXT NOT NULL DEFAULT '',
    "instagramUser" TEXT NOT NULL DEFAULT '',
    "twitterUser" TEXT NOT NULL DEFAULT '',
    "tiktokUser" TEXT NOT NULL DEFAULT '',
    "primaryColor" TEXT NOT NULL DEFAULT '#1e5144',
    "isDarkMode" BOOLEAN NOT NULL DEFAULT false,
    "hideDecimals" BOOLEAN NOT NULL DEFAULT false,
    "groupingMode" "GroupingMode" NOT NULL DEFAULT 'fluida',
    "layoutBlock" "LayoutBlock" NOT NULL DEFAULT 'horizontal',
    "logoUrl" TEXT,
    "bannerUrl" TEXT,
    "mobileBannerUrl" TEXT,
    "balance" DECIMAL(10,2) NOT NULL DEFAULT 15.00,
    "minOrderGeneral" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "minOrderPickup" DECIMAL(10,2),
    "minOrderDelivery" DECIMAL(10,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isDisabled" BOOLEAN NOT NULL DEFAULT false,
    "isPersonalPhoneVerified" BOOLEAN NOT NULL DEFAULT false,
    "isWhatsappVerified" BOOLEAN NOT NULL DEFAULT false,
    "adminNotes" TEXT,
    "deletedAt" TIMESTAMP(3),
    "disabledReason" TEXT,
    "suspensionReason" "StoreSuspensionReason",
    "businessCategoryId" TEXT,
    "cajaAskName" BOOLEAN NOT NULL DEFAULT true,
    "cajaAskEmail" BOOLEAN NOT NULL DEFAULT false,
    "cajaAskNote" BOOLEAN NOT NULL DEFAULT false,
    "targetAudience" TEXT NOT NULL DEFAULT '',
    "websiteUrl" TEXT NOT NULL DEFAULT '',
    "lastPublishedAt" TIMESTAMPTZ(6),
    "currency" TEXT NOT NULL DEFAULT 'PEN',
    "showMiWebModule" BOOLEAN NOT NULL DEFAULT true,
    "moduleMayoristas" BOOLEAN NOT NULL DEFAULT false,
    "moduleAsesores" BOOLEAN NOT NULL DEFAULT false,
    "notifySoundEnabled" BOOLEAN NOT NULL DEFAULT true,
    "notifyEmailNewOrder" BOOLEAN NOT NULL DEFAULT true,
    "notifyEmailLowStock" BOOLEAN NOT NULL DEFAULT true,
    "notifyEmailDailySummary" BOOLEAN NOT NULL DEFAULT false,
    "notifyRecipientEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "metricsConfigJson" JSONB,
    "lastSeenNewsAt" TIMESTAMPTZ(6),
    "webBuilderDraft" JSONB,
    "webBuilderPublished" JSONB,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "billingCycle" "BillingCycle" NOT NULL DEFAULT 'trimestral',
    "planExpiryDate" TIMESTAMPTZ(6),
    "planIsActive" BOOLEAN NOT NULL DEFAULT true,
    "isCancelled" BOOLEAN NOT NULL DEFAULT false,
    "planConfigId" TEXT NOT NULL DEFAULT 'plan_gratuito',

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "day_schedules" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "day" "DayOfWeek" NOT NULL,
    "mode" "DayScheduleMode" NOT NULL DEFAULT 'abierto_24h',

    CONSTRAINT "day_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "time_ranges" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "scheduleId" TEXT NOT NULL,
    "open" TEXT NOT NULL,
    "close" TEXT NOT NULL,

    CONSTRAINT "time_ranges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "imageUrl" TEXT,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "storeId" TEXT NOT NULL,
    "categoryId" TEXT,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "description" TEXT,
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "productType" TEXT DEFAULT 'Disponible:',
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "hasStock" BOOLEAN NOT NULL DEFAULT true,
    "stockQuantity" INTEGER,
    "manageStock" BOOLEAN DEFAULT false,
    "previousPrice" DECIMAL(10,2),
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "badges" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "weight" TEXT,
    "depth" TEXT,
    "height" TEXT,
    "width" TEXT,
    "sku" TEXT,
    "barcode" TEXT,
    "wholesaleMinQuantity" INTEGER NOT NULL DEFAULT 1,
    "wholesaleMinMessage" TEXT,
    "wholesaleSumVariants" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_wholesale_tiers" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "productId" TEXT NOT NULL,
    "minQuantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(10,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_wholesale_tiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "productId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "selectionType" "VariantSelectionType" NOT NULL DEFAULT 'una',
    "minSelections" INTEGER,
    "maxSelections" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_variant_options" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "variantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "hasStock" BOOLEAN NOT NULL DEFAULT true,
    "stockQuantity" INTEGER,
    "manageStock" BOOLEAN NOT NULL DEFAULT false,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "sku" TEXT,
    "barcode" TEXT,
    "imageUrl" TEXT,

    CONSTRAINT "product_variant_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "balance_transactions" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "type" "BalanceTransactionType" NOT NULL,
    "title" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "bonusAmount" DECIMAL(10,2),
    "status" "BalanceTransactionStatus" NOT NULL DEFAULT 'pendiente_verificacion',
    "receiptUrl" TEXT,
    "receiptName" TEXT,
    "operationCode" TEXT,
    "planConfigId" TEXT,
    "approvedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "adminNotes" TEXT,
    "adminUserId" TEXT,

    CONSTRAINT "balance_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "orderNumber" TEXT,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PEN',
    "status" "OrderStatus" NOT NULL DEFAULT 'Pendiente',
    "workflowStage" "OrderWorkflowStage" NOT NULL DEFAULT 'en_validacion',
    "paymentCondition" "OrderPaymentCondition" NOT NULL DEFAULT 'pendiente',
    "pendingPaymentAmount" DECIMAL(10,2),
    "paidAmount" DECIMAL(10,2),
    "salesChannel" TEXT NOT NULL DEFAULT 'Página web',
    "orderOrigin" TEXT NOT NULL DEFAULT 'Catálogo web',
    "isTestOrder" BOOLEAN NOT NULL DEFAULT false,
    "customerId" TEXT,
    "customerName" TEXT,
    "customerPhone" TEXT,
    "customerEmail" TEXT,
    "customerDocType" TEXT,
    "customerDocNumber" TEXT,
    "paymentMethod" TEXT,
    "deliveryMethod" TEXT,
    "shippingCarrier" TEXT,
    "shippingCost" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "trackingCode" TEXT,
    "trackingStatus" TEXT,
    "trackingUrl" TEXT,
    "shippingAddress" TEXT,
    "shippingDistrict" TEXT,
    "shippingCity" TEXT,
    "shippingRegion" TEXT,
    "deliveryInstructions" TEXT,
    "billingType" TEXT,
    "billingCountry" TEXT DEFAULT 'Perú',
    "billingName" TEXT,
    "billingDocType" TEXT,
    "billingDocNumber" TEXT,
    "promotionId" TEXT,
    "promotionName" TEXT,
    "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "rejectionReason" TEXT,
    "rejectionComment" TEXT,
    "notes" TEXT,
    "additionalFieldValues" JSONB,
    "stockCommitted" BOOLEAN NOT NULL DEFAULT false,
    "chatbotConversationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_customers" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "customerAccountId" TEXT,
    "name" TEXT NOT NULL DEFAULT '',
    "phone" TEXT,
    "countryCode" TEXT NOT NULL DEFAULT '+51',
    "email" TEXT,
    "docType" TEXT,
    "docNumber" TEXT,
    "notes" TEXT,
    "channel" "ChatbotChannel" NOT NULL DEFAULT 'whatsapp',
    "country" TEXT,
    "language" TEXT,
    "optInStatus" "ContactOptInStatus" NOT NULL DEFAULT 'sin_confirmar',
    "optInSource" TEXT,
    "optInAt" TIMESTAMP(3),
    "lastActivityAt" TIMESTAMP(3),
    "repurchaseCycleDays" INTEGER,
    "nextRepurchaseAt" TIMESTAMP(3),
    "ordersCount" INTEGER NOT NULL DEFAULT 0,
    "totalSpent" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "lastOrderAt" TIMESTAMP(3),
    "memorySummary" TEXT,
    "memoryUpdatedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_customer_tags" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "customerId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_customer_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_customer_events" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_customer_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_custom_fields" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "fieldType" TEXT NOT NULL DEFAULT 'text',
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_custom_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_customer_field_values" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "customerId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "value" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_customer_field_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_segments" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "groupOperator" TEXT NOT NULL DEFAULT 'AND',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_segment_groups" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "segmentId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "logicOp" TEXT NOT NULL DEFAULT 'AND',

    CONSTRAINT "contact_segment_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_segment_conditions" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "groupId" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "value" TEXT NOT NULL DEFAULT '',
    "logicOp" TEXT NOT NULL DEFAULT 'AND',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "contact_segment_conditions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "orderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "productId" TEXT,
    "imageUrl" TEXT,
    "stockDeducted" INTEGER NOT NULL DEFAULT 0,
    "variantOptionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "optionStockDeducted" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_history" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "orderId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStage" TEXT,
    "toStage" TEXT,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "actor" TEXT NOT NULL DEFAULT 'Tienda',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_visits" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "sessionKey" TEXT,
    "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedbacks" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT,
    "userId" TEXT,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feedbacks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "news" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "badge" "NewsBadge" NOT NULL DEFAULT 'NUEVO',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authorId" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "targetAudience" TEXT NOT NULL DEFAULT 'todos',
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "storeId" TEXT,

    CONSTRAINT "news_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plans" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "planKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productLimit" INTEGER,
    "storeLimit" INTEGER,
    "customDomainLimit" INTEGER NOT NULL DEFAULT 0,
    "badgeBg" TEXT NOT NULL DEFAULT 'bg-[#86efac]',
    "badgeText" TEXT NOT NULL DEFAULT 'text-slate-800',
    "monthlyRatePEN" DECIMAL(10,2) NOT NULL,
    "trimestralTotalPricePEN" DECIMAL(10,2) NOT NULL,
    "trimestralOriginalPricePEN" DECIMAL(10,2) NOT NULL,
    "trimestralDiscountPercent" INTEGER NOT NULL DEFAULT 0,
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

-- CreateTable
CREATE TABLE "business_categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saas_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "welcomeBonusPEN" DECIMAL(10,2) NOT NULL DEFAULT 15.00,
    "yapeHolderName" TEXT NOT NULL DEFAULT 'Lidini Pagos S.A.C.',
    "yapePhone" TEXT NOT NULL DEFAULT '+51 987 654 321',
    "yapeEnabled" BOOLEAN NOT NULL DEFAULT true,
    "bankName" TEXT NOT NULL DEFAULT 'BCP',
    "bankAccountTitle" TEXT NOT NULL DEFAULT 'Lidini Soles Oficial (BCP)',
    "bankAccountNumber" TEXT NOT NULL DEFAULT '193-94827102-0-44',
    "bankCci" TEXT NOT NULL DEFAULT '0021930094827102044',
    "bankCurrencyLabel" TEXT NOT NULL DEFAULT 'Soles',
    "transferEnabled" BOOLEAN NOT NULL DEFAULT true,
    "rechargeTiers" JSONB NOT NULL DEFAULT '[{"amount":20,"bonus":0,"label":"Básico","isPopular":false},{"amount":50,"bonus":3,"label":"Popular","isPopular":true},{"amount":100,"bonus":10,"label":"Mejor Bono (+10%)","isPopular":false}]',
    "customTier50Bonus" DECIMAL(10,2) NOT NULL DEFAULT 3.00,
    "customTier100Pct" DECIMAL(5,2) NOT NULL DEFAULT 10.00,
    "supportWhatsapp" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saas_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "adminUserId" TEXT,
    "action" "AdminAuditAction" NOT NULL,
    "targetEntity" "AdminAuditTargetEntity" NOT NULL,
    "targetId" TEXT,
    "targetName" TEXT,
    "details" JSONB,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chatbot_configs" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "sellerActive" BOOLEAN NOT NULL DEFAULT true,
    "trialUsed" BOOLEAN NOT NULL DEFAULT false,
    "trialStartedAt" TIMESTAMP(3),
    "serviceExpiresAt" TIMESTAMP(3),
    "planStatus" "ChatbotPlanStatus" NOT NULL DEFAULT 'inactive',
    "evolutionInstanceName" TEXT,
    "connectionStatus" "ChatbotConnectionStatus" NOT NULL DEFAULT 'disconnected',
    "hasConnectedBefore" BOOLEAN NOT NULL DEFAULT false,
    "connectedPhone" TEXT,
    "lastQrCode" TEXT,
    "lastQrAt" TIMESTAMP(3),
    "lastHealthCheckAt" TIMESTAMP(3),
    "disconnectNotifiedAt" TIMESTAMP(3),
    "excludedPhones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chatbot_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chatbot_channel_configs" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "channel" "ChatbotChannel" NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chatbot_channel_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chatbot_pause_rules" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "ruleKey" "ChatbotPauseRuleKey" NOT NULL,
    "whenOccurs" TEXT NOT NULL DEFAULT 'El vendedor se pausa',
    "resumeMode" TEXT NOT NULL DEFAULT 'Después de 15 minutos',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chatbot_pause_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chatbot_tags" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#164e43',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chatbot_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chatbot_conversation_tags" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "conversationId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chatbot_conversation_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chatbot_conversations" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "channel" "ChatbotChannel" NOT NULL DEFAULT 'whatsapp',
    "customerPhone" TEXT NOT NULL,
    "realPhone" TEXT,
    "customerName" TEXT,
    "mode" "ChatbotConversationMode" NOT NULL DEFAULT 'IA',
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "leadTemperature" "ChatbotLeadTemperature",
    "autoResumeAt" TIMESTAMP(3),
    "isSale" BOOLEAN NOT NULL DEFAULT false,
    "pauseReason" "ChatbotPauseRuleKey",
    "unsubscribed" BOOLEAN NOT NULL DEFAULT false,
    "contactEmail" TEXT,
    "contactCountry" TEXT,
    "contactLanguage" TEXT,
    "contactPermission" BOOLEAN NOT NULL DEFAULT true,
    "customerId" TEXT,
    "cartData" JSONB NOT NULL DEFAULT '{"items":[],"checkout":{},"step":"menu"}',
    "cartUpdatedAt" TIMESTAMP(3),
    "rateLimitWindowStart" TIMESTAMP(3),
    "rateLimitCount" INTEGER NOT NULL DEFAULT 0,
    "rateLimitBlockedUntil" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastMessagePreview" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chatbot_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'descuento',
    "discountMode" TEXT DEFAULT 'porcentaje',
    "discountValue" DECIMAL(10,2) DEFAULT 0,
    "minPurchase" DECIMAL(10,2),
    "maxDiscountCap" DECIMAL(10,2),
    "buyQuantity" INTEGER,
    "payQuantity" INTEGER,
    "giftDescription" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'todo_catalogo',
    "tagFilterMode" TEXT NOT NULL DEFAULT 'todos',
    "firstPurchaseOnly" BOOLEAN NOT NULL DEFAULT false,
    "code" TEXT,
    "startDate" DATE,
    "endDate" DATE,
    "maxTotalUses" INTEGER,
    "maxUsesPerCustomer" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotion_products" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "promotionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "isExcluded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotion_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotion_categories" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "promotionId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotion_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotion_history" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "actorLabel" TEXT NOT NULL DEFAULT 'Tú · desde el panel',
    "targetPromotionId" TEXT NOT NULL,
    "previousPromotion" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotion_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chatbot_messages" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "conversationId" TEXT NOT NULL,
    "sender" "ChatbotMessageSender" NOT NULL,
    "text" TEXT NOT NULL,
    "mediaUrl" TEXT,
    "mediaType" TEXT,
    "mediaMimeType" TEXT,
    "mediaFileName" TEXT,
    "externalMessageId" TEXT,
    "deliveryStatus" "ChatbotDeliveryStatus" NOT NULL DEFAULT 'sent',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chatbot_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipping_zones" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "regions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipping_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipping_delivery_types" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "zoneId" TEXT NOT NULL,
    "template" "ShippingDeliveryTemplate" NOT NULL DEFAULT 'motorizado',
    "customName" TEXT,
    "isReady" BOOLEAN NOT NULL DEFAULT false,
    "costMode" "ShippingCostMode" NOT NULL DEFAULT 'fijo',
    "fixedCost" TEXT,
    "minCost" TEXT,
    "maxCost" TEXT,
    "freeShippingFrom" TEXT,
    "carrierReference" TEXT,
    "deliveryDaysMode" TEXT NOT NULL DEFAULT 'Todos los días',
    "otherSchedulesNote" TEXT,
    "pickupPointName" TEXT,
    "pickupAddress" TEXT,
    "pickupMapsUrl" TEXT,
    "pickupReadyValue" TEXT,
    "pickupReadyUnit" TEXT,
    "pickupCutoffTime" TEXT,
    "pickupPromiseText" TEXT,
    "pickupPromiseAuto" BOOLEAN,
    "paymentAhead" BOOLEAN NOT NULL DEFAULT false,
    "paymentOnDelivery" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialPayments" BOOLEAN NOT NULL DEFAULT false,
    "partialPaymentUnit" TEXT NOT NULL DEFAULT '%',
    "partialPaymentMin" TEXT,
    "requiredFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "customGuideField" TEXT,
    "additionalRules" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipping_delivery_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipping_schedule_promises" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "deliveryTypeId" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "promise" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "shipping_schedule_promises_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipping_pickup_day_schedules" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "deliveryTypeId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "shipping_pickup_day_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipping_pickup_time_slots" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "pickupDayId" TEXT NOT NULL,
    "open" TEXT NOT NULL,
    "close" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "shipping_pickup_time_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_payment_configs" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "onlinePaymentEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mercadoPagoConnected" BOOLEAN NOT NULL DEFAULT false,
    "mercadoPagoAccountLabel" TEXT NOT NULL DEFAULT '',
    "mercadoPagoConnectedAt" TIMESTAMPTZ(6),
    "paymentTiming" "OnlinePaymentTiming" NOT NULL DEFAULT 'al_confirmar',
    "qrAttachmentEnabled" BOOLEAN NOT NULL DEFAULT false,
    "qrImages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notifyNewReceipts" BOOLEAN NOT NULL DEFAULT false,
    "notifyBuyerRejection" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_payment_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_manual_payment_methods" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "paymentConfigId" TEXT,
    "name" TEXT NOT NULL,
    "instructions" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT 'Otro',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "qrAttachmentEnabled" BOOLEAN NOT NULL DEFAULT false,
    "qrImages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_manual_payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_mercadopago_credentials" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "mpUserId" TEXT NOT NULL,
    "mpPublicKey" TEXT,
    "siteId" TEXT NOT NULL DEFAULT 'MPE',
    "accountEmail" TEXT,
    "accountLabel" TEXT NOT NULL DEFAULT '',
    "scope" TEXT,
    "tokenType" TEXT,
    "accessTokenEnc" TEXT NOT NULL,
    "refreshTokenEnc" TEXT,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ(6),
    "lastRefreshedAt" TIMESTAMPTZ(6),
    "status" "MercadoPagoCredentialStatus" NOT NULL DEFAULT 'active',
    "lastError" TEXT,
    "connectedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_mercadopago_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mercadopago_oauth_states" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "stateHash" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "initiatedByUserId" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "returnOrigin" TEXT,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "usedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mercadopago_oauth_states_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_online_payments" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'mercadopago',
    "mpOrderId" TEXT,
    "checkoutUrl" TEXT,
    "providerPaymentId" TEXT,
    "status" "OnlinePaymentStatus" NOT NULL DEFAULT 'pending',
    "amount" DECIMAL(10,2) NOT NULL,
    "feeAmount" DECIMAL(10,2),
    "statusDetail" TEXT,
    "idempotencyKey" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "paidAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_online_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chatbot_agent_configs" (
    "storeId" TEXT NOT NULL,
    "draftJson" JSONB NOT NULL DEFAULT '{}',
    "publishedJson" JSONB,
    "canvasMode" TEXT NOT NULL DEFAULT 'flujo',
    "copilotAutoApply" BOOLEAN NOT NULL DEFAULT false,
    "copilotAutoApplyExpiresAt" TIMESTAMPTZ(6),
    "textRulesOverride" TEXT,
    "publishedAt" TIMESTAMPTZ(6),
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chatbot_agent_configs_pkey" PRIMARY KEY ("storeId")
);

-- CreateTable
CREATE TABLE "chatbot_agent_config_versions" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "snapshotJson" JSONB NOT NULL,
    "changeSummary" TEXT,
    "actorLabel" TEXT NOT NULL DEFAULT 'Tienda',
    "publishedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chatbot_agent_config_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_price_history" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantOptionId" TEXT,
    "oldPrice" DECIMAL(10,2) NOT NULL,
    "newPrice" DECIMAL(10,2) NOT NULL,
    "actorType" TEXT NOT NULL DEFAULT 'panel',
    "actorLabel" TEXT NOT NULL DEFAULT 'Tienda',
    "reason" TEXT,
    "batchId" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_price_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantOptionId" TEXT,
    "orderId" TEXT,
    "delta" INTEGER NOT NULL,
    "previousQty" INTEGER,
    "newQty" INTEGER,
    "movementType" TEXT NOT NULL,
    "actorType" TEXT NOT NULL DEFAULT 'panel',
    "actorLabel" TEXT NOT NULL DEFAULT 'Tienda',
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_action_logs" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "userId" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'administracion',
    "channel" TEXT NOT NULL DEFAULT 'panel',
    "conversationId" TEXT,
    "toolName" TEXT NOT NULL,
    "argsJson" JSONB NOT NULL DEFAULT '{}',
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "summary" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'executed',
    "reversible" BOOLEAN NOT NULL DEFAULT false,
    "revertedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_action_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "userId" TEXT,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "expirationTime" BIGINT,
    "userAgent" TEXT,
    "deviceLabel" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSuccessAt" TIMESTAMPTZ(6),
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_vapid_configs" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "publicKey" TEXT NOT NULL,
    "privateKey" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT 'mailto:soporte@lidini.com',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_vapid_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_members" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "userId" TEXT,
    "grantedByUserId" TEXT,
    "name" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL DEFAULT 'Usuario',
    "status" TEXT NOT NULL DEFAULT 'active',
    "isOwner" BOOLEAN NOT NULL DEFAULT false,
    "invitedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_maya_numbers" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL,
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_maya_numbers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_billing_cards" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "brand" TEXT NOT NULL DEFAULT 'Visa',
    "last4" TEXT NOT NULL,
    "expiry" TEXT NOT NULL,
    "holderName" TEXT NOT NULL DEFAULT '',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_billing_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_api_keys" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "keyType" "StoreApiKeyType" NOT NULL DEFAULT 'secret',
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT 'sk_live_',
    "secretPreview" TEXT NOT NULL,
    "publicKey" TEXT,
    "keyHash" TEXT NOT NULL DEFAULT '',
    "allowedOrigins" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scope" TEXT NOT NULL DEFAULT 'Lectura y escritura',
    "lastUsedAt" TIMESTAMPTZ(6),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_integrations" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "providerKey" TEXT NOT NULL,
    "isConnected" BOOLEAN NOT NULL DEFAULT false,
    "externalLabel" TEXT,
    "configJson" JSONB,
    "connectedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_flow_nodes" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "nodeKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'flow',
    "presetKey" TEXT,
    "title" TEXT NOT NULL,
    "subtitle" TEXT NOT NULL DEFAULT '',
    "categoryBadge" TEXT NOT NULL DEFAULT 'Flujo',
    "iconKind" TEXT NOT NULL DEFAULT 'sparkle',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "accessibleFromAnywhere" BOOLEAN NOT NULL DEFAULT false,
    "accessibleCondition" TEXT,
    "prompt" TEXT NOT NULL DEFAULT '',
    "stepsInstructions" TEXT NOT NULL DEFAULT '',
    "additionalInstructions" TEXT NOT NULL DEFAULT '',
    "sendMode" TEXT NOT NULL DEFAULT 'texto',
    "greetingSendMode" TEXT NOT NULL DEFAULT 'adapted',
    "greetingFallbackMessage" TEXT,
    "askSlotsMode" TEXT NOT NULL DEFAULT 'uno_por_uno',
    "presentationMode" TEXT NOT NULL DEFAULT 'detalle',
    "photoCaptionMode" TEXT NOT NULL DEFAULT 'nombre_precio',
    "minPhotos" INTEGER NOT NULL DEFAULT 1,
    "maxPhotos" INTEGER NOT NULL DEFAULT 5,
    "activeCheckoutVariationId" TEXT,
    "posX" INTEGER NOT NULL DEFAULT 250,
    "posY" INTEGER NOT NULL DEFAULT 112,
    "orderCreationPosX" INTEGER,
    "orderCreationPosY" INTEGER,
    "messages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_flow_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_flow_edges" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "edgeKey" TEXT NOT NULL,
    "fromNodeKey" TEXT NOT NULL,
    "toNodeKey" TEXT NOT NULL,
    "fromNodeId" TEXT,
    "toNodeId" TEXT,
    "condition" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "conditionType" TEXT NOT NULL DEFAULT 'ai_conversation',
    "autoSkipMatch" TEXT NOT NULL DEFAULT 'all',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "structuredRulesJson" JSONB,
    "autoSkipRulesJson" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_flow_edges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_flow_data_slots" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "nodeId" TEXT NOT NULL,
    "slotKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slotType" TEXT NOT NULL DEFAULT 'Texto',
    "required" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL DEFAULT '',
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "agent_flow_data_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_flow_auto_rules" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "nodeId" TEXT NOT NULL,
    "ruleKey" TEXT NOT NULL,
    "whenCondition" TEXT NOT NULL DEFAULT '',
    "actionType" TEXT NOT NULL DEFAULT 'send_product',
    "productId" TEXT,
    "categoryId" TEXT,
    "categoryName" TEXT,
    "customInstruction" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "agent_flow_auto_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_flow_media_items" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "nodeId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'attachment',
    "itemKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'text',
    "text" TEXT,
    "url" TEXT,
    "name" TEXT,
    "mimeType" TEXT,
    "sizeLabel" TEXT,
    "durationSec" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "agent_flow_media_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_checkout_variations" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "nodeId" TEXT NOT NULL,
    "variationKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "onlinePaymentEnabled" BOOLEAN NOT NULL DEFAULT false,
    "paymentTimeoutValue" INTEGER NOT NULL DEFAULT 1,
    "paymentTimeoutUnit" TEXT NOT NULL DEFAULT 'Días',
    "orderSummaryTemplate" TEXT,
    "responseExample" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "agent_checkout_variations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_checkout_variation_deliveries" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "variationId" TEXT NOT NULL,
    "deliveryTypeId" TEXT NOT NULL,

    CONSTRAINT "agent_checkout_variation_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_copilot_sessions" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Conversación actual',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_copilot_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_copilot_messages" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "sessionId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'user',
    "text" TEXT NOT NULL,
    "timeLabel" TEXT NOT NULL DEFAULT '',
    "isError" BOOLEAN NOT NULL DEFAULT false,
    "appliedSummary" TEXT,
    "pendingOperationsJson" JSONB,
    "suggestedProductIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_copilot_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_onboarding_profiles" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "userId" TEXT NOT NULL,
    "storeId" TEXT,
    "salesChannels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dailyOrdersRange" TEXT NOT NULL DEFAULT '',
    "businessModel" TEXT NOT NULL DEFAULT '',
    "catalogSizeRange" TEXT NOT NULL DEFAULT '',
    "monthlyAdSpendRange" TEXT NOT NULL DEFAULT '',
    "acquisitionSource" TEXT NOT NULL DEFAULT '',
    "acquisitionOtherDetail" TEXT,
    "whatsappOnboardingOptIn" BOOLEAN NOT NULL DEFAULT true,
    "completedSteps" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_onboarding_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_domains" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "tipo" "StoreDomainType" NOT NULL,
    "hostname" TEXT NOT NULL,
    "cfCustomHostnameId" TEXT,
    "estado" "StoreDomainStatus" NOT NULL DEFAULT 'pendiente',
    "sslEstado" "StoreDomainSslStatus" NOT NULL DEFAULT 'pendiente',
    "verificacionDetalle" JSONB,
    "errorMensaje" TEXT,
    "canonicalRedirect" BOOLEAN NOT NULL DEFAULT false,
    "creadoEn" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verificadoEn" TIMESTAMPTZ(6),
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_domains_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_accounts" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "phone" TEXT,
    "phoneVerifiedAt" TIMESTAMPTZ(6),
    "emailNormalized" TEXT,
    "emailVerifiedAt" TIMESTAMPTZ(6),
    "googleSub" TEXT,
    "passwordHash" TEXT,
    "passwordUpdatedAt" TIMESTAMPTZ(6),
    "fullName" TEXT NOT NULL DEFAULT '',
    "avatarUrl" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_passkeys" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "customerAccountId" TEXT NOT NULL,
    "credentialId" TEXT NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "deviceType" TEXT NOT NULL DEFAULT 'singleDevice',
    "backedUp" BOOLEAN NOT NULL DEFAULT false,
    "transports" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rpId" TEXT NOT NULL,
    "friendlyName" TEXT NOT NULL DEFAULT '',
    "lastUsedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_passkeys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_addresses" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "customerAccountId" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Casa',
    "recipientName" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'Perú',
    "department" TEXT NOT NULL DEFAULT '',
    "province" TEXT NOT NULL DEFAULT '',
    "district" TEXT NOT NULL DEFAULT '',
    "addressLine" TEXT NOT NULL,
    "reference" TEXT NOT NULL DEFAULT '',
    "postalCode" TEXT NOT NULL DEFAULT '',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_otp_challenges" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "storeId" TEXT NOT NULL,
    "channel" "CustomerOtpChannel" NOT NULL,
    "destination" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "consumedAt" TIMESTAMPTZ(6),
    "ipHash" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_sessions" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "tokenHash" TEXT NOT NULL,
    "customerAccountId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "userAgent" TEXT,
    "ipHash" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_oauth_codes" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "codeHash" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "customerAccountId" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "codeChallengeMethod" TEXT NOT NULL DEFAULT 'S256',
    "scope" TEXT NOT NULL DEFAULT 'profile addresses orders',
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "usedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_oauth_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_clients" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "clientId" TEXT NOT NULL,
    "clientSecretHash" TEXT,
    "name" TEXT NOT NULL,
    "logoUrl" TEXT,
    "redirectUris" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "postLogoutRedirectUris" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "allowedScopes" TEXT[] DEFAULT ARRAY['openid', 'profile', 'email']::TEXT[],
    "firstParty" BOOLEAN NOT NULL DEFAULT false,
    "isDynamic" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idp_sessions" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "authTime" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mfaVerifiedAt" TIMESTAMPTZ(6),
    "amr" TEXT[] DEFAULT ARRAY['pwd']::TEXT[],
    "userAgent" TEXT,
    "ipHash" TEXT,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idp_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "authorization_codes" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "codeHash" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storeId" TEXT,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "codeChallengeMethod" TEXT NOT NULL DEFAULT 'S256',
    "state" TEXT,
    "nonce" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'openid profile email',
    "resource" TEXT,
    "acr" TEXT,
    "amr" TEXT[] DEFAULT ARRAY['pwd']::TEXT[],
    "authTime" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "usedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "authorization_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_tokens" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "tokenHash" TEXT NOT NULL,
    "tokenType" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storeId" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'openid profile email',
    "resource" TEXT,
    "rotatedFromId" TEXT,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_consents" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "storeId" TEXT,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "grantedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(6),

    CONSTRAINT "oauth_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oidc_signing_keys" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "kid" TEXT NOT NULL,
    "algorithm" TEXT NOT NULL DEFAULT 'RS256',
    "publicJwk" JSONB NOT NULL,
    "privatePemEncrypted" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oidc_signing_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_audit_logs" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "actorUserId" TEXT,
    "clientId" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "emitterModule" TEXT NOT NULL DEFAULT 'platform',
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "publishedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processed_events" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "eventId" TEXT NOT NULL,
    "consumerGroup" TEXT NOT NULL,
    "processedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "stores_username_key" ON "stores"("username");

-- CreateIndex
CREATE INDEX "stores_userId_idx" ON "stores"("userId");

-- CreateIndex
CREATE INDEX "stores_emailNormalized_idx" ON "stores"("emailNormalized");

-- CreateIndex
CREATE INDEX "stores_deletedAt_idx" ON "stores"("deletedAt");

-- CreateIndex
CREATE INDEX "stores_businessCategoryId_idx" ON "stores"("businessCategoryId");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_storeId_key" ON "subscriptions"("storeId");

-- CreateIndex
CREATE INDEX "subscriptions_planExpiryDate_idx" ON "subscriptions"("planExpiryDate");

-- CreateIndex
CREATE INDEX "subscriptions_planIsActive_idx" ON "subscriptions"("planIsActive");

-- CreateIndex
CREATE UNIQUE INDEX "day_schedules_storeId_day_key" ON "day_schedules"("storeId", "day");

-- CreateIndex
CREATE INDEX "time_ranges_scheduleId_idx" ON "time_ranges"("scheduleId");

-- CreateIndex
CREATE UNIQUE INDEX "categories_storeId_name_key" ON "categories"("storeId", "name");

-- CreateIndex
CREATE INDEX "products_storeId_name_idx" ON "products"("storeId", "name");

-- CreateIndex
CREATE INDEX "products_storeId_categoryId_idx" ON "products"("storeId", "categoryId");

-- CreateIndex
CREATE INDEX "products_storeId_isArchived_idx" ON "products"("storeId", "isArchived");

-- CreateIndex
CREATE INDEX "products_storeId_isAvailable_isArchived_idx" ON "products"("storeId", "isAvailable", "isArchived");

-- CreateIndex
CREATE INDEX "products_storeId_sortOrder_idx" ON "products"("storeId", "sortOrder");

-- CreateIndex
CREATE INDEX "products_storeId_barcode_idx" ON "products"("storeId", "barcode");

-- CreateIndex
CREATE INDEX "products_storeId_sku_idx" ON "products"("storeId", "sku");

-- CreateIndex
CREATE INDEX "product_wholesale_tiers_productId_sortOrder_idx" ON "product_wholesale_tiers"("productId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "product_wholesale_tiers_productId_minQuantity_key" ON "product_wholesale_tiers"("productId", "minQuantity");

-- CreateIndex
CREATE INDEX "product_variants_productId_sortOrder_idx" ON "product_variants"("productId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_productId_title_key" ON "product_variants"("productId", "title");

-- CreateIndex
CREATE INDEX "product_variant_options_variantId_idx" ON "product_variant_options"("variantId");

-- CreateIndex
CREATE INDEX "product_variant_options_variantId_sortOrder_idx" ON "product_variant_options"("variantId", "sortOrder");

-- CreateIndex
CREATE INDEX "product_variant_options_sku_idx" ON "product_variant_options"("sku");

-- CreateIndex
CREATE INDEX "product_variant_options_barcode_idx" ON "product_variant_options"("barcode");

-- CreateIndex
CREATE UNIQUE INDEX "product_variant_options_variantId_name_key" ON "product_variant_options"("variantId", "name");

-- CreateIndex
CREATE INDEX "balance_transactions_storeId_status_idx" ON "balance_transactions"("storeId", "status");

-- CreateIndex
CREATE INDEX "balance_transactions_storeId_createdAt_idx" ON "balance_transactions"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "balance_transactions_storeId_operationCode_idx" ON "balance_transactions"("storeId", "operationCode");

-- CreateIndex
CREATE INDEX "balance_transactions_planConfigId_idx" ON "balance_transactions"("planConfigId");

-- CreateIndex
CREATE INDEX "balance_transactions_adminUserId_idx" ON "balance_transactions"("adminUserId");

-- CreateIndex
CREATE INDEX "orders_storeId_status_idx" ON "orders"("storeId", "status");

-- CreateIndex
CREATE INDEX "orders_storeId_workflowStage_idx" ON "orders"("storeId", "workflowStage");

-- CreateIndex
CREATE INDEX "orders_storeId_createdAt_idx" ON "orders"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "orders_storeId_isTestOrder_createdAt_idx" ON "orders"("storeId", "isTestOrder", "createdAt");

-- CreateIndex
CREATE INDEX "orders_storeId_customerPhone_idx" ON "orders"("storeId", "customerPhone");

-- CreateIndex
CREATE INDEX "orders_storeId_trackingCode_idx" ON "orders"("storeId", "trackingCode");

-- CreateIndex
CREATE INDEX "orders_storeId_status_createdAt_idx" ON "orders"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "orders_customerId_idx" ON "orders"("customerId");

-- CreateIndex
CREATE INDEX "orders_promotionId_idx" ON "orders"("promotionId");

-- CreateIndex
CREATE INDEX "orders_chatbotConversationId_idx" ON "orders"("chatbotConversationId");

-- CreateIndex
CREATE UNIQUE INDEX "orders_storeId_orderNumber_key" ON "orders"("storeId", "orderNumber");

-- CreateIndex
CREATE INDEX "store_customers_customerAccountId_idx" ON "store_customers"("customerAccountId");

-- CreateIndex
CREATE INDEX "store_customers_storeId_name_idx" ON "store_customers"("storeId", "name");

-- CreateIndex
CREATE INDEX "store_customers_storeId_phone_idx" ON "store_customers"("storeId", "phone");

-- CreateIndex
CREATE INDEX "store_customers_storeId_optInStatus_idx" ON "store_customers"("storeId", "optInStatus");

-- CreateIndex
CREATE INDEX "store_customers_storeId_lastActivityAt_idx" ON "store_customers"("storeId", "lastActivityAt");

-- CreateIndex
CREATE UNIQUE INDEX "store_customers_storeId_customerAccountId_key" ON "store_customers"("storeId", "customerAccountId");

-- CreateIndex
CREATE INDEX "store_customer_tags_customerId_idx" ON "store_customer_tags"("customerId");

-- CreateIndex
CREATE INDEX "store_customer_tags_tagId_idx" ON "store_customer_tags"("tagId");

-- CreateIndex
CREATE UNIQUE INDEX "store_customer_tags_customerId_tagId_key" ON "store_customer_tags"("customerId", "tagId");

-- CreateIndex
CREATE INDEX "store_customer_events_customerId_occurredAt_idx" ON "store_customer_events"("customerId", "occurredAt");

-- CreateIndex
CREATE INDEX "store_customer_events_storeId_occurredAt_idx" ON "store_customer_events"("storeId", "occurredAt");

-- CreateIndex
CREATE INDEX "contact_custom_fields_storeId_sortOrder_idx" ON "contact_custom_fields"("storeId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "contact_custom_fields_storeId_key_key" ON "contact_custom_fields"("storeId", "key");

-- CreateIndex
CREATE INDEX "store_customer_field_values_customerId_idx" ON "store_customer_field_values"("customerId");

-- CreateIndex
CREATE INDEX "store_customer_field_values_fieldId_idx" ON "store_customer_field_values"("fieldId");

-- CreateIndex
CREATE UNIQUE INDEX "store_customer_field_values_customerId_fieldId_key" ON "store_customer_field_values"("customerId", "fieldId");

-- CreateIndex
CREATE INDEX "contact_segments_storeId_createdAt_idx" ON "contact_segments"("storeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "contact_segments_storeId_name_key" ON "contact_segments"("storeId", "name");

-- CreateIndex
CREATE INDEX "contact_segment_groups_segmentId_sortOrder_idx" ON "contact_segment_groups"("segmentId", "sortOrder");

-- CreateIndex
CREATE INDEX "contact_segment_conditions_groupId_sortOrder_idx" ON "contact_segment_conditions"("groupId", "sortOrder");

-- CreateIndex
CREATE INDEX "order_items_orderId_idx" ON "order_items"("orderId");

-- CreateIndex
CREATE INDEX "order_items_productId_idx" ON "order_items"("productId");

-- CreateIndex
CREATE INDEX "order_history_orderId_createdAt_idx" ON "order_history"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "store_visits_storeId_visitedAt_idx" ON "store_visits"("storeId", "visitedAt");

-- CreateIndex
CREATE INDEX "feedbacks_storeId_idx" ON "feedbacks"("storeId");

-- CreateIndex
CREATE INDEX "feedbacks_userId_idx" ON "feedbacks"("userId");

-- CreateIndex
CREATE INDEX "feedbacks_createdAt_idx" ON "feedbacks"("createdAt");

-- CreateIndex
CREATE INDEX "news_authorId_idx" ON "news"("authorId");

-- CreateIndex
CREATE INDEX "news_storeId_idx" ON "news"("storeId");

-- CreateIndex
CREATE INDEX "news_isPublished_createdAt_idx" ON "news"("isPublished", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "plans_planKey_key" ON "plans"("planKey");

-- CreateIndex
CREATE UNIQUE INDEX "business_categories_name_key" ON "business_categories"("name");

-- CreateIndex
CREATE INDEX "business_categories_isActive_sortOrder_idx" ON "business_categories"("isActive", "sortOrder");

-- CreateIndex
CREATE INDEX "admin_audit_logs_adminUserId_idx" ON "admin_audit_logs"("adminUserId");

-- CreateIndex
CREATE INDEX "admin_audit_logs_action_idx" ON "admin_audit_logs"("action");

-- CreateIndex
CREATE INDEX "admin_audit_logs_createdAt_idx" ON "admin_audit_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "chatbot_configs_storeId_key" ON "chatbot_configs"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "chatbot_configs_evolutionInstanceName_key" ON "chatbot_configs"("evolutionInstanceName");

-- CreateIndex
CREATE INDEX "chatbot_channel_configs_storeId_idx" ON "chatbot_channel_configs"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "chatbot_channel_configs_storeId_channel_key" ON "chatbot_channel_configs"("storeId", "channel");

-- CreateIndex
CREATE INDEX "chatbot_pause_rules_storeId_idx" ON "chatbot_pause_rules"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "chatbot_pause_rules_storeId_ruleKey_key" ON "chatbot_pause_rules"("storeId", "ruleKey");

-- CreateIndex
CREATE INDEX "chatbot_tags_storeId_idx" ON "chatbot_tags"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "chatbot_tags_storeId_name_key" ON "chatbot_tags"("storeId", "name");

-- CreateIndex
CREATE INDEX "chatbot_conversation_tags_conversationId_idx" ON "chatbot_conversation_tags"("conversationId");

-- CreateIndex
CREATE INDEX "chatbot_conversation_tags_tagId_idx" ON "chatbot_conversation_tags"("tagId");

-- CreateIndex
CREATE UNIQUE INDEX "chatbot_conversation_tags_conversationId_tagId_key" ON "chatbot_conversation_tags"("conversationId", "tagId");

-- CreateIndex
CREATE INDEX "chatbot_conversations_storeId_lastMessageAt_idx" ON "chatbot_conversations"("storeId", "lastMessageAt");

-- CreateIndex
CREATE INDEX "chatbot_conversations_storeId_realPhone_idx" ON "chatbot_conversations"("storeId", "realPhone");

-- CreateIndex
CREATE INDEX "chatbot_conversations_storeId_channel_idx" ON "chatbot_conversations"("storeId", "channel");

-- CreateIndex
CREATE INDEX "chatbot_conversations_storeId_leadTemperature_idx" ON "chatbot_conversations"("storeId", "leadTemperature");

-- CreateIndex
CREATE INDEX "chatbot_conversations_storeId_isSale_idx" ON "chatbot_conversations"("storeId", "isSale");

-- CreateIndex
CREATE INDEX "chatbot_conversations_customerId_idx" ON "chatbot_conversations"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "chatbot_conversations_storeId_customerPhone_key" ON "chatbot_conversations"("storeId", "customerPhone");

-- CreateIndex
CREATE INDEX "promotions_store_idx" ON "promotions"("storeId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "promotion_products_promotionId_isExcluded_idx" ON "promotion_products"("promotionId", "isExcluded");

-- CreateIndex
CREATE INDEX "promotion_products_productId_idx" ON "promotion_products"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_products_promotionId_productId_key" ON "promotion_products"("promotionId", "productId");

-- CreateIndex
CREATE INDEX "promotion_categories_promotionId_idx" ON "promotion_categories"("promotionId");

-- CreateIndex
CREATE INDEX "promotion_categories_categoryId_idx" ON "promotion_categories"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_categories_promotionId_categoryId_key" ON "promotion_categories"("promotionId", "categoryId");

-- CreateIndex
CREATE INDEX "promotion_history_store_idx" ON "promotion_history"("storeId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "promotion_history_storeId_targetPromotionId_idx" ON "promotion_history"("storeId", "targetPromotionId");

-- CreateIndex
CREATE INDEX "promotion_history_targetPromotionId_idx" ON "promotion_history"("targetPromotionId");

-- CreateIndex
CREATE INDEX "chatbot_messages_conversationId_createdAt_idx" ON "chatbot_messages"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "chatbot_messages_externalMessageId_idx" ON "chatbot_messages"("externalMessageId");

-- CreateIndex
CREATE INDEX "chatbot_messages_createdAt_idx" ON "chatbot_messages"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "chatbot_messages_conversationId_externalMessageId_key" ON "chatbot_messages"("conversationId", "externalMessageId");

-- CreateIndex
CREATE INDEX "shipping_zones_storeId_sortOrder_idx" ON "shipping_zones"("storeId", "sortOrder");

-- CreateIndex
CREATE INDEX "shipping_delivery_types_zoneId_sortOrder_idx" ON "shipping_delivery_types"("zoneId", "sortOrder");

-- CreateIndex
CREATE INDEX "shipping_schedule_promises_deliveryTypeId_sortOrder_idx" ON "shipping_schedule_promises"("deliveryTypeId", "sortOrder");

-- CreateIndex
CREATE INDEX "shipping_pickup_day_schedules_deliveryTypeId_sortOrder_idx" ON "shipping_pickup_day_schedules"("deliveryTypeId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "shipping_pickup_day_schedules_deliveryTypeId_day_key" ON "shipping_pickup_day_schedules"("deliveryTypeId", "day");

-- CreateIndex
CREATE INDEX "shipping_pickup_time_slots_pickupDayId_sortOrder_idx" ON "shipping_pickup_time_slots"("pickupDayId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "store_payment_configs_storeId_key" ON "store_payment_configs"("storeId");

-- CreateIndex
CREATE INDEX "store_manual_payment_methods_storeId_sortOrder_idx" ON "store_manual_payment_methods"("storeId", "sortOrder");

-- CreateIndex
CREATE INDEX "store_manual_payment_methods_paymentConfigId_sortOrder_idx" ON "store_manual_payment_methods"("paymentConfigId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "store_mercadopago_credentials_storeId_key" ON "store_mercadopago_credentials"("storeId");

-- CreateIndex
CREATE INDEX "store_mercadopago_credentials_status_expiresAt_idx" ON "store_mercadopago_credentials"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "store_mercadopago_credentials_mpUserId_idx" ON "store_mercadopago_credentials"("mpUserId");

-- CreateIndex
CREATE UNIQUE INDEX "mercadopago_oauth_states_stateHash_key" ON "mercadopago_oauth_states"("stateHash");

-- CreateIndex
CREATE INDEX "mercadopago_oauth_states_storeId_createdAt_idx" ON "mercadopago_oauth_states"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "mercadopago_oauth_states_expiresAt_idx" ON "mercadopago_oauth_states"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "order_online_payments_mpOrderId_key" ON "order_online_payments"("mpOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "order_online_payments_idempotencyKey_key" ON "order_online_payments"("idempotencyKey");

-- CreateIndex
CREATE INDEX "order_online_payments_storeId_orderId_idx" ON "order_online_payments"("storeId", "orderId");

-- CreateIndex
CREATE INDEX "order_online_payments_orderId_idx" ON "order_online_payments"("orderId");

-- CreateIndex
CREATE INDEX "order_online_payments_storeId_status_idx" ON "order_online_payments"("storeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "order_online_payments_provider_providerPaymentId_key" ON "order_online_payments"("provider", "providerPaymentId");

-- CreateIndex
CREATE INDEX "chatbot_agent_config_versions_storeId_publishedAt_idx" ON "chatbot_agent_config_versions"("storeId", "publishedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "chatbot_agent_config_versions_storeId_versionNumber_key" ON "chatbot_agent_config_versions"("storeId", "versionNumber");

-- CreateIndex
CREATE INDEX "product_price_history_storeId_createdAt_idx" ON "product_price_history"("storeId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "product_price_history_productId_createdAt_idx" ON "product_price_history"("productId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "product_price_history_batchId_idx" ON "product_price_history"("batchId");

-- CreateIndex
CREATE INDEX "stock_movements_storeId_createdAt_idx" ON "stock_movements"("storeId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "stock_movements_productId_createdAt_idx" ON "stock_movements"("productId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "stock_movements_orderId_idx" ON "stock_movements"("orderId");

-- CreateIndex
CREATE INDEX "ai_action_logs_storeId_createdAt_idx" ON "ai_action_logs"("storeId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ai_action_logs_storeId_toolName_idx" ON "ai_action_logs"("storeId", "toolName");

-- CreateIndex
CREATE INDEX "ai_action_logs_storeId_status_idx" ON "ai_action_logs"("storeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_storeId_isActive_idx" ON "push_subscriptions"("storeId", "isActive");

-- CreateIndex
CREATE INDEX "push_subscriptions_userId_idx" ON "push_subscriptions"("userId");

-- CreateIndex
CREATE INDEX "store_members_storeId_idx" ON "store_members"("storeId");

-- CreateIndex
CREATE INDEX "store_members_userId_idx" ON "store_members"("userId");

-- CreateIndex
CREATE INDEX "store_members_email_idx" ON "store_members"("email");

-- CreateIndex
CREATE UNIQUE INDEX "store_members_storeId_email_key" ON "store_members"("storeId", "email");

-- CreateIndex
CREATE INDEX "store_maya_numbers_storeId_idx" ON "store_maya_numbers"("storeId");

-- CreateIndex
CREATE INDEX "store_billing_cards_storeId_idx" ON "store_billing_cards"("storeId");

-- CreateIndex
CREATE INDEX "store_api_keys_storeId_idx" ON "store_api_keys"("storeId");

-- CreateIndex
CREATE INDEX "store_api_keys_keyType_active_idx" ON "store_api_keys"("keyType", "active");

-- CreateIndex
CREATE INDEX "store_api_keys_keyHash_idx" ON "store_api_keys"("keyHash");

-- CreateIndex
CREATE INDEX "store_integrations_storeId_idx" ON "store_integrations"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "store_integrations_storeId_providerKey_key" ON "store_integrations"("storeId", "providerKey");

-- CreateIndex
CREATE INDEX "agent_flow_nodes_storeId_isPublished_sortOrder_idx" ON "agent_flow_nodes"("storeId", "isPublished", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "agent_flow_nodes_storeId_isPublished_nodeKey_key" ON "agent_flow_nodes"("storeId", "isPublished", "nodeKey");

-- CreateIndex
CREATE INDEX "agent_flow_edges_storeId_isPublished_sortOrder_idx" ON "agent_flow_edges"("storeId", "isPublished", "sortOrder");

-- CreateIndex
CREATE INDEX "agent_flow_edges_fromNodeId_idx" ON "agent_flow_edges"("fromNodeId");

-- CreateIndex
CREATE INDEX "agent_flow_edges_toNodeId_idx" ON "agent_flow_edges"("toNodeId");

-- CreateIndex
CREATE UNIQUE INDEX "agent_flow_edges_storeId_isPublished_edgeKey_key" ON "agent_flow_edges"("storeId", "isPublished", "edgeKey");

-- CreateIndex
CREATE INDEX "agent_flow_data_slots_nodeId_sortOrder_idx" ON "agent_flow_data_slots"("nodeId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "agent_flow_data_slots_nodeId_slotKey_key" ON "agent_flow_data_slots"("nodeId", "slotKey");

-- CreateIndex
CREATE INDEX "agent_flow_auto_rules_nodeId_sortOrder_idx" ON "agent_flow_auto_rules"("nodeId", "sortOrder");

-- CreateIndex
CREATE INDEX "agent_flow_auto_rules_productId_idx" ON "agent_flow_auto_rules"("productId");

-- CreateIndex
CREATE INDEX "agent_flow_auto_rules_categoryId_idx" ON "agent_flow_auto_rules"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "agent_flow_auto_rules_nodeId_ruleKey_key" ON "agent_flow_auto_rules"("nodeId", "ruleKey");

-- CreateIndex
CREATE INDEX "agent_flow_media_items_nodeId_role_sortOrder_idx" ON "agent_flow_media_items"("nodeId", "role", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "agent_flow_media_items_nodeId_itemKey_key" ON "agent_flow_media_items"("nodeId", "itemKey");

-- CreateIndex
CREATE INDEX "agent_checkout_variations_nodeId_sortOrder_idx" ON "agent_checkout_variations"("nodeId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "agent_checkout_variations_nodeId_variationKey_key" ON "agent_checkout_variations"("nodeId", "variationKey");

-- CreateIndex
CREATE INDEX "agent_checkout_variation_deliveries_deliveryTypeId_idx" ON "agent_checkout_variation_deliveries"("deliveryTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "agent_checkout_variation_deliveries_variationId_deliveryTyp_key" ON "agent_checkout_variation_deliveries"("variationId", "deliveryTypeId");

-- CreateIndex
CREATE INDEX "agent_copilot_sessions_storeId_updatedAt_idx" ON "agent_copilot_sessions"("storeId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "agent_copilot_messages_sessionId_createdAt_idx" ON "agent_copilot_messages"("sessionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "user_onboarding_profiles_userId_key" ON "user_onboarding_profiles"("userId");

-- CreateIndex
CREATE INDEX "user_onboarding_profiles_storeId_idx" ON "user_onboarding_profiles"("storeId");

-- CreateIndex
CREATE INDEX "user_onboarding_profiles_acquisitionSource_idx" ON "user_onboarding_profiles"("acquisitionSource");

-- CreateIndex
CREATE INDEX "user_onboarding_profiles_completedAt_idx" ON "user_onboarding_profiles"("completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "store_domains_hostname_key" ON "store_domains"("hostname");

-- CreateIndex
CREATE INDEX "store_domains_storeId_idx" ON "store_domains"("storeId");

-- CreateIndex
CREATE INDEX "store_domains_storeId_tipo_idx" ON "store_domains"("storeId", "tipo");

-- CreateIndex
CREATE UNIQUE INDEX "customer_accounts_phone_key" ON "customer_accounts"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "customer_accounts_emailNormalized_key" ON "customer_accounts"("emailNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "customer_accounts_googleSub_key" ON "customer_accounts"("googleSub");

-- CreateIndex
CREATE UNIQUE INDEX "customer_passkeys_credentialId_key" ON "customer_passkeys"("credentialId");

-- CreateIndex
CREATE INDEX "customer_passkeys_customerAccountId_idx" ON "customer_passkeys"("customerAccountId");

-- CreateIndex
CREATE INDEX "customer_addresses_customerAccountId_isDefault_idx" ON "customer_addresses"("customerAccountId", "isDefault");

-- CreateIndex
CREATE INDEX "customer_otp_challenges_storeId_destination_createdAt_idx" ON "customer_otp_challenges"("storeId", "destination", "createdAt");

-- CreateIndex
CREATE INDEX "customer_otp_challenges_expiresAt_idx" ON "customer_otp_challenges"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "customer_sessions_tokenHash_key" ON "customer_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "customer_sessions_customerAccountId_storeId_idx" ON "customer_sessions"("customerAccountId", "storeId");

-- CreateIndex
CREATE INDEX "customer_sessions_storeId_expiresAt_idx" ON "customer_sessions"("storeId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "customer_oauth_codes_codeHash_key" ON "customer_oauth_codes"("codeHash");

-- CreateIndex
CREATE INDEX "customer_oauth_codes_storeId_createdAt_idx" ON "customer_oauth_codes"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "customer_oauth_codes_expiresAt_idx" ON "customer_oauth_codes"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_clients_clientId_key" ON "oauth_clients"("clientId");

-- CreateIndex
CREATE INDEX "oauth_clients_firstParty_isActive_idx" ON "oauth_clients"("firstParty", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "idp_sessions_tokenHash_key" ON "idp_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "idp_sessions_userId_expiresAt_idx" ON "idp_sessions"("userId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "authorization_codes_codeHash_key" ON "authorization_codes"("codeHash");

-- CreateIndex
CREATE INDEX "authorization_codes_clientId_userId_idx" ON "authorization_codes"("clientId", "userId");

-- CreateIndex
CREATE INDEX "authorization_codes_expiresAt_idx" ON "authorization_codes"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_tokens_tokenHash_key" ON "oauth_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "oauth_tokens_familyId_idx" ON "oauth_tokens"("familyId");

-- CreateIndex
CREATE INDEX "oauth_tokens_clientId_userId_idx" ON "oauth_tokens"("clientId", "userId");

-- CreateIndex
CREATE INDEX "oauth_tokens_expiresAt_idx" ON "oauth_tokens"("expiresAt");

-- CreateIndex
CREATE INDEX "oauth_consents_clientId_idx" ON "oauth_consents"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_consents_userId_clientId_key" ON "oauth_consents"("userId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "oidc_signing_keys_kid_key" ON "oidc_signing_keys"("kid");

-- CreateIndex
CREATE INDEX "oidc_signing_keys_isActive_createdAt_idx" ON "oidc_signing_keys"("isActive", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "oauth_audit_logs_actorUserId_createdAt_idx" ON "oauth_audit_logs"("actorUserId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "oauth_audit_logs_clientId_createdAt_idx" ON "oauth_audit_logs"("clientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "oauth_audit_logs_action_createdAt_idx" ON "oauth_audit_logs"("action", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "outbox_events_publishedAt_createdAt_idx" ON "outbox_events"("publishedAt", "createdAt");

-- CreateIndex
CREATE INDEX "outbox_events_aggregateType_aggregateId_idx" ON "outbox_events"("aggregateType", "aggregateId");

-- CreateIndex
CREATE INDEX "outbox_events_eventType_createdAt_idx" ON "outbox_events"("eventType", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "processed_events_processedAt_idx" ON "processed_events"("processedAt");

-- CreateIndex
CREATE UNIQUE INDEX "processed_events_eventId_consumerGroup_key" ON "processed_events"("eventId", "consumerGroup");

-- AddForeignKey
ALTER TABLE "stores" ADD CONSTRAINT "stores_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stores" ADD CONSTRAINT "stores_businessCategoryId_fkey" FOREIGN KEY ("businessCategoryId") REFERENCES "business_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_planConfigId_fkey" FOREIGN KEY ("planConfigId") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "day_schedules" ADD CONSTRAINT "day_schedules_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_ranges" ADD CONSTRAINT "time_ranges_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "day_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_wholesale_tiers" ADD CONSTRAINT "product_wholesale_tiers_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variant_options" ADD CONSTRAINT "product_variant_options_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balance_transactions" ADD CONSTRAINT "balance_transactions_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balance_transactions" ADD CONSTRAINT "balance_transactions_planConfigId_fkey" FOREIGN KEY ("planConfigId") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balance_transactions" ADD CONSTRAINT "balance_transactions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "store_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "promotions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_chatbotConversationId_fkey" FOREIGN KEY ("chatbotConversationId") REFERENCES "chatbot_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customers" ADD CONSTRAINT "store_customers_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customers" ADD CONSTRAINT "store_customers_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customer_tags" ADD CONSTRAINT "store_customer_tags_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "store_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customer_tags" ADD CONSTRAINT "store_customer_tags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "chatbot_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customer_events" ADD CONSTRAINT "store_customer_events_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customer_events" ADD CONSTRAINT "store_customer_events_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "store_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_custom_fields" ADD CONSTRAINT "contact_custom_fields_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customer_field_values" ADD CONSTRAINT "store_customer_field_values_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "store_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customer_field_values" ADD CONSTRAINT "store_customer_field_values_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "contact_custom_fields"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_segments" ADD CONSTRAINT "contact_segments_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_segment_groups" ADD CONSTRAINT "contact_segment_groups_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "contact_segments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_segment_conditions" ADD CONSTRAINT "contact_segment_conditions_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "contact_segment_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_history" ADD CONSTRAINT "order_history_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_visits" ADD CONSTRAINT "store_visits_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedbacks" ADD CONSTRAINT "feedbacks_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedbacks" ADD CONSTRAINT "feedbacks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "news" ADD CONSTRAINT "news_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "news" ADD CONSTRAINT "news_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_configs" ADD CONSTRAINT "chatbot_configs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_channel_configs" ADD CONSTRAINT "chatbot_channel_configs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_pause_rules" ADD CONSTRAINT "chatbot_pause_rules_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_tags" ADD CONSTRAINT "chatbot_tags_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_conversation_tags" ADD CONSTRAINT "chatbot_conversation_tags_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "chatbot_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_conversation_tags" ADD CONSTRAINT "chatbot_conversation_tags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "chatbot_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_conversations" ADD CONSTRAINT "chatbot_conversations_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_conversations" ADD CONSTRAINT "chatbot_conversations_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "store_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_categories" ADD CONSTRAINT "promotion_categories_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_categories" ADD CONSTRAINT "promotion_categories_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_history" ADD CONSTRAINT "promotion_history_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_messages" ADD CONSTRAINT "chatbot_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "chatbot_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipping_zones" ADD CONSTRAINT "shipping_zones_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipping_delivery_types" ADD CONSTRAINT "shipping_delivery_types_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "shipping_zones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipping_schedule_promises" ADD CONSTRAINT "shipping_schedule_promises_deliveryTypeId_fkey" FOREIGN KEY ("deliveryTypeId") REFERENCES "shipping_delivery_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipping_pickup_day_schedules" ADD CONSTRAINT "shipping_pickup_day_schedules_deliveryTypeId_fkey" FOREIGN KEY ("deliveryTypeId") REFERENCES "shipping_delivery_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipping_pickup_time_slots" ADD CONSTRAINT "shipping_pickup_time_slots_pickupDayId_fkey" FOREIGN KEY ("pickupDayId") REFERENCES "shipping_pickup_day_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_payment_configs" ADD CONSTRAINT "store_payment_configs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_manual_payment_methods" ADD CONSTRAINT "store_manual_payment_methods_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_manual_payment_methods" ADD CONSTRAINT "store_manual_payment_methods_paymentConfigId_fkey" FOREIGN KEY ("paymentConfigId") REFERENCES "store_payment_configs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_mercadopago_credentials" ADD CONSTRAINT "store_mercadopago_credentials_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mercadopago_oauth_states" ADD CONSTRAINT "mercadopago_oauth_states_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_online_payments" ADD CONSTRAINT "order_online_payments_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_online_payments" ADD CONSTRAINT "order_online_payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_agent_configs" ADD CONSTRAINT "chatbot_agent_configs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chatbot_agent_config_versions" ADD CONSTRAINT "chatbot_agent_config_versions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_price_history" ADD CONSTRAINT "product_price_history_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_price_history" ADD CONSTRAINT "product_price_history_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_action_logs" ADD CONSTRAINT "ai_action_logs_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_grantedByUserId_fkey" FOREIGN KEY ("grantedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_maya_numbers" ADD CONSTRAINT "store_maya_numbers_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_billing_cards" ADD CONSTRAINT "store_billing_cards_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_api_keys" ADD CONSTRAINT "store_api_keys_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_integrations" ADD CONSTRAINT "store_integrations_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_flow_nodes" ADD CONSTRAINT "agent_flow_nodes_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_flow_edges" ADD CONSTRAINT "agent_flow_edges_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_flow_edges" ADD CONSTRAINT "agent_flow_edges_fromNodeId_fkey" FOREIGN KEY ("fromNodeId") REFERENCES "agent_flow_nodes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_flow_edges" ADD CONSTRAINT "agent_flow_edges_toNodeId_fkey" FOREIGN KEY ("toNodeId") REFERENCES "agent_flow_nodes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_flow_data_slots" ADD CONSTRAINT "agent_flow_data_slots_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "agent_flow_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_flow_auto_rules" ADD CONSTRAINT "agent_flow_auto_rules_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "agent_flow_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_flow_auto_rules" ADD CONSTRAINT "agent_flow_auto_rules_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_flow_auto_rules" ADD CONSTRAINT "agent_flow_auto_rules_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_flow_media_items" ADD CONSTRAINT "agent_flow_media_items_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "agent_flow_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_checkout_variations" ADD CONSTRAINT "agent_checkout_variations_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "agent_flow_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_checkout_variation_deliveries" ADD CONSTRAINT "agent_checkout_variation_deliveries_variationId_fkey" FOREIGN KEY ("variationId") REFERENCES "agent_checkout_variations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_checkout_variation_deliveries" ADD CONSTRAINT "agent_checkout_variation_deliveries_deliveryTypeId_fkey" FOREIGN KEY ("deliveryTypeId") REFERENCES "shipping_delivery_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_copilot_sessions" ADD CONSTRAINT "agent_copilot_sessions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_copilot_messages" ADD CONSTRAINT "agent_copilot_messages_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "agent_copilot_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_onboarding_profiles" ADD CONSTRAINT "user_onboarding_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_onboarding_profiles" ADD CONSTRAINT "user_onboarding_profiles_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_domains" ADD CONSTRAINT "store_domains_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_passkeys" ADD CONSTRAINT "customer_passkeys_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_otp_challenges" ADD CONSTRAINT "customer_otp_challenges_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_oauth_codes" ADD CONSTRAINT "customer_oauth_codes_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_oauth_codes" ADD CONSTRAINT "customer_oauth_codes_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idp_sessions" ADD CONSTRAINT "idp_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "authorization_codes" ADD CONSTRAINT "authorization_codes_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("clientId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "authorization_codes" ADD CONSTRAINT "authorization_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("clientId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_consents" ADD CONSTRAINT "oauth_consents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_consents" ADD CONSTRAINT "oauth_consents_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("clientId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_audit_logs" ADD CONSTRAINT "oauth_audit_logs_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_audit_logs" ADD CONSTRAINT "oauth_audit_logs_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("clientId") ON DELETE SET NULL ON UPDATE CASCADE;
