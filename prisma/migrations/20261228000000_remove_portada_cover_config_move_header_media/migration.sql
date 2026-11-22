-- Idempotent cleanup: migrate cover banner URLs into design.bannerUrl/mobileBannerUrl and remove deprecated sections.cover & showBanner keys from webBuilder JSON payloads

-- 1) webBuilderDraft cleanup
UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{design}',
  ("webBuilderDraft"::jsonb -> 'design') || jsonb_build_object(
    'bannerUrl',
    COALESCE(
      NULLIF("webBuilderDraft"::jsonb -> 'design' ->> 'bannerUrl', ''),
      NULLIF("webBuilderDraft"::jsonb -> 'sections' -> 'cover' ->> 'desktopBannerUrl', ''),
      "bannerUrl",
      ''
    ),
    'mobileBannerUrl',
    COALESCE(
      NULLIF("webBuilderDraft"::jsonb -> 'design' ->> 'mobileBannerUrl', ''),
      NULLIF("webBuilderDraft"::jsonb -> 'sections' -> 'cover' ->> 'mobileBannerUrl', ''),
      "mobileBannerUrl",
      ''
    )
  )
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'design') = 'object';

UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{sections}',
  ("webBuilderDraft"::jsonb -> 'sections') - 'cover'
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'sections') = 'object'
  AND ("webBuilderDraft"::jsonb -> 'sections') ? 'cover';

UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{storefrontFields}',
  ("webBuilderDraft"::jsonb -> 'storefrontFields') - 'showBanner'
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'storefrontFields') = 'object'
  AND ("webBuilderDraft"::jsonb -> 'storefrontFields') ? 'showBanner';

UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{blocks}',
  COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN jsonb_typeof(b -> 'props') = 'object' AND (b -> 'props') ? 'showBanner' THEN
            jsonb_set(b, '{props}', (b -> 'props') - 'showBanner')
          ELSE b
        END
      )
      FROM jsonb_array_elements("webBuilderDraft"::jsonb -> 'blocks') AS b
    ),
    '[]'::jsonb
  )
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'blocks') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements("webBuilderDraft"::jsonb -> 'blocks') AS b
    WHERE jsonb_typeof(b -> 'props') = 'object' AND (b -> 'props') ? 'showBanner'
  );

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
              (
                SELECT
                  CASE
                    WHEN jsonb_typeof(snap3 -> 'blocks') = 'array' THEN
                      jsonb_set(
                        snap3,
                        '{blocks}',
                        COALESCE(
                          (
                            SELECT jsonb_agg(
                              CASE
                                WHEN jsonb_typeof(blk -> 'props') = 'object' AND (blk -> 'props') ? 'showBanner' THEN
                                  jsonb_set(blk, '{props}', (blk -> 'props') - 'showBanner')
                                ELSE blk
                              END
                            )
                            FROM jsonb_array_elements(snap3 -> 'blocks') AS blk
                          ),
                          '[]'::jsonb
                        )
                      )
                    ELSE snap3
                  END
                FROM (
                  SELECT
                    CASE
                      WHEN jsonb_typeof(snap2 -> 'storefrontFields') = 'object' THEN
                        jsonb_set(snap2, '{storefrontFields}', (snap2 -> 'storefrontFields') - 'showBanner')
                      ELSE snap2
                    END AS snap3
                  FROM (
                    SELECT
                      CASE
                        WHEN jsonb_typeof(snap1 -> 'sections') = 'object' THEN
                          jsonb_set(snap1, '{sections}', (snap1 -> 'sections') - 'cover')
                        ELSE snap1
                      END AS snap2
                    FROM (
                      SELECT (elem -> 'configSnapshot') AS snap1
                    ) s1
                  ) s2
                ) s3
              )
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
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'savedTemplates') = 'array';

-- 2) webBuilderPublished cleanup
UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{design}',
  ("webBuilderPublished"::jsonb -> 'design') || jsonb_build_object(
    'bannerUrl',
    COALESCE(
      NULLIF("webBuilderPublished"::jsonb -> 'design' ->> 'bannerUrl', ''),
      NULLIF("webBuilderPublished"::jsonb -> 'sections' -> 'cover' ->> 'desktopBannerUrl', ''),
      "bannerUrl",
      ''
    ),
    'mobileBannerUrl',
    COALESCE(
      NULLIF("webBuilderPublished"::jsonb -> 'design' ->> 'mobileBannerUrl', ''),
      NULLIF("webBuilderPublished"::jsonb -> 'sections' -> 'cover' ->> 'mobileBannerUrl', ''),
      "mobileBannerUrl",
      ''
    )
  )
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'design') = 'object';

UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{sections}',
  ("webBuilderPublished"::jsonb -> 'sections') - 'cover'
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'sections') = 'object'
  AND ("webBuilderPublished"::jsonb -> 'sections') ? 'cover';

UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{storefrontFields}',
  ("webBuilderPublished"::jsonb -> 'storefrontFields') - 'showBanner'
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'storefrontFields') = 'object'
  AND ("webBuilderPublished"::jsonb -> 'storefrontFields') ? 'showBanner';

UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{blocks}',
  COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN jsonb_typeof(b -> 'props') = 'object' AND (b -> 'props') ? 'showBanner' THEN
            jsonb_set(b, '{props}', (b -> 'props') - 'showBanner')
          ELSE b
        END
      )
      FROM jsonb_array_elements("webBuilderPublished"::jsonb -> 'blocks') AS b
    ),
    '[]'::jsonb
  )
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'blocks') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements("webBuilderPublished"::jsonb -> 'blocks') AS b
    WHERE jsonb_typeof(b -> 'props') = 'object' AND (b -> 'props') ? 'showBanner'
  );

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
              (
                SELECT
                  CASE
                    WHEN jsonb_typeof(snap3 -> 'blocks') = 'array' THEN
                      jsonb_set(
                        snap3,
                        '{blocks}',
                        COALESCE(
                          (
                            SELECT jsonb_agg(
                              CASE
                                WHEN jsonb_typeof(blk -> 'props') = 'object' AND (blk -> 'props') ? 'showBanner' THEN
                                  jsonb_set(blk, '{props}', (blk -> 'props') - 'showBanner')
                                ELSE blk
                              END
                            )
                            FROM jsonb_array_elements(snap3 -> 'blocks') AS blk
                          ),
                          '[]'::jsonb
                        )
                      )
                    ELSE snap3
                  END
                FROM (
                  SELECT
                    CASE
                      WHEN jsonb_typeof(snap2 -> 'storefrontFields') = 'object' THEN
                        jsonb_set(snap2, '{storefrontFields}', (snap2 -> 'storefrontFields') - 'showBanner')
                      ELSE snap2
                    END AS snap3
                  FROM (
                    SELECT
                      CASE
                        WHEN jsonb_typeof(snap1 -> 'sections') = 'object' THEN
                          jsonb_set(snap1, '{sections}', (snap1 -> 'sections') - 'cover')
                        ELSE snap1
                      END AS snap2
                    FROM (
                      SELECT (elem -> 'configSnapshot') AS snap1
                    ) s1
                  ) s2
                ) s3
              )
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
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'savedTemplates') = 'array';
