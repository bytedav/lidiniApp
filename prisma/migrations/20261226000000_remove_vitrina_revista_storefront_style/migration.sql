-- Idempotent cleanup: remove deprecated vitrina/revista storefrontStyle key from persisted webBuilder JSONB payloads
UPDATE "stores"
SET "webBuilderDraft" = ("webBuilderDraft"::jsonb #- '{design,storefrontStyle}')::json
WHERE "webBuilderDraft" IS NOT NULL
  AND ("webBuilderDraft"::jsonb -> 'design') ? 'storefrontStyle';

UPDATE "stores"
SET "webBuilderPublished" = ("webBuilderPublished"::jsonb #- '{design,storefrontStyle}')::json
WHERE "webBuilderPublished" IS NOT NULL
  AND ("webBuilderPublished"::jsonb -> 'design') ? 'storefrontStyle';

UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{savedTemplates}',
  (
    SELECT jsonb_agg(
      CASE
        WHEN jsonb_typeof(elem -> 'configSnapshot' -> 'design') = 'object'
          THEN elem #- '{configSnapshot,design,storefrontStyle}'
        ELSE elem
      END
    )
    FROM jsonb_array_elements("webBuilderDraft"::jsonb -> 'savedTemplates') AS elem
  )
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'savedTemplates') = 'array';

UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{savedTemplates}',
  (
    SELECT jsonb_agg(
      CASE
        WHEN jsonb_typeof(elem -> 'configSnapshot' -> 'design') = 'object'
          THEN elem #- '{configSnapshot,design,storefrontStyle}'
        ELSE elem
      END
    )
    FROM jsonb_array_elements("webBuilderPublished"::jsonb -> 'savedTemplates') AS elem
  )
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'savedTemplates') = 'array';
