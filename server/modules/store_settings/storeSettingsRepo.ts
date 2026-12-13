import type { Prisma, PrismaClient } from '@prisma/client';
import { measureDb } from '../../core';

export const REMOVED_INTEGRATION_PROVIDER_KEYS = [
  'claude_mcp',
  'claude-mcp',
  'claude',
  'chatgpt_mcp',
  'chatgpt-mcp',
  'chatgpt',
  'shopify',
  'mercadopago',
  'woocommerce',
] as const;

export const REMOVED_INTEGRATION_PROVIDER_SET = new Set<string>(REMOVED_INTEGRATION_PROVIDER_KEYS);

export type StoreSectionKey =
  | 'core'
  | 'catalog'
  | 'orders'
  | 'visits'
  | 'balance'
  | 'promotions'
  | 'shipping'
  | 'payment'
  | 'workspace'
  | 'settings';

export const ALL_STORE_SECTION_KEYS: readonly StoreSectionKey[] = [
  'core',
  'catalog',
  'orders',
  'visits',
  'balance',
  'promotions',
  'shipping',
  'payment',
  'workspace',
  'settings',
];

const STORE_CORE_ROW_SQL = `
  (
    to_jsonb(s) - 'adminNotes'
    || jsonb_build_object(
      'lastPublishedAt',
      CASE
        WHEN s."lastPublishedAt" IS NOT NULL
        THEN to_char(s."lastPublishedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ELSE ''
      END,
      'lastSeenNewsAt',
      CASE
        WHEN s."lastSeenNewsAt" IS NOT NULL
        THEN to_char(s."lastSeenNewsAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ELSE NULL
      END,
      'businessCategoryName',
      (SELECT bc.name FROM business_categories bc WHERE bc.id = s."businessCategoryId" LIMIT 1)
    )
  ) AS store,
  (
    SELECT json_build_object(
      'id', sub.id,
      'storeId', sub."storeId",
      'planName', 'PLAN_' || UPPER(COALESCE(p."planKey", 'gratuito')),
      'billingCycle', sub."billingCycle"::text,
      'planExpiryDate', CASE WHEN LOWER(COALESCE(p."planKey", 'gratuito')) = 'gratuito' OR sub."planExpiryDate" IS NULL THEN NULL ELSE to_char(sub."planExpiryDate" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END,
      'planIsActive', sub."planIsActive",
      'isCancelled', sub."isCancelled",
      'productLimit', p."productLimit",
      'planConfigId', COALESCE(p.id, sub."planConfigId"),
      'planConfigName', p.name,
      'planKey', p."planKey",
      'paymentProvider', COALESCE(sub."paymentProvider", CASE WHEN LOWER(COALESCE(p."planKey", 'gratuito')) = 'gratuito' THEN 'free' ELSE 'balance' END),
      'mpPreapprovalId', sub."mpPreapprovalId",
      'mpStatus', sub."mpStatus",
      'mpNextPaymentDate', CASE WHEN sub."mpNextPaymentDate" IS NOT NULL THEN to_char(sub."mpNextPaymentDate" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
      'autoRenew', COALESCE(sub."autoRenew", false),
      'lastPaymentAt', CASE WHEN sub."lastPaymentAt" IS NOT NULL THEN to_char(sub."lastPaymentAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END
    )
    FROM subscriptions sub
    LEFT JOIN plans p ON p.id = sub."planConfigId"
    WHERE sub."storeId" = s.id
    LIMIT 1
  ) AS subscription
`;

const STORE_CATALOG_SQL = `
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', pr.id,
        'storeId', pr."storeId",
        'categoryId', pr."categoryId",
        'categoryIds', COALESCE((
          SELECT json_agg(pc."categoryId" ORDER BY pc."sortOrder" ASC)
          FROM product_categories pc
          WHERE pc."productId" = pr.id
        ), '[]'::json),
        'categoryNames', COALESCE((
          SELECT json_agg(cat2.name ORDER BY pc."sortOrder" ASC)
          FROM product_categories pc
          JOIN categories cat2 ON cat2.id = pc."categoryId"
          WHERE pc."productId" = pr.id
        ), '[]'::json),
        'brandId', pr."brandId",
        'brandName', br.name,
        'name', pr.name,
        'price', pr.price,
        'categoryName', COALESCE(cat.name, 'General'),
        'description', pr.description,
        'images', pr.images,
        'productType', pr."productType",
        'isAvailable', pr."isAvailable",
        'hasStock', pr."hasStock",
        'stockQuantity', pr."stockQuantity",
        'manageStock', pr."manageStock",
        'previousPrice', pr."previousPrice",
        'isFeatured', pr."isFeatured",
        'badges', pr.badges,
        'isArchived', pr."isArchived",
        'weight', pr.weight,
        'depth', pr.depth,
        'height', pr.height,
        'width', pr.width,
        'sku', pr.sku,
        'barcode', pr.barcode,
        'wholesaleMinQuantity', pr."wholesaleMinQuantity",
        'wholesaleStepQuantity', pr."wholesaleStepQuantity",
        'wholesaleMinMessage', pr."wholesaleMinMessage",
        'wholesaleSumVariants', pr."wholesaleSumVariants",
        'wholesaleTiers', COALESCE((
          SELECT json_agg(row_to_json(pwt) ORDER BY pwt."minQuantity" ASC, pwt."sortOrder" ASC)
          FROM product_wholesale_tiers pwt
          WHERE pwt."productId" = pr.id
        ), '[]'::json),
        'createdAt', to_char(pr."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'sortOrder', pr."sortOrder",
        'variants', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', pv.id,
              'title', pv.title,
              'isRequired', pv."isRequired",
              'isCombinable', pv."isCombinable",
              'selectionType', pv."selectionType",
              'minSelections', pv."minSelections",
              'maxSelections', pv."maxSelections",
              'sortOrder', pv."sortOrder",
              'options', COALESCE((
                SELECT json_agg(row_to_json(pvo) ORDER BY pvo."sortOrder" ASC)
                FROM product_variant_options pvo
                WHERE pvo."variantId" = pv.id
              ), '[]'::json)
            ) ORDER BY pv."sortOrder" ASC
          )
          FROM product_variants pv
          WHERE pv."productId" = pr.id
        ), '[]'::json),
        'skus', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', ps.id,
              'productId', ps."productId",
              'combinationKey', ps."combinationKey",
              'optionIds', ps."optionIds",
              'label', ps.label,
              'price', ps.price,
              'hasStock', ps."hasStock",
              'manageStock', ps."manageStock",
              'stockQuantity', ps."stockQuantity",
              'visible', ps.visible,
              'sku', ps.sku,
              'barcode', ps.barcode,
              'imageUrl', ps."imageUrl",
              'images', ps.images,
              'sortOrder', ps."sortOrder",
              'wholesaleTiers', COALESCE((
                SELECT json_agg(row_to_json(pswt) ORDER BY pswt."minQuantity" ASC, pswt."sortOrder" ASC)
                FROM product_sku_wholesale_tiers pswt
                WHERE pswt."productSkuId" = ps.id
              ), '[]'::json)
            ) ORDER BY ps."sortOrder" ASC, ps.id ASC
          )
          FROM product_skus ps
          WHERE ps."productId" = pr.id
        ), '[]'::json)
      ) ORDER BY pr."sortOrder" ASC, pr."createdAt" ASC
    )
    FROM products pr
    LEFT JOIN categories cat ON cat.id = pr."categoryId"
    LEFT JOIN brands br ON br.id = pr."brandId"
    WHERE pr."storeId" = s.id
  ), '[]'::json) AS products,
  COALESCE((SELECT json_agg(row_to_json(c) ORDER BY c."sortOrder" ASC) FROM categories c WHERE c."storeId" = s.id), '[]'::json) AS categories,
  COALESCE((SELECT json_agg(row_to_json(b) ORDER BY b."sortOrder" ASC, b.name ASC) FROM brands b WHERE b."storeId" = s.id), '[]'::json) AS brands
`;

const STORE_SCHEDULES_SQL = `
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', ds.id,
        'day', ds.day,
        'mode', ds.mode,
        'ranges', COALESCE((SELECT json_agg(row_to_json(tr)) FROM time_ranges tr WHERE tr."scheduleId" = ds.id), '[]'::json)
      )
      ORDER BY CASE ds.day
        WHEN 'Lunes' THEN 1
        WHEN 'Martes' THEN 2
        WHEN 'Miercoles' THEN 3
        WHEN 'Jueves' THEN 4
        WHEN 'Viernes' THEN 5
        WHEN 'Sabado' THEN 6
        WHEN 'Domingo' THEN 7
        ELSE 8
      END
    )
    FROM day_schedules ds WHERE ds."storeId" = s.id
  ), '[]'::json) AS schedules
`;

const STORE_PROMOTIONS_SQL = `
  COALESCE((
    SELECT json_agg(
      (to_jsonb(prmt) || jsonb_build_object(
        'normalizedProductIds', COALESCE((SELECT json_agg(pp."productId") FROM promotion_products pp WHERE pp."promotionId" = prmt.id AND pp."isExcluded" = false), '[]'::json),
        'normalizedExcludedProductIds', COALESCE((SELECT json_agg(pp."productId") FROM promotion_products pp WHERE pp."promotionId" = prmt.id AND pp."isExcluded" = true), '[]'::json),
        'normalizedCategoryNames', COALESCE((SELECT json_agg(cat.name) FROM promotion_categories pc JOIN categories cat ON cat.id = pc."categoryId" WHERE pc."promotionId" = prmt.id), '[]'::json)
      ))
      ORDER BY prmt."createdAt" DESC
    )
    FROM promotions prmt WHERE prmt."storeId" = s.id
  ), '[]'::json) AS promotions
`;

