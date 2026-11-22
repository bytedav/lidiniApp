-- Remove obsolete Baraja de plantillas web keys (savedTemplates, activeTemplateId)
-- from stores."webBuilderDraft" and stores."webBuilderPublished".

UPDATE "stores"
SET "webBuilderDraft" = ("webBuilderDraft"::jsonb - 'savedTemplates' - 'activeTemplateId')
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb) = 'object'
  AND (
    ("webBuilderDraft"::jsonb ? 'savedTemplates')
    OR ("webBuilderDraft"::jsonb ? 'activeTemplateId')
  );

UPDATE "stores"
SET "webBuilderPublished" = ("webBuilderPublished"::jsonb - 'savedTemplates' - 'activeTemplateId')
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb) = 'object'
  AND (
    ("webBuilderPublished"::jsonb ? 'savedTemplates')
    OR ("webBuilderPublished"::jsonb ? 'activeTemplateId')
  );
