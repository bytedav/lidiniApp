-- Mercado Pago OAuth por tienda: credenciales cifradas, estados single-use, RLS estricto y protección de store_payment_configs

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MercadoPagoCredentialStatus') THEN
    CREATE TYPE "MercadoPagoCredentialStatus" AS ENUM ('active', 'revoked', 'expired');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.store_mercadopago_credentials (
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
  CONSTRAINT "store_mercadopago_credentials_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_mercadopago_credentials_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "store_mercadopago_credentials_storeId_key"
  ON public.store_mercadopago_credentials("storeId");
CREATE INDEX IF NOT EXISTS "store_mercadopago_credentials_status_expiresAt_idx"
  ON public.store_mercadopago_credentials("status", "expiresAt");
CREATE INDEX IF NOT EXISTS "store_mercadopago_credentials_mpUserId_idx"
  ON public.store_mercadopago_credentials("mpUserId");

CREATE TABLE IF NOT EXISTS public.mercadopago_oauth_states (
  "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
  "stateHash" TEXT NOT NULL,
  "storeId" TEXT NOT NULL,
  "initiatedByUserId" TEXT NOT NULL,
  "redirectUri" TEXT NOT NULL,
  "returnOrigin" TEXT,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "usedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mercadopago_oauth_states_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mercadopago_oauth_states_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES public.stores("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "mercadopago_oauth_states_stateHash_key"
  ON public.mercadopago_oauth_states("stateHash");
CREATE INDEX IF NOT EXISTS "mercadopago_oauth_states_storeId_createdAt_idx"
  ON public.mercadopago_oauth_states("storeId", "createdAt");
CREATE INDEX IF NOT EXISTS "mercadopago_oauth_states_expiresAt_idx"
  ON public.mercadopago_oauth_states("expiresAt");

-- RLS estricto: ninguna llave anon/authenticated de Supabase puede leer o escribir estas tablas
ALTER TABLE public.store_mercadopago_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mercadopago_oauth_states ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.store_mercadopago_credentials FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.mercadopago_oauth_states FROM PUBLIC, anon, authenticated;

-- Protección de integridad en store_payment_configs contra escritura directa por cliente (PostgREST / anon / authenticated)
CREATE OR REPLACE FUNCTION public.protect_store_payment_config_mp_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_allow_sync BOOLEAN := current_setting('app.allow_mp_payment_sync', true) = 'true';
  v_has_active_cred BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT v_allow_sync THEN
      IF COALESCE(NEW."mercadoPagoConnected", FALSE) = TRUE
         OR COALESCE(NEW."mercadoPagoAccountLabel", '') <> ''
         OR NEW."mercadoPagoConnectedAt" IS NOT NULL THEN
        RAISE EXCEPTION 'Acción denegada: el estado de conexión de Mercado Pago solo se gestiona mediante OAuth del servidor.';
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NOT v_allow_sync THEN
      IF NEW."mercadoPagoConnected" IS DISTINCT FROM OLD."mercadoPagoConnected"
         OR NEW."mercadoPagoAccountLabel" IS DISTINCT FROM OLD."mercadoPagoAccountLabel"
         OR NEW."mercadoPagoConnectedAt" IS DISTINCT FROM OLD."mercadoPagoConnectedAt" THEN
        RAISE EXCEPTION 'Acción denegada: el estado de conexión de Mercado Pago solo se gestiona mediante OAuth del servidor.';
      END IF;
    END IF;
  END IF;

  IF COALESCE(NEW."onlinePaymentEnabled", FALSE) = TRUE THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.store_mercadopago_credentials c
      WHERE c."storeId" = NEW."storeId"
        AND c.status = 'active'::"MercadoPagoCredentialStatus"
    ) INTO v_has_active_cred;

    IF NOT v_has_active_cred THEN
      RAISE EXCEPTION 'Acción denegada: no se puede activar el pago en línea sin una credencial activa de Mercado Pago.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_protect_store_payment_config_mp_fields ON public.store_payment_configs;
CREATE TRIGGER trg_protect_store_payment_config_mp_fields
  BEFORE INSERT OR UPDATE ON public.store_payment_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_store_payment_config_mp_fields();

-- Limpieza de registros mock/huérfanos previos que marcaban Mercado Pago conectado sin credencial real
SELECT set_config('app.allow_mp_payment_sync', 'true', true);

UPDATE public.store_payment_configs spc
SET "onlinePaymentEnabled" = FALSE,
    "mercadoPagoConnected" = FALSE,
    "mercadoPagoAccountLabel" = '',
    "mercadoPagoConnectedAt" = NULL,
    "updatedAt" = NOW()
WHERE (
  spc."mercadoPagoConnected" = TRUE
  OR COALESCE(spc."mercadoPagoAccountLabel", '') <> ''
  OR spc."mercadoPagoConnectedAt" IS NOT NULL
  OR spc."onlinePaymentEnabled" = TRUE
)
AND NOT EXISTS (
  SELECT 1
  FROM public.store_mercadopago_credentials c
  WHERE c."storeId" = spc."storeId"
    AND c.status = 'active'::"MercadoPagoCredentialStatus"
);

DELETE FROM public.store_integrations
WHERE LOWER(TRIM("providerKey")) = 'mercadopago';