const STORE_BALANCE_SQL = `
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', bt.id,
        'storeId', bt."storeId",
        'type', bt.type,
        'title', bt.title,
        'amount', bt.amount,
        'bonusAmount', bt."bonusAmount",
        'status', bt.status,
        'receiptUrl', bt."receiptUrl",
        'receiptName', bt."receiptName",
        'operationCode', bt."operationCode",
        'planConfigId', bt."planConfigId",
        'planName', CASE WHEN btp."planKey" IS NOT NULL THEN 'PLAN_' || UPPER(btp."planKey") ELSE NULL END,
        'approvedAt', CASE WHEN bt."approvedAt" IS NOT NULL THEN to_char(bt."approvedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
        'createdAt', to_char(bt."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ORDER BY bt."createdAt" DESC
    )
    FROM (
      SELECT * FROM balance_transactions WHERE "storeId" = s.id ORDER BY "createdAt" DESC LIMIT 50
    ) bt
    LEFT JOIN plans btp ON btp.id = bt."planConfigId"
  ), '[]'::json) AS transactions
`;

const STORE_ORDERS_SQL = `
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', o.id,
        'storeId', o."storeId",
        'orderNumber', o."orderNumber",
        'amount', o.amount,
        'currency', o.currency,
        'status', o.status::text,
        'workflowStage', o."workflowStage"::text,
        'paymentCondition', o."paymentCondition"::text,
        'pendingPaymentAmount', o."pendingPaymentAmount",
        'paidAmount', o."paidAmount",
        'salesChannel', o."salesChannel",
        'orderOrigin', o."orderOrigin",
        'isTestOrder', o."isTestOrder",
        'customerId', o."customerId",
        'customerName', o."customerName",
        'customerPhone', o."customerPhone",
        'customerEmail', o."customerEmail",
        'customerDocType', o."customerDocType",
        'customerDocNumber', o."customerDocNumber",
        'paymentMethod', o."paymentMethod",
        'deliveryMethod', o."deliveryMethod",
        'shippingCarrier', o."shippingCarrier",
        'shippingCost', o."shippingCost",
        'trackingCode', o."trackingCode",
        'trackingStatus', o."trackingStatus",
        'trackingUrl', o."trackingUrl",
        'shippingAddress', o."shippingAddress",
        'shippingDistrict', o."shippingDistrict",
        'shippingCity', o."shippingCity",
        'shippingRegion', o."shippingRegion",
        'deliveryInstructions', o."deliveryInstructions",
        'billingType', o."billingType",
        'billingCountry', o."billingCountry",
        'billingName', o."billingName",
        'billingDocType', o."billingDocType",
        'billingDocNumber', o."billingDocNumber",
        'promotionId', o."promotionId",
        'promotionName', o."promotionName",
        'discountAmount', o."discountAmount",
        'rejectionReason', o."rejectionReason",
        'rejectionComment', o."rejectionComment",
        'notes', o.notes,
        'additionalFieldValues', o."additionalFieldValues",
        'stockCommitted', o."stockCommitted",
        'chatbotConversationId', o."chatbotConversationId",
        'createdAt', to_char(o."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(o."updatedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'items', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', oi.id,
              'orderId', oi."orderId",
              'name', oi.name,
              'price', oi.price,
              'quantity', oi.quantity,
              'productId', oi."productId",
              'skuId', oi."skuId",
              'imageUrl', COALESCE(NULLIF(oi."imageUrl", ''), pr.images[1]),
              'variantOptionIds', oi."variantOptionIds"
            )
          )
          FROM order_items oi
          LEFT JOIN products pr ON pr.id = oi."productId"
          WHERE oi."orderId" = o.id
        ), '[]'::json),
        'onlinePayments', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', op.id,
              'provider', op.provider,
              'mpOrderId', op."mpOrderId",
              'checkoutUrl', op."checkoutUrl",
              'providerPaymentId', op."providerPaymentId",
              'status', op.status::text,
              'amount', op.amount,
              'statusDetail', op."statusDetail",
              'paidAt', CASE WHEN op."paidAt" IS NOT NULL THEN to_char(op."paidAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
              'createdAt', to_char(op."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
              'updatedAt', to_char(op."updatedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
            ) ORDER BY op."createdAt" DESC
          )
          FROM (
            SELECT * FROM order_online_payments WHERE "orderId" = o.id ORDER BY "createdAt" DESC LIMIT 5
          ) op
        ), '[]'::json)
      ) ORDER BY o."createdAt" DESC
    )
    FROM (SELECT * FROM orders WHERE "storeId" = s.id ORDER BY "createdAt" DESC LIMIT 30) o
  ), '[]'::json) AS orders
`;

const STORE_VISITS_SQL = `
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', 'day_' || d.day_str,
        'day', d.day_str,
        'visitedAt', d.day_str || 'T12:00:00.000Z',
        'count', d.visit_count
      ) ORDER BY d.day_str DESC
    )
    FROM (
      SELECT to_char(
               sv."visitedAt" AT TIME ZONE COALESCE(NULLIF(s."businessHoursTimezone", ''), 'America/Lima'),
               'YYYY-MM-DD'
             ) AS day_str,
             COUNT(*)::int AS visit_count
      FROM store_visits sv
      WHERE sv."storeId" = s.id
        AND sv."visitedAt" >= NOW() - INTERVAL '90 days'
      GROUP BY 1
    ) d
  ), '[]'::json) AS visits
`;

const STORE_SHIPPING_SQL = `
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', sz.id,
        'name', sz.name,
        'isActive', sz."isActive",
        'regions', COALESCE(sz.regions, ARRAY[]::TEXT[]),
        'deliveryTypes', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', sdt.id,
              'template', sdt.template::text,
              'customName', CASE
                WHEN sdt."customName" IS NOT NULL AND BTRIM(sdt."customName") <> '' THEN sdt."customName"
                WHEN sdt.template::text = 'olva' THEN 'Olva Courier'
                WHEN sdt.template::text = 'shalom' THEN 'Shalom'
                ELSE sdt."customName"
              END,
              'isReady', sdt."isReady",
              'costMode', sdt."costMode"::text,
              'fixedCost', sdt."fixedCost",
              'minCost', sdt."minCost",
              'maxCost', sdt."maxCost",
              'freeShippingFrom', sdt."freeShippingFrom",
              'carrierReference', sdt."carrierReference",
              'deliveryDaysMode', sdt."deliveryDaysMode",
              'otherSchedulesNote', sdt."otherSchedulesNote",
              'pickupPointName', sdt."pickupPointName",
              'pickupAddress', sdt."pickupAddress",
              'pickupMapsUrl', sdt."pickupMapsUrl",
              'pickupReadyValue', sdt."pickupReadyValue",
              'pickupReadyUnit', sdt."pickupReadyUnit",
              'pickupCutoffTime', sdt."pickupCutoffTime",
              'pickupPromiseText', sdt."pickupPromiseText",
              'pickupPromiseAuto', sdt."pickupPromiseAuto",
              'paymentAhead', sdt."paymentAhead",
              'paymentOnDelivery', sdt."paymentOnDelivery",
              'allowPartialPayments', sdt."allowPartialPayments",
              'partialPaymentUnit', sdt."partialPaymentUnit",
              'partialPaymentMin', sdt."partialPaymentMin",
              'requiredFields', COALESCE(sdt."requiredFields", ARRAY[]::TEXT[]),
              'customGuideField', sdt."customGuideField",
              'additionalRules', sdt."additionalRules",
              'deliverySchedules', CASE
                WHEN sdt.template::text = 'recojo_tienda' THEN '[]'::json
                ELSE COALESCE((
                  SELECT json_agg(
                    json_build_object(
                      'id', sp.id,
                      'from', sp."from",
                      'to', sp."to",
                      'promise', sp.promise
                    ) ORDER BY sp."sortOrder" ASC
                  )
                  FROM shipping_schedule_promises sp
                  WHERE sp."deliveryTypeId" = sdt.id
                ), '[]'::json)
              END,
              'pickupHours', COALESCE((
                SELECT json_agg(
                  json_build_object(
                    'day', spds.day,
                    'isOpen', spds."isOpen",
                    'slots', COALESCE((
                      SELECT json_agg(
                        json_build_object(
                          'open', spts.open,
                          'close', spts.close
                        ) ORDER BY spts."sortOrder" ASC
                      )
                      FROM shipping_pickup_time_slots spts
                      WHERE spts."pickupDayId" = spds.id
                    ), '[]'::json)
                  ) ORDER BY spds."sortOrder" ASC
                )
                FROM shipping_pickup_day_schedules spds
                WHERE spds."deliveryTypeId" = sdt.id
              ), '[]'::json)
            ) ORDER BY sdt."sortOrder" ASC, sdt."createdAt" ASC
          )
          FROM shipping_delivery_types sdt
          WHERE sdt."zoneId" = sz.id
        ), '[]'::json)
      ) ORDER BY sz."sortOrder" ASC, sz."createdAt" ASC
    )
    FROM shipping_zones sz
    WHERE sz."storeId" = s.id
  ), '[]'::json) AS "shippingZones"
`;

