-- Rollback Ítem 4: eliminar el asiento histórico de regularización
DELETE FROM public.balance_transactions
WHERE id = 'reg_hist_lidini_20261218';
