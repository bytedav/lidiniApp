-- Alter column default for chatbot_pause_rules.resumeMode to 15 minutes
ALTER TABLE "chatbot_pause_rules"
  ALTER COLUMN "resumeMode" SET DEFAULT 'Después de 15 minutos';

-- Migrate existing pause rules (excluding 'sale') to the new 15-minute default
UPDATE "chatbot_pause_rules"
SET "resumeMode" = 'Después de 15 minutos'
WHERE "ruleKey" IN ('manual', 'handoff', 'cell_reply', 'history');