const STORE_PAYMENT_SQL = `
  (
    SELECT json_build_object(
      'id', spc.id,
      'onlinePaymentEnabled', CASE WHEN COALESCE(mpc.has_mp, FALSE) THEN spc."onlinePaymentEnabled" ELSE FALSE END,
      'mercadoPagoConnected', COALESCE(mpc.has_mp, FALSE),
      'mercadoPagoAccountLabel', COALESCE(mpc."accountLabel", ''),
      'mercadoPagoConnectedAt', CASE
        WHEN mpc.has_mp AND mpc."connectedAt" IS NOT NULL
        THEN to_char(mpc."connectedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ELSE NULL
      END,
      'qrAttachmentEnabled', spc."qrAttachmentEnabled",
      'qrImages', COALESCE(spc."qrImages", ARRAY[]::TEXT[]),
      'notifyNewReceipts', spc."notifyNewReceipts",
      'notifyBuyerRejection', spc."notifyBuyerRejection",
      'manualMethods', COALESCE((
        SELECT json_agg(
          json_build_object(
            'id', sm.id,
            'name', sm.name,
            'instructions', sm.instructions,
            'category', sm.category,
            'isActive', sm."isActive",
            'qrAttachmentEnabled', sm."qrAttachmentEnabled",
            'qrImages', COALESCE(sm."qrImages", ARRAY[]::TEXT[])
          ) ORDER BY sm."sortOrder" ASC, sm."createdAt" ASC
        )
        FROM store_manual_payment_methods sm
        WHERE sm."storeId" = s.id
      ), '[]'::json)
    )
    FROM store_payment_configs spc
    LEFT JOIN LATERAL (
      SELECT TRUE AS has_mp, cred."accountLabel", cred."connectedAt"
      FROM store_mercadopago_credentials cred
      WHERE cred."storeId" = s.id AND cred.status = 'active' AND cred."accessTokenEnc" <> ''
      LIMIT 1
    ) mpc ON TRUE
    WHERE spc."storeId" = s.id
    LIMIT 1
  ) AS "paymentConfig"
`;

const STORE_WORKSPACE_SQL = `
  (
    SELECT json_build_object(
      'id', u.id,
      'email', u.email,
      'fullName', u."fullName",
      'phone', u.phone
    )
    FROM users u
    WHERE u.id = s."userId"
    LIMIT 1
  ) AS "ownerUser",
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', sm.id,
        'userId', sm."userId",
        'grantedByUserId', sm."grantedByUserId",
        'name', sm.name,
        'email', sm.email,
        'phone', sm.phone,
        'userFullName', (
          SELECT mu."fullName"
          FROM users mu
          WHERE (sm."userId" IS NOT NULL AND mu.id = sm."userId")
             OR (sm."userId" IS NULL AND LOWER(mu.email) = LOWER(sm.email))
          LIMIT 1
        ),
        'userPhone', (
          SELECT mu.phone
          FROM users mu
          WHERE (sm."userId" IS NOT NULL AND mu.id = sm."userId")
             OR (sm."userId" IS NULL AND LOWER(mu.email) = LOWER(sm.email))
          LIMIT 1
        ),
        'role', sm.role,
        'status', sm.status,
        'isOwner', sm."isOwner",
        'invitedAt', to_char(sm."invitedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'acceptedAt', CASE WHEN sm."acceptedAt" IS NOT NULL THEN to_char(sm."acceptedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
        'createdAt', to_char(sm."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ORDER BY sm."isOwner" DESC, sm."createdAt" ASC
    )
    FROM store_members sm WHERE sm."storeId" = s.id
  ), '[]'::json) AS members,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', mn.id,
        'label', mn.label,
        'phone', mn.phone,
        'permissions', COALESCE(mn.permissions, ARRAY[]::TEXT[]),
        'active', mn.active,
        'createdAt', to_char(mn."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ORDER BY mn."createdAt" ASC
    )
    FROM store_maya_numbers mn WHERE mn."storeId" = s.id
  ), '[]'::json) AS "mayaNumbers",
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', bc.id,
        'brand', bc.brand,
        'last4', bc.last4,
        'expiry', bc.expiry,
        'holderName', bc."holderName",
        'isDefault', bc."isDefault",
        'createdAt', to_char(bc."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ORDER BY bc."isDefault" DESC, bc."createdAt" ASC
    )
    FROM store_billing_cards bc WHERE bc."storeId" = s.id
  ), '[]'::json) AS "billingCards",
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', ak.id,
        'name', ak.name,
        'prefix', ak.prefix,
        'secretPreview', ak."secretPreview",
        'keyType', ak."keyType"::text,
        'publicKey', CASE WHEN ak."keyType" = 'publishable' THEN ak."publicKey" ELSE NULL END,
        'allowedOrigins', CASE WHEN ak."keyType" = 'publishable' THEN COALESCE(ak."allowedOrigins", ARRAY[]::TEXT[]) ELSE ARRAY[]::TEXT[] END,
        'scope', ak.scope,
        'active', ak.active,
        'lastUsedAt', CASE WHEN ak."lastUsedAt" IS NOT NULL THEN to_char(ak."lastUsedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
        'createdAt', to_char(ak."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ORDER BY ak."createdAt" DESC
    )
    FROM store_api_keys ak WHERE ak."storeId" = s.id
  ), '[]'::json) AS "apiKeys",
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', si.id,
        'providerKey', si."providerKey",
        'isConnected', si."isConnected",
        'externalLabel', si."externalLabel",
        'configJson', si."configJson",
        'connectedAt', CASE WHEN si."connectedAt" IS NOT NULL THEN to_char(si."connectedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END
      ) ORDER BY si."createdAt" ASC
    )
    FROM store_integrations si
    WHERE si."storeId" = s.id
      AND si."providerKey" NOT LIKE '__module:%'
      AND LOWER(TRIM(si."providerKey")) NOT IN ('claude_mcp', 'claude-mcp', 'claude', 'chatgpt_mcp', 'chatgpt-mcp', 'chatgpt', 'shopify', 'mercadopago', 'woocommerce')
  ), '[]'::json) AS integrations
`;

const STORE_DOMAINS_SQL = `
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', sd.id,
        'tipo', sd.tipo,
        'hostname', sd.hostname,
        'estado', sd.estado,
        'canonicalRedirect', sd."canonicalRedirect"
      ) ORDER BY sd."creadoEn" DESC
    )
    FROM store_domains sd
    WHERE sd."storeId" = s.id
  ), '[]'::json) AS domains
`;

export const FULL_STORE_SUBQUERIES_SQL = `
  ${STORE_CORE_ROW_SQL},
  ${STORE_CATALOG_SQL},
  ${STORE_SCHEDULES_SQL},
  ${STORE_PROMOTIONS_SQL},
  ${STORE_BALANCE_SQL},
  ${STORE_ORDERS_SQL},
  ${STORE_VISITS_SQL},
  '[]'::json AS customers,
  ${STORE_SHIPPING_SQL},
  ${STORE_PAYMENT_SQL},
  ${STORE_WORKSPACE_SQL},
  ${STORE_DOMAINS_SQL}
`;

