-- Eliminar integraciones obsoletas (Claude, ChatGPT y Shopify) de store_integrations
-- y bloquear su reinserción mediante una restricción CHECK.

DO $$
BEGIN
  IF to_regclass('public.store_integrations') IS NOT NULL THEN
    DELETE FROM public.store_integrations
    WHERE LOWER(TRIM("providerKey")) IN (
      'claude_mcp',
      'claude-mcp',
      'claude',
      'chatgpt_mcp',
      'chatgpt-mcp',
      'chatgpt',
      'shopify'
    );

    ALTER TABLE public.store_integrations
      DROP CONSTRAINT IF EXISTS store_integrations_removed_providers_chk;

    ALTER TABLE public.store_integrations
      ADD CONSTRAINT store_integrations_removed_providers_chk
      CHECK (
        LOWER(TRIM("providerKey")) NOT IN (
          'claude_mcp',
          'claude-mcp',
          'claude',
          'chatgpt_mcp',
          'chatgpt-mcp',
          'chatgpt',
          'shopify'
        )
      );
  END IF;
END $$;
