-- Cambiar el valor por defecto de groupingMode a 'fluida' y aplicar fluida + horizontal a las tiendas existentes
ALTER TABLE "stores" ALTER COLUMN "groupingMode" SET DEFAULT 'fluida'::"GroupingMode";
ALTER TABLE "stores" ALTER COLUMN "layoutBlock" SET DEFAULT 'horizontal'::"LayoutBlock";

UPDATE "stores"
SET "groupingMode" = 'fluida'::"GroupingMode",
    "layoutBlock" = 'horizontal'::"LayoutBlock"
WHERE "groupingMode" IS DISTINCT FROM 'fluida'::"GroupingMode"
   OR "layoutBlock" IS DISTINCT FROM 'horizontal'::"LayoutBlock";