export const PUBLIC_STOREFRONT_SUBQUERIES_SQL = `
  (
    to_jsonb(s)
      - 'userId'
      - 'email'
      - 'balance'
      - 'personalPhone'
      - 'adminNotes'
      - 'lastPublishedAt'
      - 'lastSeenNewsAt'
      - 'isPersonalPhoneVerified'
      - 'isWhatsappVerified'
      - 'notifySoundEnabled'
      - 'notifyEmailNewOrder'
      - 'notifyEmailLowStock'
      - 'notifyEmailDailySummary'
      - 'notifyRecipientEmails'
      - 'metricsConfigJson'
      - 'webBuilderDraft'
    || jsonb_build_object(
      'businessCategoryName',
      (SELECT bc.name FROM business_categories bc WHERE bc.id = s."businessCategoryId" LIMIT 1)
    )
  ) AS store,
  CASE
    WHEN s."isDisabled" THEN '[]'::json
    ELSE COALESCE((
      SELECT json_agg(
        json_build_object(
          'id', pr.id,
          'storeId', pr."storeId",
          'categoryId', pr."categoryId",
          'categoryIds', COALESCE((
            SELECT json_agg(pc."categoryId" ORDER BY pc."sortOrder" ASC)
            FROM product_categories pc
            WHERE pc."productId" = pr.id
          ), '[]'::json),
          'categoryNames', COALESCE((
            SELECT json_agg(cat2.name ORDER BY pc."sortOrder" ASC)
            FROM product_categories pc
            JOIN categories cat2 ON cat2.id = pc."categoryId"
            WHERE pc."productId" = pr.id
          ), '[]'::json),
          'brandId', pr."brandId",
          'brandName', br.name,
          'name', pr.name,
          'price', pr.price,
          'categoryName', COALESCE(cat.name, 'General'),
          'description', pr.description,
          'images', pr.images,
          'productType', pr."productType",
          'isAvailable', pr."isAvailable",
          'hasStock', pr."hasStock",
          'stockQuantity', pr."stockQuantity",
          'manageStock', pr."manageStock",
          'previousPrice', pr."previousPrice",
          'isFeatured', pr."isFeatured",
          'badges', pr.badges,
          'isArchived', pr."isArchived",
          'weight', pr.weight,
          'depth', pr.depth,
          'height', pr.height,
          'width', pr.width,
          'sku', pr.sku,
          'barcode', pr.barcode,
          'wholesaleMinQuantity', pr."wholesaleMinQuantity",
          'wholesaleStepQuantity', pr."wholesaleStepQuantity",
          'wholesaleMinMessage', pr."wholesaleMinMessage",
          'wholesaleSumVariants', pr."wholesaleSumVariants",
          'wholesaleTiers', COALESCE((
            SELECT json_agg(row_to_json(pwt) ORDER BY pwt."minQuantity" ASC, pwt."sortOrder" ASC)
            FROM product_wholesale_tiers pwt
            WHERE pwt."productId" = pr.id
          ), '[]'::json),
          'createdAt', to_char(pr."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'sortOrder', pr."sortOrder",
          'variants', COALESCE((
            SELECT json_agg(
              json_build_object(
                'id', pv.id,
                'title', pv.title,
                'isRequired', pv."isRequired",
                'isCombinable', pv."isCombinable",
                'selectionType', pv."selectionType",
                'minSelections', pv."minSelections",
                'maxSelections', pv."maxSelections",
                'sortOrder', pv."sortOrder",
                'options', COALESCE((
                  SELECT json_agg(row_to_json(pvo) ORDER BY pvo."sortOrder" ASC)
                  FROM product_variant_options pvo
                  WHERE pvo."variantId" = pv.id
                ), '[]'::json)
              ) ORDER BY pv."sortOrder" ASC
            )
            FROM product_variants pv
            WHERE pv."productId" = pr.id
          ), '[]'::json),
          'skus', COALESCE((
            SELECT json_agg(
              json_build_object(
                'id', ps.id,
                'productId', ps."productId",
                'combinationKey', ps."combinationKey",
                'optionIds', ps."optionIds",
                'label', ps.label,
                'price', ps.price,
                'hasStock', ps."hasStock",
                'manageStock', ps."manageStock",
                'stockQuantity', ps."stockQuantity",
                'visible', ps.visible,
                'sku', ps.sku,
                'barcode', ps.barcode,
                'imageUrl', ps."imageUrl",
                'images', ps.images,
                'sortOrder', ps."sortOrder",
                'wholesaleTiers', COALESCE((
                  SELECT json_agg(row_to_json(pswt) ORDER BY pswt."minQuantity" ASC, pswt."sortOrder" ASC)
                  FROM product_sku_wholesale_tiers pswt
                  WHERE pswt."productSkuId" = ps.id
                ), '[]'::json)
              ) ORDER BY ps."sortOrder" ASC, ps.id ASC
            )
            FROM product_skus ps
            WHERE ps."productId" = pr.id
          ), '[]'::json)
        ) ORDER BY pr."sortOrder" ASC, pr."createdAt" ASC
      )
      FROM products pr
      LEFT JOIN categories cat ON cat.id = pr."categoryId"
      LEFT JOIN brands br ON br.id = pr."brandId"
      WHERE pr."storeId" = s.id
    ), '[]'::json)
  END AS products,
  CASE
    WHEN s."isDisabled" THEN '[]'::json
    ELSE COALESCE((SELECT json_agg(row_to_json(c) ORDER BY c."sortOrder" ASC) FROM categories c WHERE c."storeId" = s.id), '[]'::json)
  END AS categories,
  CASE
    WHEN s."isDisabled" THEN '[]'::json
    ELSE COALESCE((SELECT json_agg(row_to_json(b) ORDER BY b."sortOrder" ASC, b.name ASC) FROM brands b WHERE b."storeId" = s.id), '[]'::json)
  END AS brands,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', ds.id,
        'day', ds.day,
        'mode', ds.mode,
        'ranges', COALESCE((SELECT json_agg(row_to_json(tr)) FROM time_ranges tr WHERE tr."scheduleId" = ds.id), '[]'::json)
      )
      ORDER BY CASE ds.day
        WHEN 'Lunes' THEN 1
        WHEN 'Martes' THEN 2
        WHEN 'Miercoles' THEN 3
        WHEN 'Jueves' THEN 4
        WHEN 'Viernes' THEN 5
        WHEN 'Sabado' THEN 6
        WHEN 'Domingo' THEN 7
        ELSE 8
      END
    )
    FROM day_schedules ds WHERE ds."storeId" = s.id
  ), '[]'::json) AS schedules,
  CASE
    WHEN s."isDisabled" THEN '[]'::json
    ELSE COALESCE((
      SELECT json_agg(
        (to_jsonb(prmt) || jsonb_build_object(
          'normalizedProductIds', COALESCE((SELECT json_agg(pp."productId") FROM promotion_products pp WHERE pp."promotionId" = prmt.id AND pp."isExcluded" = false), '[]'::json),
          'normalizedExcludedProductIds', COALESCE((SELECT json_agg(pp."productId") FROM promotion_products pp WHERE pp."promotionId" = prmt.id AND pp."isExcluded" = true), '[]'::json),
          'normalizedCategoryNames', COALESCE((SELECT json_agg(cat.name) FROM promotion_categories pc JOIN categories cat ON cat.id = pc."categoryId" WHERE pc."promotionId" = prmt.id), '[]'::json)
        ))
        ORDER BY prmt."createdAt" DESC
      )
      FROM promotions prmt
      WHERE prmt."storeId" = s.id
        AND prmt."isActive" IS DISTINCT FROM false
    ), '[]'::json)
  END AS promotions,
  (
    SELECT json_build_object(
      'id', sub.id,
      'storeId', sub."storeId",
      'planName', 'PLAN_' || UPPER(COALESCE(p."planKey", 'gratuito')),
      'billingCycle', sub."billingCycle"::text,
      'planExpiryDate', CASE WHEN LOWER(COALESCE(p."planKey", 'gratuito')) = 'gratuito' OR sub."planExpiryDate" IS NULL THEN NULL ELSE to_char(sub."planExpiryDate" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END,
      'planIsActive', sub."planIsActive",
      'isCancelled', sub."isCancelled",
      'productLimit', p."productLimit",
      'planConfigId', COALESCE(p.id, sub."planConfigId"),
      'planConfigName', p.name,
      'planKey', p."planKey",
      'paymentProvider', COALESCE(sub."paymentProvider", CASE WHEN LOWER(COALESCE(p."planKey", 'gratuito')) = 'gratuito' THEN 'free' ELSE 'balance' END),
      'mpPreapprovalId', sub."mpPreapprovalId",
      'mpStatus', sub."mpStatus",
      'mpNextPaymentDate', CASE WHEN sub."mpNextPaymentDate" IS NOT NULL THEN to_char(sub."mpNextPaymentDate" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
      'autoRenew', COALESCE(sub."autoRenew", false),
      'lastPaymentAt', CASE WHEN sub."lastPaymentAt" IS NOT NULL THEN to_char(sub."lastPaymentAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END
    )
    FROM subscriptions sub
    LEFT JOIN plans p ON p.id = sub."planConfigId"
    WHERE sub."storeId" = s.id
    LIMIT 1
  ) AS subscription,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', sz.id,
        'name', sz.name,
        'isActive', sz."isActive",
        'regions', COALESCE(sz.regions, ARRAY[]::TEXT[]),
        'deliveryTypes', COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', sdt.id,
              'template', sdt.template::text,
              'customName', CASE
                WHEN sdt."customName" IS NOT NULL AND BTRIM(sdt."customName") <> '' THEN sdt."customName"
                WHEN sdt.template::text = 'olva' THEN 'Olva Courier'
                WHEN sdt.template::text = 'shalom' THEN 'Shalom'
                ELSE sdt."customName"
              END,
              'isReady', sdt."isReady",
              'costMode', sdt."costMode"::text,
              'fixedCost', sdt."fixedCost",
              'minCost', sdt."minCost",
              'maxCost', sdt."maxCost",
              'freeShippingFrom', sdt."freeShippingFrom",
              'carrierReference', sdt."carrierReference",
              'deliveryDaysMode', sdt."deliveryDaysMode",
              'otherSchedulesNote', sdt."otherSchedulesNote",
              'pickupPointName', sdt."pickupPointName",
              'pickupAddress', sdt."pickupAddress",
              'pickupMapsUrl', sdt."pickupMapsUrl",
              'pickupReadyValue', sdt."pickupReadyValue",
              'pickupReadyUnit', sdt."pickupReadyUnit",
              'pickupCutoffTime', sdt."pickupCutoffTime",
              'pickupPromiseText', sdt."pickupPromiseText",
              'pickupPromiseAuto', sdt."pickupPromiseAuto",
              'paymentAhead', sdt."paymentAhead",
              'paymentOnDelivery', sdt."paymentOnDelivery",
              'allowPartialPayments', sdt."allowPartialPayments",
              'partialPaymentUnit', sdt."partialPaymentUnit",
              'partialPaymentMin', sdt."partialPaymentMin",
              'requiredFields', COALESCE(sdt."requiredFields", ARRAY[]::TEXT[]),
              'customGuideField', sdt."customGuideField",
              'additionalRules', sdt."additionalRules",
              'deliverySchedules', CASE
                WHEN sdt.template::text = 'recojo_tienda' THEN '[]'::json
                ELSE COALESCE((
                  SELECT json_agg(
                    json_build_object(
                      'id', sp.id,
                      'from', sp."from",
                      'to', sp."to",
                      'promise', sp.promise
                    ) ORDER BY sp."sortOrder" ASC
                  )
                  FROM shipping_schedule_promises sp
                  WHERE sp."deliveryTypeId" = sdt.id
                ), '[]'::json)
              END,
              'pickupHours', COALESCE((
                SELECT json_agg(
                  json_build_object(
                    'day', spds.day,
                    'isOpen', spds."isOpen",
                    'slots', COALESCE((
                      SELECT json_agg(
                        json_build_object(
                          'open', spts.open,
                          'close', spts.close
                        ) ORDER BY spts."sortOrder" ASC
                      )
                      FROM shipping_pickup_time_slots spts
                      WHERE spts."pickupDayId" = spds.id
                    ), '[]'::json)
                  ) ORDER BY spds."sortOrder" ASC
                )
                FROM shipping_pickup_day_schedules spds
                WHERE spds."deliveryTypeId" = sdt.id
              ), '[]'::json)
            ) ORDER BY sdt."sortOrder" ASC, sdt."createdAt" ASC
          )
          FROM shipping_delivery_types sdt
          WHERE sdt."zoneId" = sz.id
        ), '[]'::json)
      ) ORDER BY sz."sortOrder" ASC, sz."createdAt" ASC
    )
    FROM shipping_zones sz
    WHERE sz."storeId" = s.id
      AND sz."isActive" IS DISTINCT FROM false
  ), '[]'::json) AS "shippingZones",
  (
    SELECT json_build_object(
      'onlinePaymentEnabled', CASE WHEN COALESCE(mpc.has_mp, FALSE) THEN spc."onlinePaymentEnabled" ELSE FALSE END,
      'mercadoPagoConnected', COALESCE(mpc.has_mp, FALSE),
      'qrAttachmentEnabled', COALESCE(spc."qrAttachmentEnabled", FALSE),
      'qrImages', COALESCE(spc."qrImages", ARRAY[]::TEXT[]),
      'manualMethods', COALESCE((
        SELECT json_agg(
          json_build_object(
            'id', sm.id,
            'name', sm.name,
            'instructions', sm.instructions,
            'category', sm.category,
            'isActive', sm."isActive",
            'qrAttachmentEnabled', COALESCE(sm."qrAttachmentEnabled", FALSE),
            'qrImages', COALESCE(sm."qrImages", ARRAY[]::TEXT[])
          ) ORDER BY sm."sortOrder" ASC, sm."createdAt" ASC
        )
        FROM store_manual_payment_methods sm
        WHERE sm."storeId" = s.id
          AND sm."isActive" IS DISTINCT FROM false
      ), '[]'::json)
    )
    FROM store_payment_configs spc
    LEFT JOIN LATERAL (
      SELECT TRUE AS has_mp
      FROM store_mercadopago_credentials cred
      WHERE cred."storeId" = s.id AND cred.status = 'active' AND cred."accessTokenEnc" <> ''
      LIMIT 1
    ) mpc ON TRUE
    WHERE spc."storeId" = s.id
    LIMIT 1
  ) AS "paymentConfig"
`;

