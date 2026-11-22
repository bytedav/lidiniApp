-- Idempotent cleanup: remove deprecated customDomain and changeHistory keys from webBuilder JSON payloads

-- 1) Top-level cleanup in webBuilderDraft
UPDATE "stores"
SET "webBuilderDraft" = ("webBuilderDraft"::jsonb - 'customDomain' - 'changeHistory')::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb) = 'object'
  AND (
    ("webBuilderDraft"::jsonb) ? 'customDomain'
    OR ("webBuilderDraft"::jsonb) ? 'changeHistory'
  );

-- 2) savedTemplates[*].configSnapshot cleanup in webBuilderDraft
UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{savedTemplates}',
  COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN jsonb_typeof(elem -> 'configSnapshot') = 'object' THEN
            jsonb_set(
              elem,
              '{configSnapshot}',
              (elem -> 'configSnapshot') - 'customDomain' - 'changeHistory'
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
    WHERE jsonb_typeof(elem -> 'configSnapshot') = 'object'
      AND (
        (elem -> 'configSnapshot') ? 'customDomain'
        OR (elem -> 'configSnapshot') ? 'changeHistory'
      )
  );

-- 3) Top-level cleanup in webBuilderPublished
UPDATE "stores"
SET "webBuilderPublished" = ("webBuilderPublished"::jsonb - 'customDomain' - 'changeHistory')::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb) = 'object'
  AND (
    ("webBuilderPublished"::jsonb) ? 'customDomain'
    OR ("webBuilderPublished"::jsonb) ? 'changeHistory'
  );

-- 4) savedTemplates[*].configSnapshot cleanup in webBuilderPublished
UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{savedTemplates}',
  COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN jsonb_typeof(elem -> 'configSnapshot') = 'object' THEN
            jsonb_set(
              elem,
              '{configSnapshot}',
              (elem -> 'configSnapshot') - 'customDomain' - 'changeHistory'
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
    WHERE jsonb_typeof(elem -> 'configSnapshot') = 'object'
      AND (
        (elem -> 'configSnapshot') ? 'customDomain'
        OR (elem -> 'configSnapshot') ? 'changeHistory'
      )
  );
