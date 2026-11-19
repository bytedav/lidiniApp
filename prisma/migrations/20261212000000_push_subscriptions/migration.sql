-- Migración: Suscripciones Web Push y configuración VAPID para alertas de pedidos en tiempo real
-- Reversible mediante rollback.sql en esta misma carpeta.

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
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
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "push_subscriptions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "push_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES public.users("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "push_subscriptions_endpoint_key"
  ON public.push_subscriptions ("endpoint");

CREATE INDEX IF NOT EXISTS "push_subscriptions_storeId_isActive_idx"
  ON public.push_subscriptions ("storeId", "isActive");

CREATE INDEX IF NOT EXISTS "push_subscriptions_userId_idx"
  ON public.push_subscriptions ("userId");

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions_tenant_all" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_tenant_all"
  ON public.push_subscriptions
  FOR ALL
  TO authenticated
  USING (public.owns_store("storeId"::text) OR "userId" = auth.uid()::text OR public.is_admin())
  WITH CHECK (public.owns_store("storeId"::text) OR "userId" = auth.uid()::text OR public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.push_vapid_configs (
  "id" TEXT NOT NULL DEFAULT 'default',
  "publicKey" TEXT NOT NULL,
  "privateKey" TEXT NOT NULL,
  "subject" TEXT NOT NULL DEFAULT 'mailto:soporte@lidini.com',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "push_vapid_configs_pkey" PRIMARY KEY ("id")
);

ALTER TABLE public.push_vapid_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_vapid_configs_admin_only" ON public.push_vapid_configs;
CREATE POLICY "push_vapid_configs_admin_only"
  ON public.push_vapid_configs
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_vapid_configs TO service_role;
