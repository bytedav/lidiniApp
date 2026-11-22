-- Eliminar el soporte obsoleto de checkout.additionalFields (Campos adicionales)
-- tanto del JSON de stores (webBuilderDraft / webBuilderPublished) como de la vista public_stores.

-- 1. Limpiar cualquier clave obsoleta additionalFields dentro de checkout en stores
UPDATE public.stores
SET
  "webBuilderDraft" = CASE
    WHEN jsonb_typeof("webBuilderDraft"->'checkout') = 'object'
     AND ("webBuilderDraft"->'checkout') ? 'additionalFields'
    THEN jsonb_set(
      "webBuilderDraft",
      '{checkout}',
      ("webBuilderDraft"->'checkout') - 'additionalFields',
      true
    )
    ELSE "webBuilderDraft"
  END,
  "webBuilderPublished" = CASE
    WHEN jsonb_typeof("webBuilderPublished"->'checkout') = 'object'
     AND ("webBuilderPublished"->'checkout') ? 'additionalFields'
    THEN jsonb_set(
      "webBuilderPublished",
      '{checkout}',
      ("webBuilderPublished"->'checkout') - 'additionalFields',
      true
    )
    ELSE "webBuilderPublished"
  END
WHERE
  (jsonb_typeof("webBuilderDraft"->'checkout') = 'object' AND ("webBuilderDraft"->'checkout') ? 'additionalFields')
  OR (jsonb_typeof("webBuilderPublished"->'checkout') = 'object' AND ("webBuilderPublished"->'checkout') ? 'additionalFields');

-- 2. Reemplazar public_stores removiendo la columna obsoleta additionalCheckoutFields
DROP VIEW IF EXISTS public.public_stores;

CREATE VIEW public.public_stores WITH (security_invoker = false) AS
SELECT
  id,
  username,
  "businessName",
  description,
  category,
  keywords,
  country,
  "whatsappNumber",
  "isWhatsappVerified",
  address,
  "highlightMessage",
  "hasBusinessHours",
  "businessHoursTimezone",
  "facebookPage",
  "instagramUser",
  "twitterUser",
  "tiktokUser",
  "primaryColor",
  "isDarkMode",
  "hideDecimals",
  "groupingMode",
  "layoutBlock",
  "logoUrl",
  "bannerUrl",
  "mobileBannerUrl",
  "minOrderGeneral",
  "minOrderPickup",
  "minOrderDelivery",
  "isDisabled",
  "disabledReason",
  "createdAt",
  "targetAudience",
  "websiteUrl",
  currency,
  "webBuilderPublished",
  "cajaAskName",
  "cajaAskEmail",
  "cajaAskNote"
FROM public.stores
WHERE ("deletedAt" IS NULL);

REVOKE ALL ON public.public_stores FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_stores TO anon, authenticated, service_role;
