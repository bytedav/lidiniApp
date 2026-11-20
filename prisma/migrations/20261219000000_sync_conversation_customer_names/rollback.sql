-- Rollback Ítem 6: restaurar nombres anteriores desde archivo_20261120
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'archivo_20261120' AND table_name = 'conv_customer_name_backup_20261219'
  ) THEN
    UPDATE public.store_customers sc
    SET name = COALESCE(b."oldCustomerName", '')
    FROM archivo_20261120.conv_customer_name_backup_20261219 b
    WHERE sc.id = b."customerId";

    UPDATE public.chatbot_conversations cv
    SET "customerName" = b."oldConvCustomerName"
    FROM archivo_20261120.conv_customer_name_backup_20261219 b
    WHERE cv.id = b."conversationId";
  END IF;
END $$;