export async function findStoreSummaryBySlugOrId(prisma: PrismaClient, cleanSlug: string) {
  return measureDb('storeSettingsRepo.findStoreSummaryBySlugOrId', async () => {
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        username: string;
        userId: string;
        isDisabled: boolean;
        disabledReason: string | null;
        suspensionReason: string | null;
      }>
    >(
      `SELECT
         s.id,
         s.username,
         s."userId",
         s."isDisabled",
         s."disabledReason",
         s."suspensionReason"::text AS "suspensionReason"
       FROM stores s
       WHERE s."deletedAt" IS NULL
         AND (s.username = $1 OR s.id = $1)
       ORDER BY (s.username = $1) DESC
       LIMIT 1`,
      cleanSlug
    );
    return rows?.[0] || null;
  });
}

export async function findActiveBusinessCategories(prisma: PrismaClient) {
  return measureDb('storeSettingsRepo.findActiveBusinessCategories', () =>
    prisma.businessCategory.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    })
  );
}

export async function findBusinessCategoryIdByName(
  prisma: PrismaClient,
  categoryName: string
): Promise<string | null> {
  const clean = String(categoryName || '').trim();
  if (!clean) return null;
  const row = await measureDb('storeSettingsRepo.findBusinessCategoryIdByName', () =>
    prisma.businessCategory
      .findFirst({
        where: { name: { equals: clean, mode: 'insensitive' } },
        select: { id: true },
      })
      .catch(() => null)
  );
  return row?.id || null;
}

export async function findFullStoreBySlugRaw(prisma: PrismaClient, cleanSlug: string) {
  return measureDb('storeSettingsRepo.findFullStoreBySlugRaw', async () => {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT ${FULL_STORE_SUBQUERIES_SQL}
       FROM (
         SELECT *
         FROM stores
         WHERE username = $1 OR id = $1
         ORDER BY (username = $1) DESC
         LIMIT 1
       ) s`,
      cleanSlug
    );
    return rows?.[0] || null;
  });
}

export async function findStoreSectionsBySlugRaw(
  prisma: PrismaClient,
  cleanSlug: string,
  sections: StoreSectionKey[]
) {
  const set = new Set<StoreSectionKey>(sections);
  const selectParts: string[] = [
    `s.id AS _store_id`,
    `s.username AS _store_username`,
    `s."userId" AS _store_user_id`,
    `s."businessName" AS _store_business_name`,
    `s.email AS _store_email`,
    `s."personalPhone" AS _store_personal_phone`,
    `s."whatsappNumber" AS _store_whatsapp_number`,
    `s.balance AS _store_balance`,
    `s."isDisabled" AS _store_is_disabled`,
    `s."disabledReason" AS _store_disabled_reason`,
    `s."suspensionReason" AS _store_suspension_reason`,
  ];

  if (set.has('core') || set.has('settings')) {
    selectParts.push(STORE_CORE_ROW_SQL);
    selectParts.push(STORE_DOMAINS_SQL);
  }
  if (set.has('catalog')) {
    selectParts.push(STORE_CATALOG_SQL);
  }
  if (set.has('settings')) {
    selectParts.push(STORE_SCHEDULES_SQL);
  }
  if (set.has('promotions')) {
    selectParts.push(STORE_PROMOTIONS_SQL);
  }
  if (set.has('balance')) {
    selectParts.push(STORE_BALANCE_SQL);
  }
  if (set.has('orders')) {
    selectParts.push(STORE_ORDERS_SQL);
  }
  if (set.has('visits')) {
    selectParts.push(STORE_VISITS_SQL);
  }
  if (set.has('shipping')) {
    selectParts.push(STORE_SHIPPING_SQL);
  }
  if (set.has('payment')) {
    selectParts.push(STORE_PAYMENT_SQL);
  }
  if (set.has('workspace')) {
    selectParts.push(STORE_WORKSPACE_SQL);
  }

  return measureDb(`storeSettingsRepo.findStoreSections(${sections.join(',')})`, async () => {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT ${selectParts.join(',\n')}
       FROM (
         SELECT *
         FROM stores
         WHERE username = $1 OR id = $1
         ORDER BY (username = $1) DESC
         LIMIT 1
       ) s`,
      cleanSlug
    );
    return rows?.[0] || null;
  });
}

