# Objetos SQL en PostgreSQL / Supabase (Fase 0.2 — Solo Lectura)

> Generado el 2026-11-20T14:18:22.234Z mediante consultas `SELECT` de solo lectura sobre el esquema `public`.

## Schemas disponibles

```json
[
  {
    "schema_name": "archivo_20261112"
  },
  {
    "schema_name": "auth"
  },
  {
    "schema_name": "extensions"
  },
  {
    "schema_name": "graphql"
  },
  {
    "schema_name": "graphql_public"
  },
  {
    "schema_name": "public"
  },
  {
    "schema_name": "realtime"
  },
  {
    "schema_name": "storage"
  },
  {
    "schema_name": "supabase_migrations"
  },
  {
    "schema_name": "vault"
  }
]
```

## Estado de RLS por tabla en `public` (63 tablas)

| Tabla | RLS Habilitado | Force RLS |
|---|---|---|
| `_prisma_migrations` | ✅ true | false |
| `admin_audit_logs` | ✅ true | false |
| `ai_action_logs` | ✅ true | false |
| `balance_transactions` | ✅ true | false |
| `business_categories` | ✅ true | false |
| `campaign_custom_columns` | ✅ true | false |
| `campaign_recipients` | ✅ true | false |
| `campaign_template_buttons` | ✅ true | false |
| `campaign_template_variables` | ✅ true | false |
| `campaign_templates` | ✅ true | false |
| `campaigns` | ✅ true | false |
| `categories` | ✅ true | false |
| `chatbot_agent_config_versions` | ✅ true | false |
| `chatbot_agent_configs` | ✅ true | false |
| `chatbot_channel_configs` | ✅ true | false |
| `chatbot_configs` | ✅ true | false |
| `chatbot_conversation_tags` | ✅ true | false |
| `chatbot_conversations` | ✅ true | false |
| `chatbot_messages` | ✅ true | false |
| `chatbot_pause_rules` | ✅ true | false |
| `chatbot_payment_requests` | ✅ true | false |
| `chatbot_tags` | ✅ true | false |
| `chatbot_templates` | ✅ true | false |
| `contact_custom_fields` | ✅ true | false |
| `contact_segment_conditions` | ✅ true | false |
| `contact_segment_groups` | ✅ true | false |
| `contact_segments` | ✅ true | false |
| `day_schedules` | ✅ true | false |
| `feedbacks` | ✅ true | false |
| `news` | ✅ true | false |
| `order_history` | ✅ true | false |
| `order_items` | ✅ true | false |
| `orders` | ✅ true | false |
| `plans` | ✅ true | false |
| `product_price_history` | ✅ true | false |
| `product_variant_options` | ✅ true | false |
| `product_variants` | ✅ true | false |
| `products` | ✅ true | false |
| `promotion_categories` | ✅ true | false |
| `promotion_history` | ✅ true | false |
| `promotion_products` | ✅ true | false |
| `promotions` | ✅ true | false |
| `push_subscriptions` | ✅ true | false |
| `push_vapid_configs` | ✅ true | false |
| `saas_settings` | ✅ true | false |
| `shipping_delivery_types` | ✅ true | false |
| `shipping_pickup_day_schedules` | ✅ true | false |
| `shipping_pickup_time_slots` | ✅ true | false |
| `shipping_schedule_promises` | ✅ true | false |
| `shipping_zones` | ✅ true | false |
| `stock_movements` | ✅ true | false |
| `store_customer_events` | ✅ true | false |
| `store_customer_field_values` | ✅ true | false |
| `store_customer_tags` | ✅ true | false |
| `store_customers` | ✅ true | false |
| `store_manual_payment_methods` | ✅ true | false |
| `store_payment_configs` | ✅ true | false |
| `store_shipping_integrations` | ✅ true | false |
| `store_visits` | ✅ true | false |
| `stores` | ✅ true | false |
| `subscriptions` | ✅ true | false |
| `time_ranges` | ✅ true | false |
| `users` | ✅ true | false |

## Vistas (`pg_views` — 1)

### `public.public_stores`
```sql
 SELECT id,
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
    "websiteUrl"
   FROM stores
  WHERE ("deletedAt" IS NULL);
```

## Triggers (`information_schema.triggers` — 28)

| Tabla | Trigger | Timing | Evento | Acción |
|---|---|---|---|---|
| `admin_audit_logs` | `trg_prevent_audit_log_modification` | BEFORE | UPDATE | `EXECUTE FUNCTION prevent_audit_log_modification()` |
| `admin_audit_logs` | `trg_prevent_audit_log_modification` | BEFORE | DELETE | `EXECUTE FUNCTION prevent_audit_log_modification()` |
| `chatbot_conversations` | `trg_sync_chatbot_conv_to_customer` | AFTER | UPDATE | `EXECUTE FUNCTION sync_chatbot_conv_to_customer()` |
| `feedbacks` | `trg_sanitize_feedback_insert` | BEFORE | INSERT | `EXECUTE FUNCTION sanitize_feedback_insert()` |
| `order_items` | `trg_order_items_after_insert_stock` | AFTER | INSERT | `EXECUTE FUNCTION order_items_after_insert_stock()` |
| `order_items` | `trg_order_items_before_delete_stock` | BEFORE | DELETE | `EXECUTE FUNCTION order_items_before_delete_stock()` |
| `order_items` | `trg_order_items_before_insert_stock` | BEFORE | INSERT | `EXECUTE FUNCTION order_items_before_insert_stock()` |
| `order_items` | `trg_order_items_validate_price` | BEFORE | INSERT | `EXECUTE FUNCTION order_items_validate_price()` |
| `orders` | `trg_orders_after_status_stock` | AFTER | UPDATE | `EXECUTE FUNCTION orders_after_status_stock()` |
| `orders` | `trg_orders_before_delete_stock` | BEFORE | DELETE | `EXECUTE FUNCTION orders_before_delete_stock()` |
| `orders` | `trg_orders_before_insert_stock` | BEFORE | INSERT | `EXECUTE FUNCTION orders_before_insert_stock()` |
| `orders` | `trg_orders_sync_customer_stats` | AFTER | UPDATE | `EXECUTE FUNCTION orders_sync_customer_stats()` |
| `orders` | `trg_orders_sync_customer_stats` | AFTER | INSERT | `EXECUTE FUNCTION orders_sync_customer_stats()` |
| `orders` | `trg_orders_sync_customer_stats` | AFTER | DELETE | `EXECUTE FUNCTION orders_sync_customer_stats()` |
| `orders` | `trg_validate_order_insert` | BEFORE | INSERT | `EXECUTE FUNCTION validate_order_insert()` |
| `product_variant_options` | `trg_touch_product_from_variant_option` | AFTER | INSERT | `EXECUTE FUNCTION touch_product_from_variant_option()` |
| `product_variant_options` | `trg_touch_product_from_variant_option` | AFTER | DELETE | `EXECUTE FUNCTION touch_product_from_variant_option()` |
| `product_variant_options` | `trg_touch_product_from_variant_option` | AFTER | UPDATE | `EXECUTE FUNCTION touch_product_from_variant_option()` |
| `product_variants` | `trg_touch_product_from_variant` | AFTER | INSERT | `EXECUTE FUNCTION touch_product_from_variant()` |
| `product_variants` | `trg_touch_product_from_variant` | AFTER | UPDATE | `EXECUTE FUNCTION touch_product_from_variant()` |
| `product_variants` | `trg_touch_product_from_variant` | AFTER | DELETE | `EXECUTE FUNCTION touch_product_from_variant()` |
| `products` | `trg_enforce_store_product_limit` | BEFORE | INSERT | `EXECUTE FUNCTION enforce_store_product_limit()` |
| `store_customers` | `trg_sync_store_customer_to_convs` | AFTER | UPDATE | `EXECUTE FUNCTION sync_store_customer_to_convs()` |
| `stores` | `trg_prevent_direct_store_balance_update` | BEFORE | UPDATE | `EXECUTE FUNCTION prevent_direct_store_balance_update()` |
| `stores` | `trg_prevent_direct_store_balance_update` | BEFORE | INSERT | `EXECUTE FUNCTION prevent_direct_store_balance_update()` |
| `stores` | `trg_protect_store_admin_fields` | BEFORE | UPDATE | `EXECUTE FUNCTION protect_store_admin_fields()` |
| `users` | `trg_prevent_user_privilege_escalation` | BEFORE | UPDATE | `EXECUTE FUNCTION prevent_user_privilege_escalation()` |
| `users` | `trg_protect_user_auth_fields` | BEFORE | UPDATE | `EXECUTE FUNCTION protect_user_auth_fields()` |

## Políticas RLS (`pg_policies` — 77)

