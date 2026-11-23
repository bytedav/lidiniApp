-- Pagos en línea por pedido (Mercado Pago Orders): tabla order_online_payments, índices parciales y RLS estricto

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'OnlinePaymentStatus') THEN
    CREATE TYPE "OnlinePaymentStatus" AS ENUM ('pending', 'approved', 'rejected', 'refunded', 'cancelled', 'expired');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.order_online_payments (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "storeId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'mercadopago',
  "mpOrderId" TEXT,
  "checkoutUrl" TEXT,
  "providerPaymentId" TEXT,
  "status" "OnlinePaymentStatus" NOT NULL DEFAULT 'pending',
  "amount" DECIMAL(10, 2) NOT NULL,
  "feeAmount" DECIMAL(10, 2),
  "statusDetail" TEXT,
  "idempotencyKey" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "paidAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_online_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_online_payments_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "order_online_payments_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES public.orders("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "order_online_payments_mpOrderId_key"
  ON public.order_online_payments("mpOrderId")
  WHERE "mpOrderId" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "order_online_payments_provider_providerPaymentId_key"
  ON public.order_online_payments("provider", "providerPaymentId")
  WHERE "providerPaymentId" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "order_online_payments_idempotencyKey_key"
  ON public.order_online_payments("idempotencyKey");

CREATE INDEX IF NOT EXISTS "order_online_payments_storeId_orderId_idx"
  ON public.order_online_payments("storeId", "orderId");

CREATE INDEX IF NOT EXISTS "order_online_payments_orderId_idx"
  ON public.order_online_payments("orderId");

CREATE INDEX IF NOT EXISTS "order_online_payments_storeId_status_idx"
  ON public.order_online_payments("storeId", "status");

-- RLS estricto: ninguna llave anon/authenticated de Supabase puede leer o escribir esta tabla
ALTER TABLE public.order_online_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.order_online_payments FROM PUBLIC, anon, authenticated;