export async function findPublicStorefrontBySlugRaw(prisma: PrismaClient, cleanSlug: string) {
  return measureDb('storeSettingsRepo.findPublicStorefrontBySlugRaw', async () => {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT ${PUBLIC_STOREFRONT_SUBQUERIES_SQL}
       FROM (
         SELECT *
         FROM stores
         WHERE "deletedAt" IS NULL
           AND (username = $1 OR id = $1)
         ORDER BY (username = $1) DESC
         LIMIT 1
       ) s`,
      cleanSlug
    );
    return rows?.[0] || null;
  });
}

export async function findPublicStorefrontBySlugPrismaFallback(
  prisma: PrismaClient,
  cleanSlug: string
) {
  return prisma.store.findFirst({
    where: {
      deletedAt: null,
      OR: [{ username: cleanSlug }, { id: cleanSlug }],
    },
    include: {
      products: {
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: {
          category: { select: { name: true } },
          brand: { select: { id: true, name: true, imageUrl: true } },
          productCategories: {
            orderBy: { sortOrder: 'asc' },
            include: { category: { select: { id: true, name: true, parentId: true } } },
          },
          variants: {
            orderBy: { sortOrder: 'asc' },
            include: { options: { orderBy: { sortOrder: 'asc' } } },
          },
          skus: {
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            include: {
              wholesaleTiers: {
                orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
              },
            },
          },
          wholesaleTiers: {
            orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
          },
        },
      },
      categories: { orderBy: { sortOrder: 'asc' } },
      brands: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
      schedules: { include: { ranges: true } },
      promotions: {
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
        include: {
          promotionProducts: { select: { productId: true, isExcluded: true } },
          promotionCategories: { include: { category: { select: { name: true } } } },
        },
      },
      subscription: { include: { planConfig: true } },
      shippingZones: {
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: {
          deliveryTypes: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            include: {
              deliverySchedules: { orderBy: { sortOrder: 'asc' } },
              pickupHours: {
                orderBy: { sortOrder: 'asc' },
                include: { slots: { orderBy: { sortOrder: 'asc' } } },
              },
            },
          },
        },
      },
      paymentConfig: {
        include: {
          manualMethods: {
            where: { isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
        },
      },
      mercadoPagoCredential: {
        select: {
          status: true,
        },
      },
    },
  });
}

export async function findFullStoreBySlugPrismaFallback(prisma: PrismaClient, cleanSlug: string) {
  return prisma.store.findFirst({
    where: {
      OR: [{ username: cleanSlug }, { id: cleanSlug }],
    },
    include: {
      products: {
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: {
          category: { select: { name: true } },
          brand: { select: { id: true, name: true, imageUrl: true } },
          productCategories: {
            orderBy: { sortOrder: 'asc' },
            include: { category: { select: { id: true, name: true, parentId: true } } },
          },
          variants: {
            orderBy: { sortOrder: 'asc' },
            include: { options: { orderBy: { sortOrder: 'asc' } } },
          },
          skus: {
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            include: {
              wholesaleTiers: {
                orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
              },
            },
          },
          wholesaleTiers: {
            orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
          },
        },
      },
      categories: { orderBy: { sortOrder: 'asc' } },
      brands: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
      schedules: { include: { ranges: true } },
      promotions: {
        orderBy: { createdAt: 'desc' },
        include: {
          promotionProducts: { select: { productId: true, isExcluded: true } },
          promotionCategories: { include: { category: { select: { name: true } } } },
        },
      },
      subscription: { include: { planConfig: true } },
      transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
      orders: {
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          items: true,
          onlinePayments: {
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              provider: true,
              mpOrderId: true,
              checkoutUrl: true,
              providerPaymentId: true,
              status: true,
              amount: true,
              statusDetail: true,
              paidAt: true,
              createdAt: true,
              updatedAt: true,
            },
          },
        },
      },
      visits: {
        where: { visitedAt: { gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } },
        orderBy: { visitedAt: 'desc' },
        select: { id: true, visitedAt: true },
      },
      shippingZones: {
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: {
          deliveryTypes: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            include: {
              deliverySchedules: { orderBy: { sortOrder: 'asc' } },
              pickupHours: {
                orderBy: { sortOrder: 'asc' },
                include: { slots: { orderBy: { sortOrder: 'asc' } } },
              },
            },
          },
        },
      },
      paymentConfig: {
        include: {
          manualMethods: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        },
      },
      mercadoPagoCredential: {
        select: {
          status: true,
          accountLabel: true,
          connectedAt: true,
        },
      },
      user: { select: { id: true, email: true, fullName: true, phone: true } },
      members: {
        orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
        include: { user: { select: { id: true, email: true, fullName: true, phone: true } } },
      },
      mayaNumbers: { orderBy: { createdAt: 'asc' } },
      billingCards: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
      domains: {
        orderBy: { creadoEn: 'desc' },
        select: {
          id: true,
          tipo: true,
          hostname: true,
          estado: true,
          canonicalRedirect: true,
        },
      },
      apiKeys: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          prefix: true,
          secretPreview: true,
          keyType: true,
          publicKey: true,
          allowedOrigins: true,
          scope: true,
          active: true,
          lastUsedAt: true,
          createdAt: true,
        },
      },
      integrations: {
        where: {
          NOT: REMOVED_INTEGRATION_PROVIDER_KEYS.map((key) => ({
            providerKey: { equals: key, mode: 'insensitive' as const },
          })),
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });
}

export async function findStoreSectionsBySlugPrismaFallback(
  prisma: PrismaClient,
  cleanSlug: string,
  sections: StoreSectionKey[]
): Promise<any> {
  const set = new Set<StoreSectionKey>(sections);
  const include: Record<string, any> = {};

  if (set.has('core') || set.has('settings')) {
    include.subscription = { include: { planConfig: true } };
    include.domains = {
      orderBy: { creadoEn: 'desc' },
      select: {
        id: true,
        tipo: true,
        hostname: true,
        estado: true,
        canonicalRedirect: true,
      },
    };
  }
  if (set.has('catalog')) {
    include.products = {
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        category: { select: { name: true } },
        brand: { select: { id: true, name: true, imageUrl: true } },
        productCategories: {
          orderBy: { sortOrder: 'asc' },
          include: { category: { select: { id: true, name: true, parentId: true } } },
        },
        variants: {
          orderBy: { sortOrder: 'asc' },
          include: { options: { orderBy: { sortOrder: 'asc' } } },
        },
        skus: {
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          include: {
            wholesaleTiers: {
              orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
            },
          },
        },
        wholesaleTiers: {
          orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
        },
      },
    };
    include.categories = { orderBy: { sortOrder: 'asc' } };
    include.brands = { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] };
  }
  if (set.has('settings')) {
    include.schedules = { include: { ranges: true } };
  }
  if (set.has('promotions')) {
    include.promotions = {
      orderBy: { createdAt: 'desc' },
      include: {
        promotionProducts: { select: { productId: true, isExcluded: true } },
        promotionCategories: { include: { category: { select: { name: true } } } },
      },
    };
  }
  if (set.has('balance')) {
    include.transactions = { orderBy: { createdAt: 'desc' }, take: 50 };
  }
  if (set.has('orders')) {
    include.orders = {
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        items: true,
        onlinePayments: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            provider: true,
            mpOrderId: true,
            checkoutUrl: true,
            providerPaymentId: true,
            status: true,
            amount: true,
            statusDetail: true,
            paidAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    };
  }
  if (set.has('visits')) {
    include.visits = {
      where: { visitedAt: { gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } },
      orderBy: { visitedAt: 'desc' },
      select: { id: true, visitedAt: true },
    };
  }
  if (set.has('shipping')) {
    include.shippingZones = {
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        deliveryTypes: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            deliverySchedules: { orderBy: { sortOrder: 'asc' } },
            pickupHours: {
              orderBy: { sortOrder: 'asc' },
              include: { slots: { orderBy: { sortOrder: 'asc' } } },
            },
          },
        },
      },
    };
  }
  if (set.has('payment')) {
    include.paymentConfig = {
      include: {
        manualMethods: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
      },
    };
    include.mercadoPagoCredential = {
      select: {
        status: true,
        accountLabel: true,
        connectedAt: true,
      },
    };
  }
  if (set.has('workspace')) {
    include.user = { select: { id: true, email: true, fullName: true, phone: true } };
    include.members = {
      orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
      include: { user: { select: { id: true, email: true, fullName: true, phone: true } } },
    };
    include.mayaNumbers = { orderBy: { createdAt: 'asc' } };
    include.billingCards = { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] };
    include.apiKeys = {
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        prefix: true,
        secretPreview: true,
        keyType: true,
        publicKey: true,
        allowedOrigins: true,
        scope: true,
        active: true,
        lastUsedAt: true,
        createdAt: true,
      },
    };
    include.integrations = {
      where: {
        NOT: REMOVED_INTEGRATION_PROVIDER_KEYS.map((key) => ({
          providerKey: { equals: key, mode: 'insensitive' as const },
        })),
      },
      orderBy: { createdAt: 'asc' },
    };
  }

  return prisma.store.findFirst({
    where: {
      OR: [{ username: cleanSlug }, { id: cleanSlug }],
    },
    ...(Object.keys(include).length > 0 ? { include } : {}),
  });
}

export async function findFullStoreByOwnerRaw(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  extraUserId?: string
) {
  return measureDb('storeSettingsRepo.findFullStoreByOwnerRaw', async () => {
    if (userId) {
      const byUserId = await prisma.$queryRawUnsafe<any[]>(
        `SELECT ${FULL_STORE_SUBQUERIES_SQL}
         FROM stores s
         WHERE s."userId" = $1
         LIMIT 1`,
        userId
      );
      if (byUserId?.[0]) return byUserId[0];
    }

    if (extraUserId && extraUserId !== userId) {
      const byExtra = await prisma.$queryRawUnsafe<any[]>(
        `SELECT ${FULL_STORE_SUBQUERIES_SQL}
         FROM stores s
         WHERE s."userId" = $1
         LIMIT 1`,
        extraUserId
      );
      if (byExtra?.[0]) return byExtra[0];
    }

    const normalizedEmail = (cleanEmail || '').trim().toLowerCase();
    if (normalizedEmail) {
      const byEmail = await prisma.$queryRawUnsafe<any[]>(
        `SELECT ${FULL_STORE_SUBQUERIES_SQL}
         FROM stores s
         WHERE s."emailNormalized" = $1
         LIMIT 1`,
        normalizedEmail
      );
      if (byEmail?.[0]) return byEmail[0];
    }

    return null;
  });
}

export async function findStoreMediaUrlsById(prisma: PrismaClient, storeId: string) {
  return measureDb('storeSettingsRepo.findStoreMediaUrlsById', () =>
    prisma.store.findUnique({
      where: { id: storeId },
      select: { logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
    })
  );
}

export async function updateStoreSettingsRecord(
  prisma: PrismaClient | Prisma.TransactionClient,
  storeId: string,
  storeUpdateData: any,
  targetUsername: string
) {
  return measureDb('storeSettingsRepo.updateStoreSettingsRecord', () =>
    prisma.store
      .update({
        where: { id: storeId },
        data: storeUpdateData,
      })
      .catch((e: any) => {
        if (e?.code === 'P2002') {
          const dupErr: any = new Error(
            `El nombre de usuario "${targetUsername}" ya está en uso por otra tienda.`
          );
          dupErr.statusCode = 409;
          throw dupErr;
        }
        throw e;
      })
  );
}

export async function findStoreProfileSummaryById(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: {
      id: true,
      username: true,
      businessName: true,
      description: true,
      category: true,
      country: true,
      whatsappNumber: true,
      email: true,
      address: true,
      highlightMessage: true,
      primaryColor: true,
      isDarkMode: true,
      hideDecimals: true,
      isDisabled: true,
      disabledReason: true,
      suspensionReason: true,
      hasBusinessHours: true,
      businessHoursTimezone: true,
      minOrderGeneral: true,
      minOrderPickup: true,
      minOrderDelivery: true,
    },
  });
}

export async function markStoreNewsSeenInRepo(
  prisma: PrismaClient,
  storeId: string,
  seenAt: Date
) {
  return prisma.store.update({
    where: { id: storeId },
    data: { lastSeenNewsAt: seenAt },
    select: { id: true, lastSeenNewsAt: true },
  });
}

const workspaceWriteQueueByStoreId = new Map<string, Promise<unknown>>();

function enqueueStoreWorkspaceWrite<T>(storeId: string, task: () => Promise<T>): Promise<T> {
  const previous = workspaceWriteQueueByStoreId.get(storeId) || Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const cleanup = next.finally(() => {
    if (workspaceWriteQueueByStoreId.get(storeId) === cleanup) {
      workspaceWriteQueueByStoreId.delete(storeId);
    }
  });
  workspaceWriteQueueByStoreId.set(storeId, cleanup);
  return next;
}

export async function saveWorkspaceSettingsInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    actorUserId?: string | null;
    storePatch: Record<string, any>;
    members?: Array<{
      id?: string;
      name: string;
      email: string;
      phone: string;
      role: string;
      status: string;
      isOwner: boolean;
      invitedAt?: Date;
    }>;
    mayaNumbers?: Array<{
      id?: string;
      label: string;
      phone: string;
      permissions: string[];
      active: boolean;
    }>;
    billingCards?: Array<{
      id?: string;
      brand: string;
      last4: string;
      expiry: string;
      holderName: string;
      isDefault: boolean;
    }>;
    apiKeys?: Array<{
      id?: string;
      name: string;
      prefix: string;
      secretPreview: string;
      keyHash: string;
      keyType?: 'secret' | 'publishable';
      publicKey?: string | null;
      allowedOrigins?: string[];
      scope: string;
      active: boolean;
      lastUsedAt?: Date | null;
    }>;
    integrations?: Array<{
      id?: string;
      providerKey: string;
      isConnected: boolean;
      externalLabel?: string | null;
      configJson?: any;
      connectedAt?: Date | null;
    }>;
  }
): Promise<{ affectedUserIds: string[]; affectedEmails: string[] }> {
  return enqueueStoreWorkspaceWrite(params.storeId, async () => {
    const storeOwner =
      params.members !== undefined
        ? await prisma.store.findUnique({
            where: { id: params.storeId },
            select: {
              userId: true,
              emailNormalized: true,
              email: true,
              businessName: true,
              personalPhone: true,
              whatsappNumber: true,
              user: {
                select: {
                  id: true,
                  email: true,
                  fullName: true,
                  phone: true,
                },
              },
            },
          })
        : null;

    const precomputedEmails = new Set<string>();
    if (params.members !== undefined) {
      for (const raw of params.members) {
        const cleanEmail = String(raw.email || '').trim().toLowerCase();
        if (cleanEmail) precomputedEmails.add(cleanEmail);
      }
      const ownerMail = (
        storeOwner?.user?.email ||
        storeOwner?.emailNormalized ||
        storeOwner?.email ||
        ''
      )
        .trim()
        .toLowerCase();
      if (ownerMail) precomputedEmails.add(ownerMail);
    }

    const matchedUsers =
      params.members !== undefined && precomputedEmails.size > 0
        ? await prisma.user.findMany({
            where: {
              OR: Array.from(precomputedEmails).map((e) => ({
                email: { equals: e, mode: 'insensitive' as const },
              })),
            },
            select: { id: true, email: true },
          })
        : [];
    const userIdByEmail = new Map(
      matchedUsers.map((u) => [u.email.trim().toLowerCase(), u.id])
    );

    const runTransaction = () =>
      prisma.$transaction(
        async (tx) => {
          const affectedUserIds = new Set<string>();
          const affectedEmails = new Set<string>();

          const hasStorePatch = Object.keys(params.storePatch).length > 0;
          const [existingMembers, existingKeys] = await Promise.all([
            params.members !== undefined
              ? tx.storeMember.findMany({
                  where: { storeId: params.storeId },
                  select: {
                    id: true,
                    email: true,
                    name: true,
                    phone: true,
                    userId: true,
                    grantedByUserId: true,
                    invitedAt: true,
                    acceptedAt: true,
                    isOwner: true,
                  },
                })
              : Promise.resolve([]),
            params.apiKeys !== undefined
              ? tx.storeApiKey.findMany({
                  where: { storeId: params.storeId },
                  select: {
                    id: true,
                    keyHash: true,
                    keyType: true,
                    publicKey: true,
                    allowedOrigins: true,
                  },
                })
              : Promise.resolve([]),
            hasStorePatch
              ? tx.store.update({
                  where: { id: params.storeId },
                  data: params.storePatch,
                })
              : Promise.resolve(null),
          ]);

          if (params.members !== undefined) {

      const realOwnerEmail = (
        storeOwner?.user?.email ||
        storeOwner?.emailNormalized ||
        storeOwner?.email ||
        ''
      )
        .trim()
        .toLowerCase();
      const realOwnerFullName = (storeOwner?.user?.fullName || '').trim();
      const realOwnerDisplayName =
        realOwnerFullName ||
        (storeOwner?.businessName || '').trim() ||
        (realOwnerEmail ? realOwnerEmail.split('@')[0] : 'Propietario');
      const realOwnerPhone = (
        storeOwner?.user?.phone ||
        storeOwner?.personalPhone ||
        storeOwner?.whatsappNumber ||
        ''
      ).trim();

      const isPlaceholderDemoEmail = (email: string) =>
        email === 'contacto@lidini.com' &&
        Boolean(realOwnerEmail) &&
        realOwnerEmail !== 'contacto@lidini.com';

      const isGenericOwnerLabel = (label: string) => {
        const low = label.trim().toLowerCase();
        return !low || low === 'mi tienda' || low === 'administrador' || low === 'propietario';
      };

      const existingByEmail = new Map<string, (typeof existingMembers)[number]>();
      for (const em of existingMembers) {
        const cleanEmail = em.email.trim().toLowerCase();
        existingByEmail.set(cleanEmail, em);
        affectedEmails.add(cleanEmail);
        if (em.userId) affectedUserIds.add(em.userId);
      }

      const uniqueNormalizedMembers = new Map<
        string,
        {
          id?: string;
          name: string;
          email: string;
          phone: string;
          role: 'Admin' | 'Usuario';
          status: 'active' | 'pending';
          isOwner: boolean;
          invitedAt?: Date;
        }
      >();

      for (const raw of params.members) {
        if (uniqueNormalizedMembers.size >= 15) break;
        const cleanEmail = String(raw.email || '').trim().toLowerCase();
        if (!cleanEmail || isPlaceholderDemoEmail(cleanEmail)) continue;
        affectedEmails.add(cleanEmail);
        const isActualOwner = Boolean(realOwnerEmail && realOwnerEmail === cleanEmail);
        const normalizedRole: 'Admin' | 'Usuario' = isActualOwner
          ? 'Admin'
          : String(raw.role || '').trim().toLowerCase() === 'admin'
            ? 'Admin'
            : 'Usuario';
        const normalizedStatus: 'active' | 'pending' = isActualOwner
          ? 'active'
          : String(raw.status || '').trim().toLowerCase() === 'pending'
            ? 'pending'
            : 'active';
        const rawName = String(raw.name || '').trim();
        const normalizedName = isActualOwner
          ? realOwnerFullName || (isGenericOwnerLabel(rawName) ? realOwnerDisplayName : rawName)
          : rawName || cleanEmail.split('@')[0];
        const normalizedPhone =
          String(raw.phone || '').trim() || (isActualOwner ? realOwnerPhone : '');
        uniqueNormalizedMembers.set(cleanEmail, {
          id: raw.id && raw.id !== 'owner-1' && !raw.id.startsWith('owner-') ? raw.id : undefined,
          name: normalizedName,
          email: cleanEmail,
          phone: normalizedPhone,
          role: normalizedRole,
          status: normalizedStatus,
          isOwner: isActualOwner,
          invitedAt: raw.invitedAt,
        });
      }

      // Always preserve the true store owner row and never allow it to be dropped
      if (realOwnerEmail) {
        affectedEmails.add(realOwnerEmail);
        if (!uniqueNormalizedMembers.has(realOwnerEmail)) {
          const prevOwner = existingByEmail.get(realOwnerEmail);
          uniqueNormalizedMembers.set(realOwnerEmail, {
            id: prevOwner?.id && prevOwner.id !== 'owner-1' ? prevOwner.id : undefined,
            name:
              realOwnerFullName ||
              (prevOwner?.name && !isGenericOwnerLabel(prevOwner.name)
                ? prevOwner.name.trim()
                : realOwnerDisplayName),
            email: realOwnerEmail,
            phone: (prevOwner?.phone || realOwnerPhone || '').trim(),
            role: 'Admin',
            status: 'active',
            isOwner: true,
            invitedAt: prevOwner?.invitedAt || undefined,
          });
        }
      }

      await tx.storeMember.deleteMany({ where: { storeId: params.storeId } });

      if (uniqueNormalizedMembers.size > 0) {
        const rowsToCreate = Array.from(uniqueNormalizedMembers.values()).map((m) => {
          const prev = existingByEmail.get(m.email);
          const resolvedUserId =
            prev?.userId ||
            (m.isOwner ? storeOwner?.userId : null) ||
            userIdByEmail.get(m.email) ||
            null;
          if (resolvedUserId) affectedUserIds.add(resolvedUserId);

          const resolvedAcceptedAt =
            m.status === 'active' ? prev?.acceptedAt || new Date() : null;
          const preservedId =
            m.id && m.id !== 'owner-1'
              ? m.id
              : prev?.id && prev.id !== 'owner-1'
                ? prev.id
                : undefined;

          return {
            ...(preservedId ? { id: preservedId } : {}),
            storeId: params.storeId,
            userId: resolvedUserId,
            grantedByUserId:
              prev?.grantedByUserId || (!m.isOwner && params.actorUserId ? params.actorUserId : null),
            name: m.name,
            email: m.email,
            phone: m.phone,
            role: m.role,
            status: m.status,
            isOwner: m.isOwner,
            invitedAt: m.invitedAt || prev?.invitedAt || new Date(),
            acceptedAt: resolvedAcceptedAt,
          };
        });

        await tx.storeMember.createMany({ data: rowsToCreate });
      }
    }

    if (params.mayaNumbers !== undefined) {
      await tx.storeMayaNumber.deleteMany({ where: { storeId: params.storeId } });
      if (params.mayaNumbers.length > 0) {
        await tx.storeMayaNumber.createMany({
          data: params.mayaNumbers.map((mn) => ({
            ...(mn.id ? { id: mn.id } : {}),
            storeId: params.storeId,
            label: mn.label,
            phone: mn.phone,
            permissions: mn.permissions,
            active: mn.active,
          })),
        });
      }
    }

    if (params.billingCards !== undefined) {
      await tx.storeBillingCard.deleteMany({ where: { storeId: params.storeId } });
      if (params.billingCards.length > 0) {
        await tx.storeBillingCard.createMany({
          data: params.billingCards.map((bc) => ({
            ...(bc.id ? { id: bc.id } : {}),
            storeId: params.storeId,
            brand: bc.brand,
            last4: bc.last4,
            expiry: bc.expiry,
            holderName: bc.holderName,
            isDefault: bc.isDefault,
          })),
        });
      }
    }

    if (params.apiKeys !== undefined) {
      const existingById = new Map(existingKeys.map((k) => [k.id, k]));
      await tx.storeApiKey.deleteMany({ where: { storeId: params.storeId } });
      if (params.apiKeys.length > 0) {
        const toInsert = params.apiKeys
          .map((ak) => {
            const prev = ak.id ? existingById.get(ak.id) : undefined;
            const resolvedHash = ak.keyHash || prev?.keyHash || '';
            if (!resolvedHash && !ak.secretPreview) return null;
            const resolvedKeyType: 'secret' | 'publishable' =
              ak.keyType === 'publishable' ||
              prev?.keyType === 'publishable' ||
              String(ak.prefix || '').startsWith('pk_live_')
                ? 'publishable'
                : 'secret';
            const resolvedPublicKey =
              resolvedKeyType === 'publishable'
                ? ak.publicKey ?? prev?.publicKey ?? null
                : null;
            const resolvedAllowedOrigins =
              resolvedKeyType === 'publishable'
                ? ak.allowedOrigins !== undefined
                  ? ak.allowedOrigins
                  : prev?.allowedOrigins || []
                : [];
            return {
              ...(ak.id ? { id: ak.id } : {}),
              storeId: params.storeId,
              name: ak.name,
              prefix: ak.prefix,
              secretPreview: ak.secretPreview,
              keyHash: resolvedHash,
              keyType: resolvedKeyType,
              publicKey: resolvedPublicKey,
              allowedOrigins: resolvedAllowedOrigins,
              scope: ak.scope,
              active: ak.active,
              lastUsedAt: ak.lastUsedAt ?? null,
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));
        if (toInsert.length > 0) {
          await tx.storeApiKey.createMany({ data: toInsert });
        }
      }
    }

    if (params.integrations !== undefined) {
      await tx.storeIntegration.deleteMany({
        where: {
          storeId: params.storeId,
          AND: [
            { providerKey: { not: { startsWith: '__module:' } } },
            { providerKey: { not: 'webhook_automation' } },
          ],
        },
      });
      const activeIntegrations = params.integrations.filter((si) => {
        const key = String(si.providerKey || '').trim().toLowerCase();
        return (
          Boolean(key) &&
          !key.startsWith('__module:') &&
          key !== 'webhook_automation' &&
          !REMOVED_INTEGRATION_PROVIDER_SET.has(key)
        );
      });
      if (activeIntegrations.length > 0) {
        await tx.storeIntegration.createMany({
          data: activeIntegrations.map((si) => ({
            ...(si.id ? { id: si.id } : {}),
            storeId: params.storeId,
            providerKey: si.providerKey,
            isConnected: si.isConnected,
            externalLabel: si.externalLabel ?? null,
            configJson: si.configJson ?? undefined,
            connectedAt: si.connectedAt ?? null,
          })),
        });
      }
    }

          return {
            affectedUserIds: Array.from(affectedUserIds),
            affectedEmails: Array.from(affectedEmails),
          };
        },
        { maxWait: 15_000, timeout: 25_000 }
      );

    try {
      return await runTransaction();
    } catch (err: any) {
      if (err?.code === 'P2028') {
        await new Promise((resolve) => setTimeout(resolve, 150));
        return await runTransaction();
      }
      throw err;
    }
  });
}

export async function createStoreInvitationInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    actorUserId?: string | null;
    email: string;
    role: 'Admin' | 'Usuario';
  }
): Promise<
  | {
      ok: true;
      member: {
        id: string;
        email: string;
        role: 'Admin' | 'Usuario';
        invitedAt: Date;
        userId: string | null;
      };
    }
  | { ok: false; status: number; error: string }
> {
  const cleanEmail = String(params.email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { ok: false, status: 400, error: 'Ingresa un correo electrónico válido.' };
  }

  return prisma.$transaction(
    async (tx) => {
    const [storeOwner, existingMembers, matchedUser] = await Promise.all([
      tx.store.findUnique({
        where: { id: params.storeId },
        select: {
          id: true,
          email: true,
          emailNormalized: true,
          user: { select: { email: true } },
        },
      }),
      tx.storeMember.findMany({
        where: { storeId: params.storeId },
        select: { id: true, email: true, status: true, isOwner: true },
      }),
      tx.user.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } },
        select: { id: true },
      }),
    ]);

    if (!storeOwner) {
      return { ok: false, status: 404, error: 'Tienda no encontrada.' };
    }

    const realOwnerEmail = (
      storeOwner.user?.email ||
      storeOwner.emailNormalized ||
      storeOwner.email ||
      ''
    )
      .trim()
      .toLowerCase();

    if (realOwnerEmail && realOwnerEmail === cleanEmail) {
      return {
        ok: false,
        status: 400,
        error: 'Este correo pertenece al propietario del negocio.',
      };
    }

    const nonPlaceholderMembers = existingMembers.filter(
      (m) =>
        !(
          m.email.trim().toLowerCase() === 'contacto@lidini.com' &&
          realOwnerEmail &&
          realOwnerEmail !== 'contacto@lidini.com'
        )
    );

    const duplicate = nonPlaceholderMembers.find(
      (m) => m.email.trim().toLowerCase() === cleanEmail
    );
    if (duplicate) {
      return {
        ok: false,
        status: 409,
        error:
          duplicate.status === 'pending'
            ? 'Este correo ya tiene una invitación pendiente.'
            : 'Este correo ya pertenece al equipo.',
      };
    }

    if (nonPlaceholderMembers.length >= 15) {
      return {
        ok: false,
        status: 400,
        error: 'Alcanzaste el límite de 15 miembros en tu plan.',
      };
    }

    const created = await tx.storeMember.create({
      data: {
        storeId: params.storeId,
        userId: matchedUser?.id || null,
        grantedByUserId: params.actorUserId || null,
        name: cleanEmail.split('@')[0] || 'Invitado',
        email: cleanEmail,
        phone: '',
        role: params.role === 'Admin' ? 'Admin' : 'Usuario',
        status: 'pending',
        isOwner: false,
        invitedAt: new Date(),
        acceptedAt: null,
      },
      select: {
        id: true,
        email: true,
        role: true,
        invitedAt: true,
        userId: true,
      },
    });

    return {
      ok: true,
      member: {
        id: created.id,
        email: created.email,
        role: created.role === 'Admin' ? 'Admin' : 'Usuario',
        invitedAt: created.invitedAt,
        userId: created.userId,
      },
    };
    },
    { maxWait: 15_000, timeout: 25_000 }
  );
}

export async function deleteStoreInvitationInRepo(
  prisma: PrismaClient,
  params: { storeId: string; memberId: string }
): Promise<
  | { ok: true; email: string; userId: string | null }
  | { ok: false; status: number; error: string }
> {
  const existing = await prisma.storeMember.findFirst({
    where: {
      id: params.memberId,
      storeId: params.storeId,
    },
    select: {
      id: true,
      email: true,
      userId: true,
      status: true,
      isOwner: true,
    },
  });

  if (!existing) {
    return { ok: false, status: 404, error: 'Invitación no encontrada.' };
  }
  if (existing.isOwner || String(existing.status || '').toLowerCase() !== 'pending') {
    return { ok: false, status: 400, error: 'Solo se pueden eliminar invitaciones pendientes.' };
  }

  await prisma.storeMember.delete({ where: { id: existing.id } });
  return { ok: true, email: existing.email, userId: existing.userId };
}

