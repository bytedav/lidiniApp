-- Rollback de 20261212000000_push_subscriptions
DROP POLICY IF EXISTS "push_vapid_configs_admin_only" ON public.push_vapid_configs;
DROP TABLE IF EXISTS public.push_vapid_configs;

DROP POLICY IF EXISTS "push_subscriptions_tenant_all" ON public.push_subscriptions;
DROP TABLE IF EXISTS public.push_subscriptions;
