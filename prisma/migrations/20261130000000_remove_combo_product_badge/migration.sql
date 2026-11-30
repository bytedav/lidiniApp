-- Remove deprecated 'Combo' badge from existing products
UPDATE "products"
SET "badges" = COALESCE(
  ARRAY(
    SELECT b
    FROM unnest("badges") AS b
    WHERE lower(
      translate(
        btrim(b),
        'áéíóúÁÉÍÓÚäëïöüÄËÏÖÜñÑ',
        'aeiouAEIOUaeiouAEIOUnN'
      )
    ) <> 'combo'
  ),
  ARRAY[]::TEXT[]
)
WHERE EXISTS (
  SELECT 1
  FROM unnest("badges") AS b
  WHERE lower(
    translate(
      btrim(b),
      'áéíóúÁÉÍÓÚäëïöüÄËÏÖÜñÑ',
      'aeiouAEIOUaeiouAEIOUnN'
    )
  ) = 'combo'
);
