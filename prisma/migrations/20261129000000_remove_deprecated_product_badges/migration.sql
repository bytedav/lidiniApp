-- Remove deprecated dietary/attribute product badges from existing products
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
    ) NOT IN (
      'vegano',
      'vegana',
      'vegetariano',
      'vegetariana',
      'sin gluten',
      'sin lactosa',
      'sin azucar',
      'picante',
      'organico',
      'organica',
      'artesanal',
      'congelado',
      'congelada'
    )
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
  ) IN (
    'vegano',
    'vegana',
    'vegetariano',
    'vegetariana',
    'sin gluten',
    'sin lactosa',
    'sin azucar',
    'picante',
    'organico',
    'organica',
    'artesanal',
    'congelado',
    'congelada'
  )
);
