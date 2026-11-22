-- Idempotent cleanup: remove obsolete checkout.enabled and checkout.coordinatePayment keys from stores webBuilder JSON payloads
-- Single source of truth for payment methods is store_payment_configs & store_manual_payment_methods

-- 1) Top-level checkout cleanup in webBuilderDraft
UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{checkout}',
  ("webBuilderDraft"::jsonb -> 'checkout') - 'enabled' - 'coordinatePayment'
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'checkout') = 'object'
  AND ("webBuilderDraft"::jsonb -> 'checkout') ?| ARRAY['enabled', 'coordinatePayment'];

-- 2) savedTemplates[*].configSnapshot.checkout cleanup in webBuilderDraft
UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{savedTemplates}',
  COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN jsonb_typeof(elem -> 'configSnapshot' -> 'checkout') = 'object' THEN
            jsonb_set(
              elem,
              '{configSnapshot,checkout}',
              (elem -> 'configSnapshot' -> 'checkout') - 'enabled' - 'coordinatePayment'
            )
          ELSE elem
        END
      )
      FROM jsonb_array_elements("webBuilderDraft"::jsonb -> 'savedTemplates') AS elem
    ),
    '[]'::jsonb
  )
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'savedTemplates') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements("webBuilderDraft"::jsonb -> 'savedTemplates') AS elem
    WHERE jsonb_typeof(elem -> 'configSnapshot' -> 'checkout') = 'object'
      AND (elem -> 'configSnapshot' -> 'checkout') ?| ARRAY['enabled', 'coordinatePayment']
  );

-- 3) Top-level checkout cleanup in webBuilderPublished
UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{checkout}',
  ("webBuilderPublished"::jsonb -> 'checkout') - 'enabled' - 'coordinatePayment'
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'checkout') = 'object'
  AND ("webBuilderPublished"::jsonb -> 'checkout') ?| ARRAY['enabled', 'coordinatePayment'];

-- 4) savedTemplates[*].configSnapshot.checkout cleanup in webBuilderPublished
UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{savedTemplates}',
  COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN jsonb_typeof(elem -> 'configSnapshot' -> 'checkout') = 'object' THEN
            jsonb_set(
              elem,
              '{configSnapshot,checkout}',
              (elem -> 'configSnapshot' -> 'checkout') - 'enabled' - 'coordinatePayment'
            )
          ELSE elem
        END
      )
      FROM jsonb_array_elements("webBuilderPublished"::jsonb -> 'savedTemplates') AS elem
    ),
    '[]'::jsonb
  )
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'savedTemplates') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements("webBuilderPublished"::jsonb -> 'savedTemplates') AS elem
    WHERE jsonb_typeof(elem -> 'configSnapshot' -> 'checkout') = 'object'
      AND (elem -> 'configSnapshot' -> 'checkout') ?| ARRAY['enabled', 'coordinatePayment']
  );