| Tabla | Política | Cmd | Roles | USING (`qual`) | WITH CHECK |
|---|---|---|---|---|---|
| `admin_audit_logs` | `admin_audit_logs_select_admin` | SELECT | {public} | `is_admin()` | `` |
| `ai_action_logs` | `ai_action_logs_tenant_all` | ALL | {authenticated} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `balance_transactions` | `balance_transactions_insert_pending_recharge` | INSERT | {public} | `` | `(owns_store("storeId") AND ((type)::text = ANY (ARRAY['recarga_yape'::text, 'recarga_transferencia'::text])) AND ((status)::text = 'pendiente_verificacion'::text))` |
| `balance_transactions` | `balance_transactions_select_owner` | SELECT | {public} | `(owns_store("storeId") OR is_admin())` | `` |
| `business_categories` | `Public read active business categories` | SELECT | {anon,authenticated} | `("isActive" = true)` | `` |
| `campaign_custom_columns` | `campaign_custom_columns_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `campaign_recipients` | `campaign_recipients_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM campaigns cp   WHERE ((cp.id = campaign_recipients."campaignId") AND (owns_store(cp."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM campaigns cp   WHERE ((cp.id = campaign_recipients."campaignId") AND (owns_store(cp."storeId") OR is_admin()))))` |
| `campaign_template_buttons` | `campaign_template_buttons_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM campaign_templates ct   WHERE ((ct.id = campaign_template_buttons."templateId") AND (owns_store(ct."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM campaign_templates ct   WHERE ((ct.id = campaign_template_buttons."templateId") AND (owns_store(ct."storeId") OR is_admin()))))` |
| `campaign_template_variables` | `campaign_template_variables_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM campaign_templates ct   WHERE ((ct.id = campaign_template_variables."templateId") AND (owns_store(ct."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM campaign_templates ct   WHERE ((ct.id = campaign_template_variables."templateId") AND (owns_store(ct."storeId") OR is_admin()))))` |
| `campaign_templates` | `campaign_templates_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `campaigns` | `campaigns_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `categories` | `categories_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `categories` | `categories_public_read` | SELECT | {public} | `is_public_store("storeId")` | `` |
| `chatbot_agent_config_versions` | `chatbot_agent_config_versions_tenant_all` | ALL | {authenticated} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `chatbot_agent_configs` | `chatbot_agent_configs_tenant_all` | ALL | {authenticated} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `chatbot_channel_configs` | `chatbot_channel_configs_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `chatbot_configs` | `chatbot_configs_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `chatbot_conversation_tags` | `chatbot_conversation_tags_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM chatbot_conversations cc   WHERE ((cc.id = chatbot_conversation_tags."conversationId") AND (owns_store(cc."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM chatbot_conversations cc   WHERE ((cc.id = chatbot_conversation_tags."conversationId") AND (owns_store(cc."storeId") OR is_admin()))))` |
| `chatbot_conversations` | `chatbot_conversations_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `chatbot_messages` | `chatbot_messages_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM chatbot_conversations cc   WHERE ((cc.id = chatbot_messages."conversationId") AND (owns_store(cc."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM chatbot_conversations cc   WHERE ((cc.id = chatbot_messages."conversationId") AND (owns_store(cc."storeId") OR is_admin()))))` |
| `chatbot_pause_rules` | `chatbot_pause_rules_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `chatbot_payment_requests` | `chatbot_payment_requests_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `chatbot_tags` | `chatbot_tags_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `chatbot_templates` | `chatbot_templates_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `contact_custom_fields` | `contact_custom_fields_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `contact_segment_conditions` | `contact_segment_conditions_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM (contact_segment_groups g      JOIN contact_segments seg ON ((seg.id = g."segmentId")))   WHERE ((g.id = contact_segment_conditions."groupId") AND (owns_store(seg."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM (contact_segment_groups g      JOIN contact_segments seg ON ((seg.id = g."segmentId")))   WHERE ((g.id = contact_segment_conditions."groupId") AND (owns_store(seg."storeId") OR is_admin()))))` |
| `contact_segment_groups` | `contact_segment_groups_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM contact_segments seg   WHERE ((seg.id = contact_segment_groups."segmentId") AND (owns_store(seg."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM contact_segments seg   WHERE ((seg.id = contact_segment_groups."segmentId") AND (owns_store(seg."storeId") OR is_admin()))))` |
| `contact_segments` | `contact_segments_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `day_schedules` | `day_schedules_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `day_schedules` | `day_schedules_public_read` | SELECT | {public} | `is_public_store("storeId")` | `` |
| `feedbacks` | `feedbacks_insert_any` | INSERT | {public} | `` | `(("storeId" IS NULL) OR is_public_store("storeId") OR owns_store("storeId"))` |
| `feedbacks` | `feedbacks_select_owner_or_admin` | SELECT | {public} | `(is_admin() OR (("storeId" IS NOT NULL) AND owns_store("storeId")))` | `` |
| `news` | `news_select_published` | SELECT | {public} | `(is_admin() OR (("isPublished" = true) AND (("storeId" IS NULL) OR ("storeId" IN ( SELECT stores.id    FROM stores   WHERE (stores."userId" = (auth.uid())::text))))))` | `` |
| `order_history` | `order_history_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM orders o   WHERE ((o.id = order_history."orderId") AND (owns_store(o."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM orders o   WHERE ((o.id = order_history."orderId") AND (owns_store(o."storeId") OR is_admin()))))` |
| `order_items` | `order_items_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM orders o   WHERE ((o.id = order_items."orderId") AND (owns_store(o."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM orders o   WHERE ((o.id = order_items."orderId") AND (owns_store(o."storeId") OR is_admin()))))` |
| `order_items` | `order_items_public_insert` | INSERT | {public} | `` | `can_add_items_to_order("orderId")` |
| `orders` | `orders_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `orders` | `orders_public_insert` | INSERT | {public} | `` | `is_public_store("storeId")` |
| `plans` | `plans_select_all` | SELECT | {public} | `(("isActive" = true) OR is_admin())` | `` |
| `product_price_history` | `product_price_history_tenant_all` | ALL | {authenticated} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `product_variant_options` | `product_variant_options_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM (product_variants v      JOIN products p ON ((p.id = v."productId")))   WHERE ((v.id = product_variant_options."variantId") AND (owns_store(p."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM (product_variants v      JOIN products p ON ((p.id = v."productId")))   WHERE ((v.id = product_variant_options."variantId") AND (owns_store(p."storeId") OR is_admin()))))` |
| `product_variant_options` | `product_variant_options_public_read` | SELECT | {public} | `(EXISTS ( SELECT 1    FROM (product_variants v      JOIN products p ON ((p.id = v."productId")))   WHERE ((v.id = product_variant_options."variantId") AND is_public_store(p."storeId"))))` | `` |
| `product_variants` | `product_variants_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM products p   WHERE ((p.id = product_variants."productId") AND (owns_store(p."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM products p   WHERE ((p.id = product_variants."productId") AND (owns_store(p."storeId") OR is_admin()))))` |
| `product_variants` | `product_variants_public_read` | SELECT | {public} | `(EXISTS ( SELECT 1    FROM products p   WHERE ((p.id = product_variants."productId") AND is_public_store(p."storeId"))))` | `` |
| `products` | `products_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `products` | `products_public_read` | SELECT | {public} | `is_public_store("storeId")` | `` |
| `promotion_categories` | `promotion_categories_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM promotions pr   WHERE ((pr.id = promotion_categories."promotionId") AND (owns_store(pr."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM promotions pr   WHERE ((pr.id = promotion_categories."promotionId") AND (owns_store(pr."storeId") OR is_admin()))))` |
| `promotion_categories` | `promotion_categories_public_read` | SELECT | {anon,authenticated} | `(EXISTS ( SELECT 1    FROM (promotions pr      JOIN stores s ON ((s.id = pr."storeId")))   WHERE ((pr.id = promotion_categories."promotionId") AND (pr."isActive" = true) AND (s."deletedAt" IS NULL))))` | `` |
| `promotion_history` | `promotion_history_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `promotion_products` | `promotion_products_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM promotions pr   WHERE ((pr.id = promotion_products."promotionId") AND (owns_store(pr."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM promotions pr   WHERE ((pr.id = promotion_products."promotionId") AND (owns_store(pr."storeId") OR is_admin()))))` |
| `promotion_products` | `promotion_products_public_read` | SELECT | {anon,authenticated} | `(EXISTS ( SELECT 1    FROM (promotions pr      JOIN stores s ON ((s.id = pr."storeId")))   WHERE ((pr.id = promotion_products."promotionId") AND (pr."isActive" = true) AND (s."deletedAt" IS NULL))))` | `` |
| `promotions` | `promotions_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `push_subscriptions` | `push_subscriptions_tenant_all` | ALL | {authenticated} | `(owns_store("storeId") OR ("userId" = (auth.uid())::text) OR is_admin())` | `(owns_store("storeId") OR ("userId" = (auth.uid())::text) OR is_admin())` |
| `push_vapid_configs` | `push_vapid_configs_admin_only` | ALL | {authenticated} | `is_admin()` | `is_admin()` |
| `saas_settings` | `Public read saas settings` | SELECT | {anon,authenticated} | `true` | `` |
| `shipping_delivery_types` | `shipping_delivery_types_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM shipping_zones sz   WHERE ((sz.id = shipping_delivery_types."zoneId") AND (owns_store(sz."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM shipping_zones sz   WHERE ((sz.id = shipping_delivery_types."zoneId") AND (owns_store(sz."storeId") OR is_admin()))))` |
| `shipping_pickup_day_schedules` | `shipping_pickup_day_schedules_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM (shipping_delivery_types sdt      JOIN shipping_zones sz ON ((sz.id = sdt."zoneId")))   WHERE ((sdt.id = shipping_pickup_day_schedules."deliveryTypeId") AND (owns_store(sz."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM (shipping_delivery_types sdt      JOIN shipping_zones sz ON ((sz.id = sdt."zoneId")))   WHERE ((sdt.id = shipping_pickup_day_schedules."deliveryTypeId") AND (owns_store(sz."storeId") OR is_admin()))))` |
| `shipping_pickup_time_slots` | `shipping_pickup_time_slots_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM ((shipping_pickup_day_schedules spds      JOIN shipping_delivery_types sdt ON ((sdt.id = spds."deliveryTypeId")))      JOIN shipping_zones sz ON ((sz.id = sdt."zoneId")))   WHERE ((spds.id = shipping_pickup_time_slots."pickupDayId") AND (owns_store(sz."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM ((shipping_pickup_day_schedules spds      JOIN shipping_delivery_types sdt ON ((sdt.id = spds."deliveryTypeId")))      JOIN shipping_zones sz ON ((sz.id = sdt."zoneId")))   WHERE ((spds.id = shipping_pickup_time_slots."pickupDayId") AND (owns_store(sz."storeId") OR is_admin()))))` |
| `shipping_schedule_promises` | `shipping_schedule_promises_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM (shipping_delivery_types sdt      JOIN shipping_zones sz ON ((sz.id = sdt."zoneId")))   WHERE ((sdt.id = shipping_schedule_promises."deliveryTypeId") AND (owns_store(sz."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM (shipping_delivery_types sdt      JOIN shipping_zones sz ON ((sz.id = sdt."zoneId")))   WHERE ((sdt.id = shipping_schedule_promises."deliveryTypeId") AND (owns_store(sz."storeId") OR is_admin()))))` |
| `shipping_zones` | `shipping_zones_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `stock_movements` | `stock_movements_tenant_all` | ALL | {authenticated} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `store_customer_events` | `store_customer_events_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `store_customer_field_values` | `store_customer_field_values_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM store_customers sc   WHERE ((sc.id = store_customer_field_values."customerId") AND (owns_store(sc."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM store_customers sc   WHERE ((sc.id = store_customer_field_values."customerId") AND (owns_store(sc."storeId") OR is_admin()))))` |
| `store_customer_tags` | `store_customer_tags_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM store_customers sc   WHERE ((sc.id = store_customer_tags."customerId") AND (owns_store(sc."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM store_customers sc   WHERE ((sc.id = store_customer_tags."customerId") AND (owns_store(sc."storeId") OR is_admin()))))` |
| `store_customers` | `store_customers_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `store_manual_payment_methods` | `store_manual_payment_methods_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `store_payment_configs` | `store_payment_configs_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `store_shipping_integrations` | `store_shipping_integrations_owner_all` | ALL | {public} | `(owns_store("storeId") OR is_admin())` | `(owns_store("storeId") OR is_admin())` |
| `store_visits` | `store_visits_public_insert` | INSERT | {public} | `` | `is_public_store("storeId")` |
| `store_visits` | `store_visits_select_owner` | SELECT | {public} | `(owns_store("storeId") OR is_admin())` | `` |
| `stores` | `stores_select_policy` | SELECT | {public} | `(("userId" = (auth.uid())::text) OR is_admin())` | `` |
| `stores` | `stores_update_owner` | UPDATE | {public} | `(("userId" = (auth.uid())::text) OR is_admin())` | `(("userId" = (auth.uid())::text) OR is_admin())` |
| `subscriptions` | `subscriptions_select_owner` | SELECT | {public} | `(owns_store("storeId") OR is_admin())` | `` |
| `time_ranges` | `time_ranges_owner_all` | ALL | {public} | `(EXISTS ( SELECT 1    FROM day_schedules d   WHERE ((d.id = time_ranges."scheduleId") AND (owns_store(d."storeId") OR is_admin()))))` | `(EXISTS ( SELECT 1    FROM day_schedules d   WHERE ((d.id = time_ranges."scheduleId") AND (owns_store(d."storeId") OR is_admin()))))` |
| `time_ranges` | `time_ranges_public_read` | SELECT | {public} | `(EXISTS ( SELECT 1    FROM day_schedules d   WHERE ((d.id = time_ranges."scheduleId") AND is_public_store(d."storeId"))))` | `` |
| `users` | `users_select_own` | SELECT | {public} | `((id = (auth.uid())::text) OR is_admin())` | `` |
| `users` | `users_update_own` | UPDATE | {public} | `(id = (auth.uid())::text)` | `(id = (auth.uid())::text)` |

## Funciones y RPCs (`pg_proc` en `public` — 46)

### `public.admin_add_balance`
```sql
CREATE OR REPLACE FUNCTION public.admin_add_balance(p_store_id text, p_amount numeric, p_bonus numeric DEFAULT 0, p_reason text DEFAULT ''::text, p_user_agent text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    DECLARE
      v_admin_id TEXT := auth.uid()::text;
      v_total_credit NUMERIC := ROUND(COALESCE(p_amount, 0) + COALESCE(p_bonus, 0), 2);
      v_new_balance NUMERIC;
      v_store_username TEXT;
      v_tx_id TEXT := 'ADM-' || FLOOR(100000 + RANDOM() * 900000)::TEXT;
      v_real_ip TEXT;
    BEGIN
      IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
      END IF;

      IF v_total_credit = 0 THEN
        RAISE EXCEPTION 'El monto total a acreditar no puede ser 0.';
      END IF;

      SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
      IF v_store_username IS NULL THEN
        RAISE EXCEPTION 'La tienda indicada no existe.';
      END IF;

      BEGIN
        v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
      EXCEPTION WHEN OTHERS THEN
        v_real_ip := '127.0.0.1';
      END;

      PERFORM set_config('app.allow_balance_update', 'true', true);

      UPDATE public.stores
      SET balance = balance + v_total_credit,
          "updatedAt" = NOW()
      WHERE id = p_store_id AND (v_total_credit >= 0 OR balance >= ABS(v_total_credit))
      RETURNING balance INTO v_new_balance;

      IF v_new_balance IS NULL THEN
        RAISE EXCEPTION 'Saldo insuficiente en la tienda para realizar el ajuste negativo.';
      END IF;

      INSERT INTO public.balance_transactions (
        id,
        "storeId",
        type,
        title,
        amount,
        "bonusAmount",
        status,
        "adminNotes",
        "adminUserId",
        "approvedAt",
        "createdAt"
      ) VALUES (
        v_tx_id,
        p_store_id,
        'recarga_manual_admin'::"BalanceTransactionType",
        CASE WHEN v_total_credit >= 0 THEN 'Acreditación manual del Administrador' ELSE 'Ajuste de saldo del Administrador' END,
        p_amount,
        CASE WHEN p_bonus > 0 THEN p_bonus ELSE NULL END,
        'completado'::"BalanceTransactionStatus",
        p_reason,
        v_admin_id,
        NOW()::text,
        NOW()
      );

      INSERT INTO public.admin_audit_logs (
        id,
        "adminUserId",
        action,
        "targetEntity",
        "targetId",
        "targetName",
        details,
        ip,
        "userAgent",
        "createdAt"
      ) VALUES (
        gen_random_uuid()::TEXT,
        v_admin_id,
        'AGREGAR_SALDO_MANUAL'::"AdminAuditAction",
        'Store'::"AdminAuditTargetEntity",
        p_store_id,
        v_store_username,
        jsonb_build_object(
          'amount', p_amount,
          'bonus', p_bonus,
          'totalCredit', v_total_credit,
          'newBalance', v_new_balance,
          'reason', p_reason
        ),
        v_real_ip,
        p_user_agent,
        NOW()
      );

      RETURN jsonb_build_object('success', true, 'newBalance', v_new_balance, 'txId', v_tx_id);
    END;
    $function$

```

### `public.admin_delete_news`
```sql
CREATE OR REPLACE FUNCTION public.admin_delete_news(p_news_id text, p_user_agent text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_real_ip TEXT;
  v_title TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT title INTO v_title FROM public.news WHERE id = p_news_id;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  DELETE FROM public.news WHERE id = p_news_id;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'ELIMINAR_NOVEDAD'::"AdminAuditAction",
    'News'::"AdminAuditTargetEntity",
    p_news_id,
    COALESCE(v_title, p_news_id),
    jsonb_build_object('deletedId', p_news_id),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true);
END;
$function$

```

### `public.admin_delete_store`
```sql
CREATE OR REPLACE FUNCTION public.admin_delete_store(p_store_id text, p_hard_delete boolean DEFAULT false, p_user_agent text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_store_username TEXT;
  v_store_user_id TEXT;
  v_store_user_email TEXT;
  v_is_owner_admin BOOLEAN := FALSE;
  v_user_deleted BOOLEAN := FALSE;
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT s.username,
         s."userId",
         COALESCE(u.email, NULLIF(TRIM(s.email), '')),
         COALESCE(u.role IN ('admin', 'superadmin'), FALSE) OR (s."userId" = v_admin_id)
  INTO v_store_username, v_store_user_id, v_store_user_email, v_is_owner_admin
  FROM public.stores s
  LEFT JOIN public.users u ON u.id = s."userId"
  WHERE s.id = p_store_id;

  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'Tienda no encontrada.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  IF p_hard_delete THEN
    -- 0. Agente IA y auditoría Fase 4
    DELETE FROM public.ai_action_logs WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_agent_config_versions WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_agent_configs WHERE "storeId" = p_store_id;
    DELETE FROM public.stock_movements WHERE "storeId" = p_store_id;
    DELETE FROM public.product_price_history WHERE "storeId" = p_store_id;

    -- 1. Chatbot WhatsApp & Multicanal
    DELETE FROM public.chatbot_messages WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversation_tags WHERE "conversationId" IN (
      SELECT id FROM public.chatbot_conversations WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_conversations WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_payment_requests WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_templates WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_pause_rules WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_channel_configs WHERE "storeId" = p_store_id;
    DELETE FROM public.chatbot_configs WHERE "storeId" = p_store_id;

    -- 2. Campañas & CRM Contactos
    DELETE FROM public.campaign_recipients WHERE "campaignId" IN (
      SELECT id FROM public.campaigns WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaigns WHERE "storeId" = p_store_id;
    DELETE FROM public.campaign_template_buttons WHERE "templateId" IN (
      SELECT id FROM public.campaign_templates WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaign_template_variables WHERE "templateId" IN (
      SELECT id FROM public.campaign_templates WHERE "storeId" = p_store_id
    );
    DELETE FROM public.campaign_templates WHERE "storeId" = p_store_id;
    DELETE FROM public.campaign_custom_columns WHERE "storeId" = p_store_id;

    DELETE FROM public.store_customer_field_values WHERE "customerId" IN (
      SELECT id FROM public.store_customers WHERE "storeId" = p_store_id
    );
    DELETE FROM public.contact_custom_fields WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customer_events WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customer_tags WHERE "customerId" IN (
      SELECT id FROM public.store_customers WHERE "storeId" = p_store_id
    );
    DELETE FROM public.chatbot_tags WHERE "storeId" = p_store_id;
    DELETE FROM public.contact_segment_conditions WHERE "groupId" IN (
      SELECT g.id FROM public.contact_segment_groups g
      JOIN public.contact_segments s ON g."segmentId" = s.id
      WHERE s."storeId" = p_store_id
    );
    DELETE FROM public.contact_segment_groups WHERE "segmentId" IN (
      SELECT id FROM public.contact_segments WHERE "storeId" = p_store_id
    );
    DELETE FROM public.contact_segments WHERE "storeId" = p_store_id;

    -- 3. Visitas y feedbacks
    DELETE FROM public.store_visits WHERE "storeId" = p_store_id;
    DELETE FROM public.feedbacks
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "userId" = v_store_user_id);

    -- 4. Pedidos e historial
    UPDATE public.order_items
    SET "productId" = NULL
    WHERE "productId" IN (SELECT id FROM public.products WHERE "storeId" = p_store_id);
    DELETE FROM public.order_history WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.order_items WHERE "orderId" IN (
      SELECT id FROM public.orders WHERE "storeId" = p_store_id
    );
    DELETE FROM public.orders WHERE "storeId" = p_store_id;
    DELETE FROM public.store_customers WHERE "storeId" = p_store_id;

    -- 5. Promociones normalizadas
    DELETE FROM public.promotion_history WHERE "storeId" = p_store_id;
    DELETE FROM public.promotion_products WHERE "promotionId" IN (
      SELECT id FROM public.promotions WHERE "storeId" = p_store_id
    );
    DELETE FROM public.promotion_categories WHERE "promotionId" IN (
      SELECT id FROM public.promotions WHERE "storeId" = p_store_id
    );
    DELETE FROM public.promotions WHERE "storeId" = p_store_id;

    -- 6. Productos, variantes y categorías
    DELETE FROM public.product_variant_options WHERE "variantId" IN (
      SELECT pv.id FROM public.product_variants pv
      JOIN public.products p ON pv."productId" = p.id
      WHERE p."storeId" = p_store_id
    );
    DELETE FROM public.product_variants WHERE "productId" IN (
      SELECT id FROM public.products WHERE "storeId" = p_store_id
    );
    DELETE FROM public.products WHERE "storeId" = p_store_id;
    DELETE FROM public.categories WHERE "storeId" = p_store_id;

    -- 7. Horarios, envíos y métodos de pago normalizados (fix "pickupDayId")
    DELETE FROM public.time_ranges WHERE "scheduleId" IN (
      SELECT id FROM public.day_schedules WHERE "storeId" = p_store_id
    );
    DELETE FROM public.day_schedules WHERE "storeId" = p_store_id;

    DELETE FROM public.shipping_pickup_time_slots WHERE "pickupDayId" IN (
      SELECT spds.id FROM public.shipping_pickup_day_schedules spds
      JOIN public.shipping_delivery_types sdt ON spds."deliveryTypeId" = sdt.id
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_pickup_day_schedules WHERE "deliveryTypeId" IN (
      SELECT sdt.id FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_schedule_promises WHERE "deliveryTypeId" IN (
      SELECT sdt.id FROM public.shipping_delivery_types sdt
      JOIN public.shipping_zones sz ON sdt."zoneId" = sz.id
      WHERE sz."storeId" = p_store_id
    );
    DELETE FROM public.shipping_delivery_types WHERE "zoneId" IN (
      SELECT id FROM public.shipping_zones WHERE "storeId" = p_store_id
    );
    DELETE FROM public.shipping_zones WHERE "storeId" = p_store_id;
    DELETE FROM public.store_shipping_integrations WHERE "storeId" = p_store_id;

    DELETE FROM public.store_manual_payment_methods WHERE "storeId" = p_store_id;
    DELETE FROM public.store_payment_configs WHERE "storeId" = p_store_id;

    -- 8. Suscripciones, saldo y novedades
    DELETE FROM public.subscriptions WHERE "storeId" = p_store_id;
    DELETE FROM public.balance_transactions WHERE "storeId" = p_store_id;
    DELETE FROM public.news
    WHERE "storeId" = p_store_id
       OR (NOT v_is_owner_admin AND v_store_user_id IS NOT NULL AND "authorId" = v_store_user_id);

    -- 9. Eliminar la tienda raíz
    DELETE FROM public.stores WHERE id = p_store_id;

    -- 10. Eliminar usuario dueño si no es administrador ni tiene otras tiendas
    IF NOT v_is_owner_admin AND v_store_user_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.stores WHERE "userId" = v_store_user_id) THEN
        UPDATE public.balance_transactions SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;
        UPDATE public.chatbot_payment_requests SET "reviewedByUserId" = NULL WHERE "reviewedByUserId" = v_store_user_id;
        UPDATE public.admin_audit_logs SET "adminUserId" = NULL WHERE "adminUserId" = v_store_user_id;
        IF v_store_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
          BEGIN
            DELETE FROM auth.users WHERE id = v_store_user_id::uuid;
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
        END IF;
        DELETE FROM public.users WHERE id = v_store_user_id;
        IF v_store_user_email IS NOT NULL AND TRIM(v_store_user_email) <> '' THEN
          UPDATE public.balance_transactions
          SET "adminUserId" = NULL
          WHERE "adminUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          UPDATE public.chatbot_payment_requests
          SET "reviewedByUserId" = NULL
          WHERE "reviewedByUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          UPDATE public.admin_audit_logs
          SET "adminUserId" = NULL
          WHERE "adminUserId" IN (
            SELECT id FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email) AND role = 'user'
          );
          DELETE FROM public.feedbacks
          WHERE "userId" IN (
            SELECT u.id FROM public.users u
            WHERE LOWER(u.email) = LOWER(v_store_user_email)
              AND u.role = 'user'
              AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
          );
          DELETE FROM public.news
          WHERE "authorId" IN (
            SELECT u.id FROM public.users u
            WHERE LOWER(u.email) = LOWER(v_store_user_email)
              AND u.role = 'user'
              AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
          );
          BEGIN
            DELETE FROM auth.users
            WHERE id::text IN (
              SELECT u.id FROM public.users u
              WHERE LOWER(u.email) = LOWER(v_store_user_email)
                AND u.role = 'user'
                AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id)
            );
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
          DELETE FROM public.users u
          WHERE LOWER(u.email) = LOWER(v_store_user_email)
            AND u.role = 'user'
            AND NOT EXISTS (SELECT 1 FROM public.stores s2 WHERE s2."userId" = u.id);
          IF NOT EXISTS (SELECT 1 FROM public.users WHERE LOWER(email) = LOWER(v_store_user_email))
             AND NOT EXISTS (SELECT 1 FROM public.stores WHERE LOWER(email) = LOWER(v_store_user_email)) THEN
            BEGIN
              DELETE FROM auth.users WHERE LOWER(email) = LOWER(v_store_user_email);
            EXCEPTION WHEN OTHERS THEN
              NULL;
            END;
          END IF;
        END IF;
        v_user_deleted := TRUE;
      END IF;
    END IF;
  ELSE
    UPDATE public.stores
    SET "deletedAt" = NOW(),
        "isDisabled" = true,
        "disabledReason" = 'Eliminada por el administrador',
        "updatedAt" = NOW()
    WHERE id = p_store_id;
  END IF;

  INSERT INTO public.admin_audit_logs (
    id,
    "adminUserId",
    action,
    "targetEntity",
    "targetId",
    "targetName",
    details,
    ip,
    "userAgent",
    "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'ELIMINAR_EMPRESA'::"AdminAuditAction",
    'Store'::"AdminAuditTargetEntity",
    p_store_id,
    v_store_username,
    jsonb_build_object(
      'hardDelete', p_hard_delete,
      'cascade', true,
      'userDeleted', v_user_deleted,
      'userEmail', v_store_user_email,
      'deletedAt', NOW()
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'userDeleted', v_user_deleted);
END;
$function$

```

### `public.admin_review_recharge`
```sql
CREATE OR REPLACE FUNCTION public.admin_review_recharge(p_tx_id text, p_approve boolean, p_notes text DEFAULT ''::text, p_user_agent text DEFAULT NULL::text, p_badge text DEFAULT 'AVISO'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    DECLARE
      v_admin_id TEXT := auth.uid()::text;
      v_tx RECORD;
      v_credit_to_add NUMERIC;
      v_new_balance NUMERIC;
      v_new_status "BalanceTransactionStatus";
      v_action "AdminAuditAction";
      v_real_ip TEXT;
      v_news_id TEXT;
      v_news_title TEXT;
      v_news_desc TEXT;
      v_badge "NewsBadge";
      v_clean_notes TEXT;
    BEGIN
      IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
      END IF;

      SELECT bt.*, s.username AS store_username, s."businessName" AS store_business_name
      INTO v_tx
      FROM public.balance_transactions bt
      JOIN public.stores s ON s.id = bt."storeId"
      WHERE bt.id = p_tx_id
      FOR UPDATE OF bt;

      IF v_tx.id IS NULL THEN
        RAISE EXCEPTION 'Transacción no encontrada.';
      END IF;

      IF v_tx.status != 'pendiente_verificacion' THEN
        RAISE EXCEPTION 'La transacción ya fue procesada anteriormente.';
      END IF;

      BEGIN
        v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
      EXCEPTION WHEN OTHERS THEN
        v_real_ip := '127.0.0.1';
      END;

      PERFORM set_config('app.allow_balance_update', 'true', true);
      v_clean_notes := TRIM(COALESCE(p_notes, ''));

      IF p_approve THEN
        v_new_status := 'completado'::"BalanceTransactionStatus";
        v_action := 'APROBAR_RECARGA'::"AdminAuditAction";
        v_credit_to_add := ROUND(v_tx.amount + COALESCE(v_tx."bonusAmount", 0), 2);

        UPDATE public.stores
        SET balance = balance + v_credit_to_add,
            "updatedAt" = NOW()
        WHERE id = v_tx."storeId"
        RETURNING balance INTO v_new_balance;
      ELSE
        v_new_status := 'rechazado'::"BalanceTransactionStatus";
        v_action := 'RECHAZAR_RECARGA'::"AdminAuditAction";
        SELECT balance INTO v_new_balance FROM public.stores WHERE id = v_tx."storeId";

        BEGIN
          IF p_badge IS NOT NULL AND p_badge <> '' THEN
            v_badge := UPPER(TRIM(p_badge))::"NewsBadge";
          ELSE
            v_badge := 'AVISO'::"NewsBadge";
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_badge := 'AVISO'::"NewsBadge";
        END;

        v_news_id := gen_random_uuid()::TEXT;
        v_news_title := 'Recarga Rechazada (S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') || ')';

        IF v_clean_notes <> '' THEN
          v_news_desc := 'Tu comprobante de recarga por S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') || 
            CASE WHEN v_tx."operationCode" IS NOT NULL AND v_tx."operationCode" <> '' 
              THEN ' (Operación: ' || v_tx."operationCode" || ')' 
              ELSE '' 
            END || ' fue rechazado.' || E'\n\n' ||
            'Motivo / Observación: ' || v_clean_notes || E'\n\n' ||
            'Por favor verifica los datos o sube un nuevo comprobante legible desde la sección de Saldo.';
        ELSE
          v_news_desc := 'Tu comprobante de recarga por S/ ' || TO_CHAR(v_tx.amount, 'FM999990.00') || 
            CASE WHEN v_tx."operationCode" IS NOT NULL AND v_tx."operationCode" <> '' 
              THEN ' (Operación: ' || v_tx."operationCode" || ')' 
              ELSE '' 
            END || ' fue rechazado por el administrador.' || E'\n\n' ||
            'Por favor verifica tus datos o envía un nuevo comprobante legible desde la sección de Saldo.';
        END IF;

        INSERT INTO public.news (
          id, badge, title, description, "targetAudience", "isPublished", "authorId", "storeId", "createdAt", "updatedAt"
        ) VALUES (
          v_news_id, v_badge,
          v_news_title, v_news_desc, 'todos'::"NewsTargetAudience", TRUE, v_admin_id, v_tx."storeId", NOW(), NOW()
        );
      END IF;

      UPDATE public.balance_transactions
      SET status = v_new_status,
          "approvedAt" = CASE WHEN p_approve THEN NOW()::text ELSE NULL END,
          "adminNotes" = v_clean_notes,
          "adminUserId" = v_admin_id
      WHERE id = p_tx_id;

      INSERT INTO public.admin_audit_logs (
        id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
      ) VALUES (
        gen_random_uuid()::TEXT, v_admin_id, v_action, 'BalanceTransaction'::"AdminAuditTargetEntity",
        p_tx_id, v_tx.title,
        jsonb_build_object(
          'amount', v_tx.amount, 'approved', p_approve, 'notes', v_clean_notes,
          'newBalance', v_new_balance, 'storeId', v_tx."storeId", 'storeUsername', v_tx.store_username,
          'newsCreated', (NOT p_approve)
        ),
        v_real_ip, p_user_agent, NOW()
      );

      RETURN jsonb_build_object(
        'success', true, 
        'status', v_new_status::text, 
        'newBalance', v_new_balance,
        'newsId', v_news_id
      );
    END;
    $function$

```

### `public.admin_save_news`
```sql
CREATE OR REPLACE FUNCTION public.admin_save_news(p_news_id text, p_badge text, p_title text, p_description text, p_target_audience text DEFAULT 'todos'::text, p_is_published boolean DEFAULT true, p_user_agent text DEFAULT NULL::text, p_store_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_action "AdminAuditAction";
  v_id TEXT := COALESCE(NULLIF(p_news_id, ''), gen_random_uuid()::TEXT);
  v_real_ip TEXT;
  v_badge "NewsBadge";
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  BEGIN
    IF p_badge IS NOT NULL AND p_badge <> '' THEN
      v_badge := UPPER(TRIM(p_badge))::"NewsBadge";
    ELSE
      v_badge := 'NUEVO'::"NewsBadge";
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_badge := 'NUEVO'::"NewsBadge";
  END;

  IF p_news_id IS NOT NULL AND p_news_id <> '' THEN
    v_action := 'EDITAR_NOVEDAD'::"AdminAuditAction";
    UPDATE public.news
    SET badge = COALESCE(v_badge, badge),
        title = COALESCE(p_title, title),
        description = COALESCE(p_description, description),
        "targetAudience" = COALESCE(p_target_audience::"NewsTargetAudience", "targetAudience"),
        "isPublished" = COALESCE(p_is_published, "isPublished"),
        "storeId" = p_store_id,
        "updatedAt" = NOW()
    WHERE id = p_news_id;
  ELSE
    v_action := 'CREAR_NOVEDAD'::"AdminAuditAction";
    INSERT INTO public.news (
      id, badge, title, description, "targetAudience", "isPublished", "authorId", "storeId", "createdAt", "updatedAt"
    ) VALUES (
      v_id,
      v_badge,
      p_title,
      p_description,
      COALESCE(p_target_audience::"NewsTargetAudience", 'todos'::"NewsTargetAudience"),
      COALESCE(p_is_published, TRUE),
      v_admin_id,
      p_store_id,
      NOW(),
      NOW()
    );
  END IF;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    v_action,
    'News'::"AdminAuditTargetEntity",
    v_id,
    p_title,
    jsonb_build_object(
      'badge', v_badge::TEXT,
      'title', p_title,
      'targetAudience', p_target_audience,
      'isPublished', p_is_published,
      'storeId', p_store_id
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'id', v_id,
    'badge', v_badge::TEXT,
    'action', v_action::TEXT
  );
END;
$function$

```

### `public.admin_toggle_store`
```sql
CREATE OR REPLACE FUNCTION public.admin_toggle_store(p_store_id text, p_disabled boolean, p_reason text DEFAULT ''::text, p_user_agent text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_store_username TEXT;
  v_action "AdminAuditAction";
  v_real_ip TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT username INTO v_store_username FROM public.stores WHERE id = p_store_id;
  IF v_store_username IS NULL THEN
    RAISE EXCEPTION 'Tienda no encontrada.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  UPDATE public.stores
  SET "isDisabled" = p_disabled,
      "disabledReason" = CASE WHEN p_disabled THEN COALESCE(NULLIF(p_reason, ''), 'Desactivado por el administrador') ELSE NULL END,
      "updatedAt" = NOW()
  WHERE id = p_store_id;

  v_action := CASE WHEN p_disabled THEN 'DESACTIVAR_EMPRESA'::"AdminAuditAction" ELSE 'ACTIVAR_EMPRESA'::"AdminAuditAction" END;

  INSERT INTO public.admin_audit_logs (
    id,
    "adminUserId",
    action,
    "targetEntity",
    "targetId",
    "targetName",
    details,
    ip,
    "userAgent",
    "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    v_action,
    'Store'::"AdminAuditTargetEntity",
    p_store_id,
    v_store_username,
    jsonb_build_object('isDisabled', p_disabled, 'reason', p_reason),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'isDisabled', p_disabled);
END;
$function$

```

### `public.admin_update_plan`
```sql
CREATE OR REPLACE FUNCTION public.admin_update_plan(p_plan_id text, p_plan_data jsonb, p_user_agent text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_real_ip TEXT;
  v_plan RECORD;
  v_new_limit INT;
  v_store_rec RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan_id OR "planKey" = p_plan_id;
  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'Plan no encontrado.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  v_new_limit := CASE
    WHEN p_plan_data ? 'productLimit' AND p_plan_data->>'productLimit' IS NOT NULL AND TRIM(p_plan_data->>'productLimit') <> ''
      THEN (p_plan_data->>'productLimit')::INT
    WHEN p_plan_data ? 'productLimit' AND (p_plan_data->>'productLimit' IS NULL OR TRIM(p_plan_data->>'productLimit') = '')
      THEN NULL
    ELSE v_plan."productLimit"
  END;

  UPDATE public.plans
  SET
    name = COALESCE(p_plan_data->>'name', name),
    "productLimit" = v_new_limit,
    "monthlyRatePEN" = CASE WHEN p_plan_data ? 'monthlyRatePEN' THEN (p_plan_data->>'monthlyRatePEN')::NUMERIC ELSE "monthlyRatePEN" END,
    "trimestralTotalPricePEN" = CASE WHEN p_plan_data ? 'trimestralTotalPricePEN' THEN (p_plan_data->>'trimestralTotalPricePEN')::NUMERIC ELSE "trimestralTotalPricePEN" END,
    "trimestralOriginalPricePEN" = CASE WHEN p_plan_data ? 'trimestralOriginalPricePEN' THEN (p_plan_data->>'trimestralOriginalPricePEN')::NUMERIC ELSE "trimestralOriginalPricePEN" END,
    "trimestralDiscountPercent" = CASE WHEN p_plan_data ? 'trimestralDiscountPercent' THEN (p_plan_data->>'trimestralDiscountPercent')::INT ELSE "trimestralDiscountPercent" END,
    "anualTotalPricePEN" = CASE WHEN p_plan_data ? 'anualTotalPricePEN' THEN (p_plan_data->>'anualTotalPricePEN')::NUMERIC ELSE "anualTotalPricePEN" END,
    "anualOriginalPricePEN" = CASE WHEN p_plan_data ? 'anualOriginalPricePEN' THEN (p_plan_data->>'anualOriginalPricePEN')::NUMERIC ELSE "anualOriginalPricePEN" END,
    "anualDiscountPercent" = CASE WHEN p_plan_data ? 'anualDiscountPercent' THEN (p_plan_data->>'anualDiscountPercent')::INT ELSE "anualDiscountPercent" END,
    "features" = CASE
      WHEN p_plan_data ? 'features' THEN ARRAY(SELECT jsonb_array_elements_text(p_plan_data->'features'))
      ELSE "features"
    END,
    "isActive" = CASE WHEN p_plan_data ? 'isActive' THEN (p_plan_data->>'isActive')::BOOLEAN ELSE "isActive" END,
    "updatedAt" = NOW()
  WHERE id = v_plan.id;

  -- Asegurar que todas las suscripciones de este plan apunten al planConfigId y re-sincronizar límites
  UPDATE public.subscriptions s
  SET "planConfigId" = v_plan.id
  WHERE s."planConfigId" IS DISTINCT FROM v_plan.id
    AND (
      (LOWER(v_plan."planKey") = 'gratuito' AND s."planName"::text = 'PLAN_GRATUITO')
      OR (LOWER(v_plan."planKey") = 'inicial' AND s."planName"::text = 'PLAN_INICIAL')
      OR (LOWER(v_plan."planKey") = 'comercial' AND s."planName"::text = 'PLAN_COMERCIAL')
      OR (LOWER(v_plan."planKey") = 'premium' AND s."planName"::text = 'PLAN_PREMIUM')
    );

  FOR v_store_rec IN
    SELECT "storeId" FROM public.subscriptions WHERE "planConfigId" = v_plan.id
  LOOP
    PERFORM public.sync_store_product_limits(v_store_rec."storeId");
  END LOOP;

  INSERT INTO public.admin_audit_logs (
    id, "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_admin_id,
    'EDITAR_PLAN'::"AdminAuditAction",
    'Plan'::"AdminAuditTargetEntity",
    v_plan.id,
    v_plan.name,
    p_plan_data,
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object('success', true, 'productLimit', v_new_limit);
END;
$function$

```

### `public.can_add_items_to_order`
```sql
CREATE OR REPLACE FUNCTION public.can_add_items_to_order(p_order_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id::text = p_order_id
      AND public.is_public_store(o."storeId"::text)
      AND o."createdAt" > now() - interval '1 hour'
  );
$function$

```

### `public.cancel_and_downgrade_to_free_plan`
```sql
CREATE OR REPLACE FUNCTION public.cancel_and_downgrade_to_free_plan(p_store_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_free_plan RECORD;
  v_free_limit INT;
BEGIN
  SELECT id, "productLimit", name
  INTO v_free_plan
  FROM public.plans
  WHERE LOWER("planKey") = 'gratuito'
  LIMIT 1;

  v_free_limit := v_free_plan."productLimit";

  UPDATE public.subscriptions
  SET "planName" = 'PLAN_GRATUITO'::"PlanName",
      "billingCycle" = 'mensual'::"BillingCycle",
      "planExpiryDate" = NULL,
      "planIsActive" = true,
      "isCancelled" = false,
      "planConfigId" = COALESCE(v_free_plan.id, 'plan_gratuito')
  WHERE "storeId" = p_store_id;

  IF NOT FOUND THEN
    INSERT INTO public.subscriptions (
      id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
    ) VALUES (
      'sub_' || p_store_id, p_store_id, 'PLAN_GRATUITO'::"PlanName", 'mensual'::"BillingCycle", NULL, true, false, COALESCE(v_free_plan.id, 'plan_gratuito')
    );
  END IF;

  PERFORM public.sync_store_product_limits(p_store_id);

  RETURN jsonb_build_object(
    'success', true,
    'storeId', p_store_id,
    'planName', 'PLAN_GRATUITO',
    'planConfigId', COALESCE(v_free_plan.id, 'plan_gratuito'),
    'planConfigName', COALESCE(v_free_plan.name, 'PLAN GRATUITO'),
    'productLimit', v_free_limit
  );
END;
$function$

```

### `public.deduct_item_stock`
```sql
CREATE OR REPLACE FUNCTION public.deduct_item_stock(p_item_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item     RECORD;
  v_stock    INTEGER;
  v_take     INTEGER;
  v_prod_ded INTEGER := 0;
  v_opt      RECORD;
  v_opt_ded  JSONB := '{}'::jsonb;
BEGIN
  SELECT id, "productId", quantity, "stockDeducted", "variantOptionIds", "optionStockDeducted"
    INTO v_item
    FROM public.order_items WHERE id::text = p_item_id FOR UPDATE;

  IF NOT FOUND OR v_item."productId" IS NULL THEN
    RETURN;
  END IF;
  -- Ya descontada: no repetir
  IF v_item."stockDeducted" > 0 OR v_item."optionStockDeducted" <> '{}'::jsonb THEN
    RETURN;
  END IF;

  -- a) Producto: solo si tiene control de stock
  SELECT "stockQuantity" INTO v_stock
    FROM public.products
   WHERE id::text = v_item."productId"::text
     AND COALESCE("manageStock", false) = true
     AND "stockQuantity" IS NOT NULL
   FOR UPDATE;
  IF FOUND THEN
    v_take := LEAST(GREATEST(v_item.quantity, 0), GREATEST(v_stock, 0));
    IF v_take > 0 THEN
      UPDATE public.products
         SET "stockQuantity" = v_stock - v_take,
             "hasStock"      = (v_stock - v_take) > 0,
             "updatedAt"     = NOW()
       WHERE id::text = v_item."productId"::text;
      v_prod_ded := v_take;
    END IF;
  END IF;

  -- b) Opciones elegidas: solo las que tienen control de stock y pertenecen a ESTE producto
  FOR v_opt IN
    SELECT o.id, o."stockQuantity"
      FROM public.product_variant_options o
      JOIN public.product_variants v ON v.id::text = o."variantId"::text
     WHERE v."productId"::text = v_item."productId"::text
       AND o.id::text = ANY (COALESCE(v_item."variantOptionIds", '{}'))
       AND o."hasStock" = true
       AND o."stockQuantity" IS NOT NULL
     ORDER BY o.id
       FOR UPDATE OF o
  LOOP
    v_take := LEAST(GREATEST(v_item.quantity, 0), GREATEST(v_opt."stockQuantity", 0));
    IF v_take > 0 THEN
      -- hasStock NO se apaga: stockQuantity = 0 con hasStock = true significa "agotado"
      -- (hasStock = false significaría "ilimitado").
      UPDATE public.product_variant_options
         SET "stockQuantity" = v_opt."stockQuantity" - v_take
       WHERE id::text = v_opt.id::text;
      v_opt_ded := v_opt_ded || jsonb_build_object(v_opt.id::text, v_take);
    END IF;
  END LOOP;

  UPDATE public.order_items
     SET "stockDeducted" = v_prod_ded,
         "optionStockDeducted" = v_opt_ded
   WHERE id::text = p_item_id;

  -- Avisar a los clientes en vivo: las opciones cambiaron
  IF v_opt_ded <> '{}'::jsonb OR v_prod_ded > 0 THEN
    UPDATE public.products SET "updatedAt" = NOW() WHERE id::text = v_item."productId"::text;
  END IF;
END;
$function$

```

### `public.enforce_store_product_limit`
```sql
CREATE OR REPLACE FUNCTION public.enforce_store_product_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sub RECORD;
  v_plan RECORD;
  v_plan_key TEXT;
  v_limit INT;
  v_current_count INT;
  v_plan_name TEXT;
BEGIN
  IF NEW.id IS NOT NULL AND EXISTS (SELECT 1 FROM public.products WHERE id = NEW.id) THEN
    RETURN NEW;
  END IF;

  SELECT s."planName"::text AS "planName", s."planIsActive", s."isCancelled", s."planConfigId"
  INTO v_sub
  FROM public.subscriptions s
  WHERE s."storeId" = NEW."storeId"
  LIMIT 1;

  IF NOT FOUND
     OR v_sub."isCancelled" = true
     OR v_sub."planIsActive" = false
     OR v_sub."planName" = 'PLAN_GRATUITO' THEN
    v_plan_key := 'gratuito';
  ELSE
    v_plan_key := LOWER(REPLACE(v_sub."planName", 'PLAN_', ''));
  END IF;

  SELECT p.id, p."productLimit", p.name
  INTO v_plan
  FROM public.plans p
  WHERE (v_plan_key <> 'gratuito' AND v_sub."planConfigId" IS NOT NULL AND p.id = v_sub."planConfigId")
     OR LOWER(p."planKey") = v_plan_key
  ORDER BY CASE WHEN p.id = v_sub."planConfigId" THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_plan.id IS NOT NULL THEN
    v_limit := v_plan."productLimit";
    v_plan_name := v_plan.name;
  ELSIF v_plan_key = 'premium' THEN
    v_limit := NULL;
    v_plan_name := 'PLAN PREMIUM';
  ELSE
    v_limit := 25;
    v_plan_name := COALESCE(v_sub."planName", 'PLAN GRATUITO');
  END IF;

  IF v_limit IS NOT NULL AND v_limit > 0 THEN
    SELECT COUNT(*) INTO v_current_count
    FROM public.products
    WHERE "storeId" = NEW."storeId"
      AND ("isArchived" = false OR "isArchived" IS NULL);

    IF v_current_count >= v_limit THEN
      RAISE EXCEPTION 'Has alcanzado el límite de % productos permitido para tu plan actual (%). Para publicar más productos, mejora tu plan.',
        v_limit, COALESCE(v_plan_name, 'actual');
    END IF;
  END IF;

  RETURN NEW;
END;
$function$

```

### `public.get_news_badges`
```sql
CREATE OR REPLACE FUNCTION public.get_news_badges()
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
AS $function$
    BEGIN
      RETURN enum_range(NULL::"NewsBadge")::TEXT[];
    END;
    $function$

```

### `public.get_public_order`
```sql
CREATE OR REPLACE FUNCTION public.get_public_order(p_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'id',             o.id::text,
    'status',         o.status::text,
    'amount',         o.amount,
    'currency',       o.currency,
    'paymentMethod',  o."paymentMethod",
    'deliveryMethod', o."deliveryMethod",
    'createdAt',      o."createdAt",
    'store', jsonb_build_object(
      'name',     s."businessName",
      'username', s.username,
      'logoUrl',  s."logoUrl",
      'whatsapp', s."whatsappNumber"
    ),
    'items', COALESCE((
      SELECT jsonb_agg(
               jsonb_build_object('name', i.name, 'price', i.price, 'quantity', i.quantity)
               ORDER BY i.id)
      FROM public.order_items i
      WHERE i."orderId"::text = o.id::text
    ), '[]'::jsonb)
  )
  FROM public.orders o
  JOIN public.stores s ON s.id::text = o."storeId"::text
  WHERE length(coalesce(p_id, '')) BETWEEN 1 AND 64
    AND upper(o.id::text) = upper(btrim(p_id))
    AND s."deletedAt" IS NULL
  LIMIT 1;
$function$

```

### `public.handle_auth_user_deleted`
```sql
CREATE OR REPLACE FUNCTION public.handle_auth_user_deleted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    BEGIN
      DELETE FROM public.users WHERE id = OLD.id::text;
      RETURN OLD;
    END;
    $function$

```

### `public.handle_auth_user_updated`
```sql
CREATE OR REPLACE FUNCTION public.handle_auth_user_updated()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.users u
     SET email       = LOWER(TRIM(NEW.email)),
         "updatedAt" = NOW()
   WHERE u.id = NEW.id::text
     AND u.email IS DISTINCT FROM LOWER(TRIM(NEW.email));
  IF LOWER(TRIM(NEW.email)) IS DISTINCT FROM LOWER(TRIM(OLD.email)) THEN
    UPDATE public.stores s
       SET email = LOWER(TRIM(NEW.email)),
           "updatedAt" = NOW()
     WHERE s."userId"::text = NEW.id::text
       AND LOWER(TRIM(s.email)) = LOWER(TRIM(OLD.email));
  END IF;
  RETURN NEW;
END;
$function$

```

### `public.handle_new_user`
```sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
  VALUES (NEW.id::text, LOWER(TRIM(NEW.email)), 'user', true, COALESCE(NEW.created_at, NOW()), NOW())
  ON CONFLICT (id) DO UPDATE
    SET email = LOWER(TRIM(EXCLUDED.email)),
        "updatedAt" = NOW();
  RETURN NEW;
EXCEPTION WHEN unique_violation THEN
  UPDATE public.users
     SET id = NEW.id::text,
         email = LOWER(TRIM(NEW.email)),
         "updatedAt" = NOW()
   WHERE LOWER(TRIM(email)) = LOWER(TRIM(NEW.email));
  RETURN NEW;
END;
$function$

```

### `public.is_admin`
```sql
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_role TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;
  
  SELECT role INTO v_role
  FROM public.users
  WHERE id = auth.uid()::text;
  
  RETURN v_role IN ('admin', 'superadmin');
END;
$function$

```

### `public.is_public_store`
```sql
CREATE OR REPLACE FUNCTION public.is_public_store(p_store_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id::text = p_store_id
      AND s."isDisabled" = false
      AND s."deletedAt" IS NULL
  );
$function$

```

### `public.order_items_after_insert_stock`
```sql
CREATE OR REPLACE FUNCTION public.order_items_after_insert_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_committed BOOLEAN;
BEGIN
  SELECT "stockCommitted" INTO v_committed FROM public.orders WHERE id::text = NEW."orderId"::text;
  IF COALESCE(v_committed, false) THEN
    PERFORM public.deduct_item_stock(NEW.id::text);
  END IF;
  RETURN NEW;
END;
$function$

```

### `public.order_items_before_delete_stock`
```sql
CREATE OR REPLACE FUNCTION public.order_items_before_delete_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status TEXT;
BEGIN
  IF COALESCE(OLD."stockDeducted", 0) <= 0
     AND COALESCE(OLD."optionStockDeducted", '{}'::jsonb) = '{}'::jsonb THEN
    RETURN OLD;
  END IF;

  SELECT status::text INTO v_status FROM public.orders WHERE id::text = OLD."orderId"::text;
  IF v_status IN ('Confirmado', 'Cobrado', 'Enviado') THEN
    PERFORM public.restore_item_stock(OLD.id::text, false);
  END IF;
  RETURN OLD;
END;
$function$

```

### `public.order_items_before_insert_stock`
```sql
CREATE OR REPLACE FUNCTION public.order_items_before_insert_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW."stockDeducted" := 0;
  NEW."optionStockDeducted" := '{}'::jsonb;
  RETURN NEW;
END;
$function$

```

### `public.order_items_validate_price`
```sql
CREATE OR REPLACE FUNCTION public.order_items_validate_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_base     NUMERIC;
  v_extra    NUMERIC;
  v_jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
BEGIN
  NEW.quantity := GREATEST(1, COALESCE(NEW.quantity, 1));
  IF v_jwt_role = 'anon' AND NEW."productId" IS NOT NULL THEN
    SELECT p.price INTO v_base
      FROM public.products p
     WHERE p.id::text = NEW."productId"::text;
    IF FOUND THEN
      SELECT COALESCE(SUM(o.price), 0) INTO v_extra
        FROM public.product_variant_options o
       WHERE o.id::text = ANY (COALESCE(NEW."variantOptionIds", ARRAY[]::text[]));
      NEW.price := ROUND(v_base + v_extra, 2);
    END IF;
  END IF;
  RETURN NEW;
END;
$function$

```

### `public.order_status_commits_stock`
```sql
CREATE OR REPLACE FUNCTION public.order_status_commits_stock(p_status text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT p_status IN ('Confirmado', 'Cobrado', 'Enviado', 'Entregado');
$function$

```

### `public.orders_after_status_stock`
```sql
CREATE OR REPLACE FUNCTION public.orders_after_status_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
  v_new  TEXT := NEW.status::text;
BEGIN
  IF COALESCE(NEW."isTestOrder", false) THEN
    IF NEW."stockCommitted" THEN
      FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
        PERFORM public.restore_item_stock(v_item.id::text);
      END LOOP;
      UPDATE public.orders SET "stockCommitted" = false WHERE id::text = NEW.id::text;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW."isTestOrder" IS NOT DISTINCT FROM OLD."isTestOrder" THEN
    RETURN NEW;
  END IF;

  IF public.order_status_commits_stock(v_new) AND NOT NEW."stockCommitted" THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.deduct_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = true WHERE id::text = NEW.id::text;
  ELSIF v_new IN ('Pendiente', 'Cancelado', 'Rechazado') AND NEW."stockCommitted" THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = NEW.id::text LOOP
      PERFORM public.restore_item_stock(v_item.id::text);
    END LOOP;
    UPDATE public.orders SET "stockCommitted" = false WHERE id::text = NEW.id::text;
  END IF;
  RETURN NEW;
END;
$function$

```

### `public.orders_before_delete_stock`
```sql
CREATE OR REPLACE FUNCTION public.orders_before_delete_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
BEGIN
  IF OLD.status::text IN ('Confirmado', 'Cobrado', 'Enviado') THEN
    FOR v_item IN SELECT id FROM public.order_items WHERE "orderId"::text = OLD.id::text LOOP
      PERFORM public.restore_item_stock(v_item.id::text);
    END LOOP;
  END IF;
  RETURN OLD;
END;
$function$

```

### `public.orders_before_insert_stock`
```sql
CREATE OR REPLACE FUNCTION public.orders_before_insert_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
BEGIN
  IF v_jwt_role = 'anon' THEN
    NEW.status := 'Pendiente';
  ELSIF v_jwt_role <> '' AND NOT (public.owns_store(NEW."storeId"::text) OR public.is_admin()) THEN
    NEW.status := 'Pendiente';
  END IF;
  IF COALESCE(NEW."isTestOrder", false) THEN
    NEW."stockCommitted" := false;
  ELSE
    NEW."stockCommitted" := public.order_status_commits_stock(NEW.status::text);
  END IF;
  RETURN NEW;
END;
$function$

```

### `public.orders_sync_customer_stats`
```sql
CREATE OR REPLACE FUNCTION public.orders_sync_customer_stats()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."customerId" IS NOT NULL THEN
      PERFORM public.recompute_store_customer_stats(OLD."customerId");
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD."customerId" IS NOT NULL AND OLD."customerId" IS DISTINCT FROM NEW."customerId" THEN
      PERFORM public.recompute_store_customer_stats(OLD."customerId");
    END IF;
    IF NEW."customerId" IS NOT NULL THEN
      PERFORM public.recompute_store_customer_stats(NEW."customerId");
    END IF;
    RETURN NEW;
  ELSE
    IF NEW."customerId" IS NOT NULL THEN
      PERFORM public.recompute_store_customer_stats(NEW."customerId");
    END IF;
    RETURN NEW;
  END IF;
END;
$function$

```

### `public.owns_store`
```sql
CREATE OR REPLACE FUNCTION public.owns_store(p_store_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id::text = p_store_id
      AND s."userId"::text = auth.uid()::text
      AND s."deletedAt" IS NULL
  );
$function$

```

### `public.pay_plan_with_balance`
```sql
CREATE OR REPLACE FUNCTION public.pay_plan_with_balance(p_username text, p_amount numeric, p_tx_id text DEFAULT NULL::text, p_tx_title text DEFAULT NULL::text, p_plan_name text DEFAULT 'PLAN_INICIAL'::text, p_billing_cycle text DEFAULT 'mensual'::text, p_expiry_date timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_id TEXT := auth.uid()::text;
  v_store RECORD;
  v_plan_record RECORD;
  v_plan_id TEXT;
  v_new_balance NUMERIC;
  v_tx_id TEXT;
  v_expiry_timestamp TIMESTAMP WITH TIME ZONE;
  v_enum_plan "PlanName";
  v_enum_cycle "BillingCycle";
  v_cycle_lower TEXT;
  v_plan_key TEXT;
  v_product_limit INT;
  v_official_price NUMERIC;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Acceso denegado: Se requiere autenticación.';
  END IF;

  SELECT id, "userId", balance, username INTO v_store
  FROM public.stores
  WHERE LOWER(username) = LOWER(TRIM(p_username))
    AND "deletedAt" IS NULL
  LIMIT 1
  FOR UPDATE;

  IF v_store.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Tienda no encontrada con el identificador: ' || COALESCE(p_username, ''));
  END IF;

  IF NOT public.is_admin() AND v_store."userId" IS DISTINCT FROM v_caller_id THEN
    RAISE EXCEPTION 'Acceso denegado: No tienes permisos para administrar esta tienda.';
  END IF;

  IF LOWER(p_plan_name) LIKE '%premium%' THEN
    v_enum_plan := 'PLAN_PREMIUM'::"PlanName";
    v_plan_key := 'premium';
  ELSIF LOWER(p_plan_name) LIKE '%comercial%' THEN
    v_enum_plan := 'PLAN_COMERCIAL'::"PlanName";
    v_plan_key := 'comercial';
  ELSIF LOWER(p_plan_name) LIKE '%inicial%' THEN
    v_enum_plan := 'PLAN_INICIAL'::"PlanName";
    v_plan_key := 'inicial';
  ELSE
    v_enum_plan := 'PLAN_GRATUITO'::"PlanName";
    v_plan_key := 'gratuito';
  END IF;

  v_cycle_lower := LOWER(TRIM(COALESCE(p_billing_cycle, 'mensual')));
  IF v_cycle_lower = 'anual' THEN
    v_enum_cycle := 'anual'::"BillingCycle";
  ELSIF v_cycle_lower = 'trimestral' THEN
    v_enum_cycle := 'trimestral'::"BillingCycle";
  ELSE
    v_enum_cycle := 'mensual'::"BillingCycle";
  END IF;

  SELECT id, "productLimit", "monthlyRatePEN", "trimestralTotalPricePEN", "anualTotalPricePEN"
  INTO v_plan_record
  FROM public.plans
  WHERE LOWER("planKey") = v_plan_key
  LIMIT 1;

  IF v_plan_record.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Plan no encontrado en la base de datos.');
  END IF;

  v_plan_id := v_plan_record.id;
  v_product_limit := v_plan_record."productLimit";

  v_official_price := CASE
    WHEN v_enum_plan = 'PLAN_GRATUITO'::"PlanName" THEN 0
    WHEN v_enum_cycle = 'anual'::"BillingCycle" THEN COALESCE(v_plan_record."anualTotalPricePEN", 0)
    WHEN v_enum_cycle = 'trimestral'::"BillingCycle" THEN COALESCE(v_plan_record."trimestralTotalPricePEN", 0)
    ELSE COALESCE(v_plan_record."monthlyRatePEN", 0)
  END;

  IF p_amount IS NULL OR p_amount < v_official_price THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'El monto enviado (S/ ' || ROUND(COALESCE(p_amount, 0), 2)::TEXT || ') es menor al precio oficial del plan (S/ ' || ROUND(v_official_price, 2)::TEXT || ').'
    );
  END IF;

  IF v_enum_plan = 'PLAN_GRATUITO'::"PlanName" THEN
    v_expiry_timestamp := NULL;
  ELSIF p_expiry_date IS NOT NULL THEN
    v_expiry_timestamp := p_expiry_date;
  ELSE
    IF v_enum_cycle = 'anual' THEN
      v_expiry_timestamp := NOW() + INTERVAL '1 year';
    ELSIF v_enum_cycle = 'trimestral' THEN
      v_expiry_timestamp := NOW() + INTERVAL '3 months';
    ELSE
      v_expiry_timestamp := NOW() + INTERVAL '1 month';
    END IF;
  END IF;

  IF v_store.balance < p_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Saldo insuficiente. Tu saldo actual es S/ ' || ROUND(v_store.balance, 2)::TEXT || ' y el plan cuesta S/ ' || ROUND(p_amount, 2)::TEXT || '.'
    );
  END IF;

  PERFORM set_config('app.allow_balance_update', 'true', true);
  UPDATE public.stores
  SET balance = balance - p_amount,
      "updatedAt" = NOW()
  WHERE id = v_store.id
  RETURNING balance INTO v_new_balance;
  PERFORM set_config('app.allow_balance_update', 'false', true);

  v_tx_id := COALESCE(NULLIF(p_tx_id, ''), 'TX-' || FLOOR(100000 + RANDOM() * 900000)::TEXT);

  INSERT INTO public.balance_transactions (
    id, "storeId", type, title, amount, status, "planName", "approvedAt", "createdAt"
  ) VALUES (
    v_tx_id,
    v_store.id,
    'pago_plan'::"BalanceTransactionType",
    COALESCE(NULLIF(p_tx_title, ''), 'Pago ' || v_enum_plan::TEXT || ' (Saldo)'),
    -p_amount,
    'completado'::"BalanceTransactionStatus",
    v_enum_plan::TEXT,
    NOW()::TEXT,
    NOW()
  );

  INSERT INTO public.subscriptions (
    id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
  ) VALUES (
    'sub_' || v_store.id,
    v_store.id,
    v_enum_plan,
    v_enum_cycle,
    v_expiry_timestamp::TEXT,
    true,
    false,
    v_plan_id
  )
  ON CONFLICT ("storeId") DO UPDATE
  SET "planName" = EXCLUDED."planName",
      "billingCycle" = EXCLUDED."billingCycle",
      "planExpiryDate" = EXCLUDED."planExpiryDate",
      "planIsActive" = true,
      "isCancelled" = false,
      "planConfigId" = EXCLUDED."planConfigId";

  PERFORM public.sync_store_product_limits(v_store.id);

  RETURN jsonb_build_object(
    'success', true,
    'newBalance', v_new_balance,
    'txId', v_tx_id,
    'expiryDate', v_expiry_timestamp::TEXT,
    'planName', v_enum_plan::TEXT,
    'productLimit', v_product_limit
  );
END;
$function$

```

### `public.prevent_audit_log_modification`
```sql
CREATE OR REPLACE FUNCTION public.prevent_audit_log_modification()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Acción denegada: Los registros de auditoría son inmutables y no pueden modificarse ni eliminarse.';
END;
$function$

```

### `public.prevent_direct_store_balance_update`
```sql
CREATE OR REPLACE FUNCTION public.prevent_direct_store_balance_update()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  -- A. En INSERT: Si se intenta insertar un saldo distinto de 0 sin autorización, forzar a 0
  IF TG_OP = 'INSERT' THEN
    IF NEW.balance IS NOT NULL AND NEW.balance <> 0 THEN
      IF current_setting('app.allow_balance_update', true) IS DISTINCT FROM 'true' THEN
        NEW.balance := 0.00;
      END IF;
    ELSE
      NEW.balance := 0.00;
    END IF;
    RETURN NEW;
  END IF;

  -- B. En UPDATE: Bloquear absolutamente cualquier modificación de balance salvo que el flag transaccional esté activo
  IF TG_OP = 'UPDATE' THEN
    IF NEW.balance IS DISTINCT FROM OLD.balance THEN
      IF current_setting('app.allow_balance_update', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Acción denegada: Modificación directa de saldo no autorizada. Utilice los procedimientos autorizados del servidor.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$

```

### `public.prevent_user_privilege_escalation`
```sql
CREATE OR REPLACE FUNCTION public.prevent_user_privilege_escalation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (NEW.role::text IS DISTINCT FROM OLD.role::text
      OR NEW."isActive" IS DISTINCT FROM OLD."isActive") THEN
    -- auth.uid() NULL = SQL Editor / service_role (p. ej. promote_superadmin.sql)
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Acción denegada: no puedes modificar rol ni estado de la cuenta.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$

```

### `public.protect_store_admin_fields`
```sql
CREATE OR REPLACE FUNCTION public.protect_store_admin_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    BEGIN
      IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        IF NEW."isDisabled" IS DISTINCT FROM OLD."isDisabled"
           OR NEW."disabledReason" IS DISTINCT FROM OLD."disabledReason"
           OR NEW."adminNotes" IS DISTINCT FROM OLD."adminNotes"
           OR NEW."deletedAt" IS DISTINCT FROM OLD."deletedAt"
           OR NEW."userId" IS DISTINCT FROM OLD."userId" THEN
          RAISE EXCEPTION 'Acción denegada: estos campos solo los gestiona un administrador.';
        END IF;
      END IF;
      RETURN NEW;
    END;
    $function$

```

### `public.protect_user_auth_fields`
```sql
CREATE OR REPLACE FUNCTION public.protect_user_auth_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    BEGIN
      IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        IF NEW.email IS DISTINCT FROM OLD.email THEN
          RAISE EXCEPTION 'El correo se cambia desde la autenticación, no desde la tabla de usuarios.';
        END IF;
      END IF;
      RETURN NEW;
    END;
    $function$

```

### `public.recompute_store_customer_stats`
```sql
CREATE OR REPLACE FUNCTION public.recompute_store_customer_stats(p_customer_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_customer_id IS NULL OR TRIM(p_customer_id) = '' THEN
    RETURN;
  END IF;
  UPDATE public.store_customers sc
  SET
    "ordersCount" = sub.cnt,
    "totalSpent"  = sub.spent,
    "lastOrderAt" = sub.last_dt,
    "lastActivityAt" = CASE
      WHEN sub.last_dt IS NOT NULL AND (sc."lastActivityAt" IS NULL OR sub.last_dt > sc."lastActivityAt")
      THEN sub.last_dt
      ELSE sc."lastActivityAt"
    END,
    "updatedAt" = NOW()
  FROM (
    SELECT
      COUNT(o.id) FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      )::int AS cnt,
      COALESCE(SUM(o.amount) FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      ), 0.00)::numeric(10,2) AS spent,
      MAX(o."createdAt") FILTER (
        WHERE COALESCE(o."isTestOrder", false) = false
          AND o.status::text NOT IN ('Cancelado', 'Rechazado')
      ) AS last_dt
    FROM public.orders o
    WHERE o."customerId" = p_customer_id
  ) sub
  WHERE sc.id = p_customer_id;
END;
$function$

```

### `public.record_store_visit`
```sql
CREATE OR REPLACE FUNCTION public.record_store_visit(p_store_slug_or_id text, p_session_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_clean TEXT := LOWER(TRIM(COALESCE(p_store_slug_or_id, '')));
  v_store RECORD;
  v_uid TEXT := auth.uid()::text;
  v_clean_session TEXT := NULLIF(TRIM(COALESCE(p_session_key, '')), '');
  v_inserted_id TEXT;
BEGIN
  IF v_clean = '' THEN
    RETURN jsonb_build_object('success', false, 'recorded', false, 'error', 'Falta identificador de tienda');
  END IF;

  SELECT id, "userId", "isDisabled", "deletedAt"
  INTO v_store
  FROM public.stores
  WHERE "deletedAt" IS NULL
    AND (LOWER(username) = v_clean OR id::text = p_store_slug_or_id)
  ORDER BY CASE WHEN LOWER(username) = v_clean THEN 0 ELSE 1 END ASC
  LIMIT 1;

  IF v_store.id IS NULL OR v_store."isDisabled" = true THEN
    RETURN jsonb_build_object('success', false, 'recorded', false, 'reason', 'store_unavailable');
  END IF;

  -- Skip recording if the store owner is previewing their own store while authenticated
  IF v_uid IS NOT NULL AND v_store."userId"::text = v_uid THEN
    RETURN jsonb_build_object('success', true, 'recorded', false, 'reason', 'owner');
  END IF;

  IF v_clean_session IS NOT NULL THEN
    INSERT INTO public.store_visits ("storeId", "sessionKey", "visitedAt")
    VALUES (v_store.id, v_clean_session, NOW())
    ON CONFLICT ("storeId", "sessionKey") WHERE "sessionKey" IS NOT NULL DO NOTHING
    RETURNING id INTO v_inserted_id;
  ELSE
    INSERT INTO public.store_visits ("storeId", "sessionKey", "visitedAt")
    VALUES (v_store.id, NULL, NOW())
    RETURNING id INTO v_inserted_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'recorded', v_inserted_id IS NOT NULL,
    'id', v_inserted_id
  );
END;
$function$

```

### `public.register_store`
```sql
CREATE OR REPLACE FUNCTION public.register_store(p_username text, p_business_name text, p_category text DEFAULT 'General'::text, p_country text DEFAULT 'Perú'::text, p_whatsapp text DEFAULT ''::text, p_phone text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id TEXT := auth.uid()::text;
  v_user_email TEXT;
  v_clean_username TEXT := LOWER(TRIM(p_username));
  v_clean_business TEXT := TRIM(p_business_name);
  v_store_id TEXT := gen_random_uuid()::text;
  v_bonus NUMERIC := 15.00;
  v_free_plan_id TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Acceso denegado: Se requiere autenticación para crear una tienda.';
  END IF;
  IF LENGTH(v_clean_username) < 3 THEN
    RAISE EXCEPTION 'El enlace de la tienda debe tener al menos 3 caracteres.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.stores WHERE LOWER(username) = v_clean_username AND "deletedAt" IS NULL) THEN
    RAISE EXCEPTION 'El enlace "%" ya se encuentra registrado. Elige otro por favor.', v_clean_username;
  END IF;

  SELECT COALESCE("welcomeBonusPEN", 15.00) INTO v_bonus
  FROM public.saas_settings
  WHERE id = 'default'
  LIMIT 1;
  v_bonus := GREATEST(0, COALESCE(v_bonus, 15.00));

  SELECT email INTO v_user_email FROM auth.users WHERE id = auth.uid();
  IF v_user_email IS NULL THEN
    SELECT email INTO v_user_email FROM public.users WHERE id = v_user_id;
  END IF;

  INSERT INTO public.users (id, email, role, "isActive", "createdAt", "updatedAt")
  VALUES (v_user_id, LOWER(COALESCE(v_user_email, '')), 'user', true, NOW(), NOW())
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_free_plan_id FROM public.plans WHERE LOWER("planKey") = 'gratuito' LIMIT 1;

  PERFORM set_config('app.allow_balance_update', 'true', true);
  INSERT INTO public.stores (
    id, "userId", username, "businessName", description, category, keywords,
    country, "whatsappNumber", "isWhatsappVerified", "personalPhone", "isPersonalPhoneVerified",
    email, address, "highlightMessage", "isDisabled", "hasBusinessHours", "businessHoursTimezone",
    "primaryColor", balance, "createdAt", "updatedAt"
  ) VALUES (
    v_store_id, v_user_id, v_clean_username, v_clean_business,
    'Bienvenido a ' || v_clean_business || '. Explora nuestro catálogo y haz pedidos por WhatsApp.',
    COALESCE(NULLIF(p_category, ''), 'General'),
    COALESCE(NULLIF(p_category, ''), 'General'),
    COALESCE(NULLIF(p_country, ''), 'Perú'),
    COALESCE(p_whatsapp, ''),
    true,
    COALESCE(NULLIF(p_phone, ''), COALESCE(p_whatsapp, '')),
    true,
    LOWER(COALESCE(v_user_email, '')),
    '',
    '¡Bienvenido a nuestra tienda online!',
    false,
    false,
    'America/Lima',
    '#1e5144',
    v_bonus,
    NOW(),
    NOW()
  );

  INSERT INTO public.subscriptions (
    id, "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId"
  ) VALUES (
    'sub_' || v_store_id,
    v_store_id,
    'PLAN_GRATUITO'::"PlanName",
    'mensual'::"BillingCycle",
    NULL,
    true,
    false,
    COALESCE(v_free_plan_id, 'plan_gratuito')
  );

  IF v_bonus > 0 THEN
    INSERT INTO public.balance_transactions (
      id, "storeId", type, title, amount, status, "approvedAt", "adminNotes", "createdAt"
    ) VALUES (
      'tx_bono_' || SUBSTRING(v_store_id FROM 1 FOR 8),
      v_store_id,
      'recarga_manual_admin'::"BalanceTransactionType",
      'Bono promocional de bienvenida',
      v_bonus,
      'completado'::"BalanceTransactionStatus",
      NOW()::text,
      'Acreditación automática por registro de tienda en plataforma.',
      NOW()
    );
  END IF;

  IF p_category IS NOT NULL AND TRIM(p_category) <> '' THEN
    INSERT INTO public.categories (id, "storeId", name, "sortOrder")
    VALUES (gen_random_uuid()::text, v_store_id, TRIM(p_category), 0)
    ON CONFLICT ("storeId", name) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'username', v_clean_username,
    'storeId', v_store_id,
    'initialBalance', v_bonus
  );
END;
$function$

```

### `public.restore_item_stock`
```sql
CREATE OR REPLACE FUNCTION public.restore_item_stock(p_item_id text, p_clear_item boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item RECORD;
  v_opt  RECORD;
BEGIN
  IF p_clear_item THEN
    SELECT id, "productId", "stockDeducted", "optionStockDeducted" INTO v_item
      FROM public.order_items WHERE id::text = p_item_id FOR UPDATE;
  ELSE
    SELECT id, "productId", "stockDeducted", "optionStockDeducted" INTO v_item
      FROM public.order_items WHERE id::text = p_item_id;
  END IF;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_item."productId" IS NOT NULL AND v_item."stockDeducted" > 0 THEN
    UPDATE public.products
       SET "stockQuantity" = "stockQuantity" + v_item."stockDeducted",
           "hasStock"      = true,
           "updatedAt"     = NOW()
     WHERE id::text = v_item."productId"::text
       AND "stockQuantity" IS NOT NULL;
  END IF;

  FOR v_opt IN SELECT key, value FROM jsonb_each_text(COALESCE(v_item."optionStockDeducted", '{}'::jsonb)) LOOP
    UPDATE public.product_variant_options
       SET "stockQuantity" = "stockQuantity" + v_opt.value::int
     WHERE id::text = v_opt.key
       AND "hasStock" = true
       AND "stockQuantity" IS NOT NULL;
  END LOOP;

  IF v_item."productId" IS NOT NULL
     AND (v_item."stockDeducted" > 0 OR COALESCE(v_item."optionStockDeducted", '{}'::jsonb) <> '{}'::jsonb) THEN
    UPDATE public.products SET "updatedAt" = NOW() WHERE id::text = v_item."productId"::text;
  END IF;

  IF p_clear_item
     AND (COALESCE(v_item."stockDeducted", 0) > 0 OR COALESCE(v_item."optionStockDeducted", '{}'::jsonb) <> '{}'::jsonb) THEN
    UPDATE public.order_items
       SET "stockDeducted" = 0, "optionStockDeducted" = '{}'::jsonb
     WHERE id::text = p_item_id;
  END IF;
END;
$function$

```

### `public.sanitize_feedback_insert`
```sql
CREATE OR REPLACE FUNCTION public.sanitize_feedback_insert()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW."userId" := auth.uid()::text;
  ELSE
    NEW."userId" := NULL;
  END IF;
  RETURN NEW;
END;
$function$

```

### `public.sync_chatbot_conv_to_customer`
```sql
CREATE OR REPLACE FUNCTION public.sync_chatbot_conv_to_customer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF pg_trigger_depth() > 1 OR NEW."customerId" IS NULL THEN
    RETURN NEW;
  END IF;
  IF (
    NEW."customerName" IS DISTINCT FROM OLD."customerName"
    OR NEW."contactEmail" IS DISTINCT FROM OLD."contactEmail"
    OR NEW."contactCountry" IS DISTINCT FROM OLD."contactCountry"
    OR NEW."contactLanguage" IS DISTINCT FROM OLD."contactLanguage"
    OR NEW.unsubscribed IS DISTINCT FROM OLD.unsubscribed
    OR NEW."contactPermission" IS DISTINCT FROM OLD."contactPermission"
  ) THEN
    UPDATE public.store_customers
    SET
      name = CASE WHEN COALESCE(TRIM(NEW."customerName"), '') <> '' THEN TRIM(NEW."customerName") ELSE name END,
      email = COALESCE(NEW."contactEmail", email),
      country = COALESCE(NEW."contactCountry", country),
      language = COALESCE(NEW."contactLanguage", language),
      "optInStatus" = CASE
        WHEN NEW.unsubscribed = true OR NEW."contactPermission" = false THEN 'de_baja'::"ContactOptInStatus"
        WHEN "optInStatus" = 'de_baja'::"ContactOptInStatus" AND NEW.unsubscribed = false AND NEW."contactPermission" = true THEN 'sin_confirmar'::"ContactOptInStatus"
        ELSE "optInStatus"
      END,
      "updatedAt" = NOW()
    WHERE id = NEW."customerId";
  END IF;
  RETURN NEW;
END;
$function$

```

### `public.sync_store_customer_to_convs`
```sql
CREATE OR REPLACE FUNCTION public.sync_store_customer_to_convs()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;
  IF (
    NEW.name IS DISTINCT FROM OLD.name
    OR NEW.email IS DISTINCT FROM OLD.email
    OR NEW.country IS DISTINCT FROM OLD.country
    OR NEW.language IS DISTINCT FROM OLD.language
    OR NEW."optInStatus" IS DISTINCT FROM OLD."optInStatus"
  ) THEN
    UPDATE public.chatbot_conversations
    SET
      "customerName" = COALESCE(NULLIF(TRIM(NEW.name), ''), "customerName"),
      "contactEmail" = NEW.email,
      "contactCountry" = NEW.country,
      "contactLanguage" = NEW.language,
      unsubscribed = (NEW."optInStatus" = 'de_baja'::"ContactOptInStatus"),
      "contactPermission" = (NEW."optInStatus" <> 'de_baja'::"ContactOptInStatus"),
      "updatedAt" = NOW()
    WHERE "customerId" = NEW.id;
  END IF;
  RETURN NEW;
END;
$function$

```

### `public.sync_store_product_limits`
```sql
CREATE OR REPLACE FUNCTION public.sync_store_product_limits(p_store_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sub RECORD;
  v_plan RECORD;
  v_plan_key TEXT;
  v_limit INT;
  v_total_prods INT;
  v_archived_count INT := 0;
BEGIN
  SELECT "planName", "planIsActive", "isCancelled", "planConfigId"
  INTO v_sub
  FROM public.subscriptions
  WHERE "storeId" = p_store_id
  LIMIT 1;

  IF NOT FOUND
     OR v_sub."isCancelled" = true
     OR v_sub."planIsActive" = false
     OR v_sub."planName"::text = 'PLAN_GRATUITO' THEN
    v_plan_key := 'gratuito';
  ELSE
    v_plan_key := LOWER(REPLACE(v_sub."planName"::text, 'PLAN_', ''));
  END IF;

  SELECT id, "productLimit"
  INTO v_plan
  FROM public.plans
  WHERE (v_plan_key <> 'gratuito' AND v_sub."planConfigId" IS NOT NULL AND id = v_sub."planConfigId")
     OR LOWER("planKey") = v_plan_key
  ORDER BY CASE WHEN id = v_sub."planConfigId" THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_plan.id IS NOT NULL THEN
    v_limit := v_plan."productLimit";
  ELSIF v_plan_key = 'premium' THEN
    v_limit := NULL;
  ELSE
    v_limit := 25;
  END IF;

  SELECT COUNT(*) INTO v_total_prods FROM public.products WHERE "storeId" = p_store_id;

  IF v_limit IS NULL THEN
    UPDATE public.products
    SET "isArchived" = false
    WHERE "storeId" = p_store_id AND "isArchived" = true;
  ELSE
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, "sortOrder" ASC, id ASC) AS rn
      FROM public.products
      WHERE "storeId" = p_store_id
    )
    UPDATE public.products p
    SET "isArchived" = (r.rn > v_limit)
    FROM ranked r
    WHERE p.id = r.id;

    SELECT COUNT(*) INTO v_archived_count
    FROM public.products
    WHERE "storeId" = p_store_id AND "isArchived" = true;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'storeId', p_store_id,
    'effectiveLimit', v_limit,
    'totalProducts', v_total_prods,
    'archivedCount', v_archived_count
  );
END;
$function$

```

### `public.touch_product_from_variant`
```sql
CREATE OR REPLACE FUNCTION public.touch_product_from_variant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE pid text;
BEGIN
  pid := COALESCE(NEW."productId", OLD."productId");
  UPDATE public.products SET "updatedAt" = now() WHERE id::text = pid;
  RETURN COALESCE(NEW, OLD);
END $function$

```

### `public.touch_product_from_variant_option`
```sql
CREATE OR REPLACE FUNCTION public.touch_product_from_variant_option()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE vid text;
BEGIN
  vid := COALESCE(NEW."variantId", OLD."variantId");
  UPDATE public.products p SET "updatedAt" = now()
  WHERE p.id::text = (SELECT v."productId" FROM public.product_variants v WHERE v.id::text = vid);
  RETURN COALESCE(NEW, OLD);
END $function$

```

### `public.track_order`
```sql
CREATE OR REPLACE FUNCTION public.track_order(p_order_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order RECORD;
  v_items JSONB;
  v_store JSONB;
  v_step  INT;
BEGIN
  SELECT o.*
    INTO v_order
    FROM public.orders o
    JOIN public.stores s ON s.id::text = o."storeId"::text
   WHERE o.id::text = upper(btrim(p_order_id))
     AND s."deletedAt" IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Pedido no encontrado. Verifica el código del pedido.');
  END IF;

  v_step := CASE v_order.status::text
    WHEN 'Pendiente'  THEN 1
    WHEN 'Confirmado' THEN 2
    WHEN 'Cobrado'    THEN 3
    WHEN 'Enviado'    THEN 4
    WHEN 'Entregado'  THEN 5
    WHEN 'Historico'  THEN 5
    ELSE -1
  END;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', oi.id,
           'name', oi.name,
           'price', oi.price,
           'quantity', oi.quantity
         ) ORDER BY oi.id), '[]'::jsonb)
    INTO v_items
    FROM public.order_items oi
   WHERE oi."orderId"::text = v_order.id::text;

  SELECT jsonb_build_object(
           'id', s.id,
           'username', s.username,
           'businessName', s."businessName",
           'whatsappNumber', s."whatsappNumber",
           'logoUrl', s."logoUrl",
           'primaryColor', s."primaryColor"
         )
    INTO v_store
    FROM public.stores s
   WHERE s.id::text = v_order."storeId"::text;

  RETURN jsonb_build_object(
    'success', true,
    'order', jsonb_build_object(
      'id', v_order.id,
      'status', CASE WHEN v_order.status::text = 'Historico' THEN 'Histórico' ELSE v_order.status::text END,
      'rawStatus', v_order.status::text,
      'step', v_step,
      'isCancelled', v_order.status::text IN ('Cancelado', 'Rechazado'),
      'isTerminal', v_order.status::text IN ('Entregado', 'Cancelado', 'Rechazado', 'Historico'),
      'amount', v_order.amount,
      'currency', COALESCE(v_order.currency, 'PEN'),
      'deliveryMethod', v_order."deliveryMethod",
      'paymentMethod', v_order."paymentMethod",
      'createdAt', v_order."createdAt",
      'items', v_items,
      'store', v_store
    )
  );
END;
$function$

```

### `public.validate_order_insert`
```sql
CREATE OR REPLACE FUNCTION public.validate_order_insert()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.amount IS NOT NULL AND NEW.amount < 0 THEN
    RAISE EXCEPTION 'El monto total del pedido no puede ser negativo.';
  END IF;
  RETURN NEW;
END;
$function$

```

