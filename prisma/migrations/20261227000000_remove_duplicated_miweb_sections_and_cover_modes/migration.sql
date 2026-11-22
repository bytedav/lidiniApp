-- Idempotent cleanup: remove duplicated Mi Web design keys, cover modes, section toggles/data, and promises_grid blocks from stores webBuilder JSON payloads

-- 1) webBuilderDraft cleanup
UPDATE "stores"
SET "webBuilderDraft" = ("webBuilderDraft"::jsonb - 'sectionOrder')::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb) = 'object'
  AND ("webBuilderDraft"::jsonb) ? 'sectionOrder';

UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{design}',
  ("webBuilderDraft"::jsonb -> 'design')
    - 'storefrontStyle'
    - 'colorPresetId'
    - 'surfaceTint'
    - 'titleFont'
    - 'bodyFont'
    - 'borders'
    - 'longLogoUrl'
    - 'logoPosition'
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'design') = 'object'
  AND ("webBuilderDraft"::jsonb -> 'design') ?| ARRAY['storefrontStyle','colorPresetId','surfaceTint','titleFont','bodyFont','borders','longLogoUrl','logoPosition'];

UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{sections}',
  ("webBuilderDraft"::jsonb -> 'sections')
    - 'about'
    - 'reseller'
    - 'howToBuy'
    - 'contact'
    - 'promises'
    - 'categoriesVisible'
    - 'bestSellersVisible'
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'sections') = 'object'
  AND ("webBuilderDraft"::jsonb -> 'sections') ?| ARRAY['about','reseller','howToBuy','contact','promises','categoriesVisible','bestSellersVisible'];

UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{sections,cover}',
  ("webBuilderDraft"::jsonb -> 'sections' -> 'cover') - 'mode' - 'productId'
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'sections' -> 'cover') = 'object'
  AND ("webBuilderDraft"::jsonb -> 'sections' -> 'cover') ?| ARRAY['mode','productId'];

UPDATE "stores"
SET "webBuilderDraft" = jsonb_set(
  "webBuilderDraft"::jsonb,
  '{blocks}',
  COALESCE(
    (
      SELECT jsonb_agg(b)
      FROM jsonb_array_elements("webBuilderDraft"::jsonb -> 'blocks') AS b
      WHERE COALESCE(b ->> 'type', '') <> 'promises_grid'
    ),
    '[]'::jsonb
  )
)::json
WHERE "webBuilderDraft" IS NOT NULL
  AND jsonb_typeof("webBuilderDraft"::jsonb -> 'blocks') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements("webBuilderDraft"::jsonb -> 'blocks') AS b
    WHERE b ->> 'type' = 'promises_grid'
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
                    WHEN jsonb_typeof(snap4 -> 'blocks') = 'array' THEN
                      jsonb_set(
                        snap4,
                        '{blocks}',
                        COALESCE(
                          (
                            SELECT jsonb_agg(blk)
                            FROM jsonb_array_elements(snap4 -> 'blocks') AS blk
                            WHERE COALESCE(blk ->> 'type', '') <> 'promises_grid'
                          ),
                          '[]'::jsonb
                        )
                      )
                    ELSE snap4
                  END
                FROM (
                  SELECT
                    CASE
                      WHEN jsonb_typeof(snap3 -> 'sections' -> 'cover') = 'object' THEN
                        jsonb_set(snap3, '{sections,cover}', (snap3 -> 'sections' -> 'cover') - 'mode' - 'productId')
                      ELSE snap3
                    END AS snap4
                  FROM (
                    SELECT
                      CASE
                        WHEN jsonb_typeof(snap2 -> 'sections') = 'object' THEN
                          jsonb_set(
                            snap2,
                            '{sections}',
                            (snap2 -> 'sections') - 'about' - 'reseller' - 'howToBuy' - 'contact' - 'promises' - 'categoriesVisible' - 'bestSellersVisible'
                          )
                        ELSE snap2
                      END AS snap3
                    FROM (
                      SELECT
                        CASE
                          WHEN jsonb_typeof(snap1 -> 'design') = 'object' THEN
                            jsonb_set(
                              snap1,
                              '{design}',
                              (snap1 -> 'design') - 'storefrontStyle' - 'colorPresetId' - 'surfaceTint' - 'titleFont' - 'bodyFont' - 'borders' - 'longLogoUrl' - 'logoPosition'
                            )
                          ELSE snap1
                        END AS snap2
                      FROM (
                        SELECT (elem -> 'configSnapshot') - 'sectionOrder' AS snap1
                      ) s1
                    ) s2
                  ) s3
                ) s4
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
SET "webBuilderPublished" = ("webBuilderPublished"::jsonb - 'sectionOrder')::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb) = 'object'
  AND ("webBuilderPublished"::jsonb) ? 'sectionOrder';

UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{design}',
  ("webBuilderPublished"::jsonb -> 'design')
    - 'storefrontStyle'
    - 'colorPresetId'
    - 'surfaceTint'
    - 'titleFont'
    - 'bodyFont'
    - 'borders'
    - 'longLogoUrl'
    - 'logoPosition'
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'design') = 'object'
  AND ("webBuilderPublished"::jsonb -> 'design') ?| ARRAY['storefrontStyle','colorPresetId','surfaceTint','titleFont','bodyFont','borders','longLogoUrl','logoPosition'];

UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{sections}',
  ("webBuilderPublished"::jsonb -> 'sections')
    - 'about'
    - 'reseller'
    - 'howToBuy'
    - 'contact'
    - 'promises'
    - 'categoriesVisible'
    - 'bestSellersVisible'
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'sections') = 'object'
  AND ("webBuilderPublished"::jsonb -> 'sections') ?| ARRAY['about','reseller','howToBuy','contact','promises','categoriesVisible','bestSellersVisible'];

UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{sections,cover}',
  ("webBuilderPublished"::jsonb -> 'sections' -> 'cover') - 'mode' - 'productId'
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'sections' -> 'cover') = 'object'
  AND ("webBuilderPublished"::jsonb -> 'sections' -> 'cover') ?| ARRAY['mode','productId'];

UPDATE "stores"
SET "webBuilderPublished" = jsonb_set(
  "webBuilderPublished"::jsonb,
  '{blocks}',
  COALESCE(
    (
      SELECT jsonb_agg(b)
      FROM jsonb_array_elements("webBuilderPublished"::jsonb -> 'blocks') AS b
      WHERE COALESCE(b ->> 'type', '') <> 'promises_grid'
    ),
    '[]'::jsonb
  )
)::json
WHERE "webBuilderPublished" IS NOT NULL
  AND jsonb_typeof("webBuilderPublished"::jsonb -> 'blocks') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements("webBuilderPublished"::jsonb -> 'blocks') AS b
    WHERE b ->> 'type' = 'promises_grid'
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
                    WHEN jsonb_typeof(snap4 -> 'blocks') = 'array' THEN
                      jsonb_set(
                        snap4,
                        '{blocks}',
                        COALESCE(
                          (
                            SELECT jsonb_agg(blk)
                            FROM jsonb_array_elements(snap4 -> 'blocks') AS blk
                            WHERE COALESCE(blk ->> 'type', '') <> 'promises_grid'
                          ),
                          '[]'::jsonb
                        )
                      )
                    ELSE snap4
                  END
                FROM (
                  SELECT
                    CASE
                      WHEN jsonb_typeof(snap3 -> 'sections' -> 'cover') = 'object' THEN
                        jsonb_set(snap3, '{sections,cover}', (snap3 -> 'sections' -> 'cover') - 'mode' - 'productId')
                      ELSE snap3
                    END AS snap4
                  FROM (
                    SELECT
                      CASE
                        WHEN jsonb_typeof(snap2 -> 'sections') = 'object' THEN
                          jsonb_set(
                            snap2,
                            '{sections}',
                            (snap2 -> 'sections') - 'about' - 'reseller' - 'howToBuy' - 'contact' - 'promises' - 'categoriesVisible' - 'bestSellersVisible'
                          )
                        ELSE snap2
                      END AS snap3
                    FROM (
                      SELECT
                        CASE
                          WHEN jsonb_typeof(snap1 -> 'design') = 'object' THEN
                            jsonb_set(
                              snap1,
                              '{design}',
                              (snap1 -> 'design') - 'storefrontStyle' - 'colorPresetId' - 'surfaceTint' - 'titleFont' - 'bodyFont' - 'borders' - 'longLogoUrl' - 'logoPosition'
                            )
                          ELSE snap1
                        END AS snap2
                      FROM (
                        SELECT (elem -> 'configSnapshot') - 'sectionOrder' AS snap1
                      ) s1
                    ) s2
                  ) s3
                ) s4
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
