# FASE 0 — Mapa de Arquitectura y Módulos de la Plataforma

> **Alcance del documento**: Relevamiento de solo lectura sobre el estado real actual del repositorio (`src/**`, `server/**`, `server.ts`, `prisma/schema.prisma`, `prisma/migrations/**`). No modifica código ni comportamiento. Todas las afirmaciones citan `archivo:línea` verificados.
>
> **Nota de estado real**: El repositorio ya cuenta con el núcleo modular de Fase 2 (`server/core/*`, documentado en `docs/ARQUITECTURA_MODULOS.md`) y la extracción inicial de 12 módulos en `server/modules/*` (`server/modules/index.ts:21-38`). Sin embargo, `server/chatbot/chatbotRouter.ts` (5 307 líneas) sigue monolítico, `/api/store/settings` permanece en `server.ts:2525-2745`, las `tools` declaradas en `server/modules/*/index.ts` aún no están conectadas a `server/chatbot/aiEngine.ts` (no existe `server/agent/`), y la normalización de BD (Fase 4) aún no se ha ejecutado.

---

## 1. Visión General de la Arquitectura

La aplicación corre sobre Express (`server.ts`, 3 900 líneas) + React 19 / Vite (`src/App.tsx`, 2 098 líneas) + PostgreSQL/Supabase con Prisma ORM (55 modelos declarados en `prisma/schema.prisma`, 1 488 líneas) y 1 tabla creada fuera de `schema.prisma` (`chatbot_agent_configs` en `prisma/migrations/20261210000000_chatbot_agent_config_persistence/migration.sql:2-11` y `server/chatbot/chatbotStoreRepo.ts:2496-2515`).

### Superficies principales
1. **Núcleo Modular (`server/core/`) y Registro (`server/modules/index.ts`)**:
   - `server/core/types.ts` (295 líneas): contrato `PlatformModule`, permisos granulares (`ModulePermission`), `ModuleToolDefinition`, `DomainEventMap` (7 eventos tipados).
   - `server/core/eventBus.ts`: `TypedDomainEventBus` (`domainEventBus`) con aislamiento de fallos por suscriptor.
   - `server/core/featureFlags.ts`: resolución por plan (`PlanConfig`/`Subscription`), `SaasSetting` y toggles de `ChatbotConfig`.
   - `server/core/registry.ts`: `PlatformModuleRegistry` (`moduleRegistry`), expone `getAgentCatalogForStore` (`registry.ts:200`) y `executeToolForStore` (`registry.ts:243`), **actualmente sin invocadores activos en `aiEngine.ts`**.
   - `server/modules/index.ts:21-38`: `registerAllPlatformModules()` registra 12 módulos (invocado en `server.ts:3807`).
2. **Backend Express (`server.ts` + routers por módulo)**:
   - `server.ts` (3 900 líneas): middleware de auth/tenant (`server.ts:496`), webhooks tempranos de chatbot (`145-146`), media R2/privada (`1746-1908`), `GET /api/app-version` (`2451`), `GET /api/rubros` (`2471`), `GET /api/store/:slug` (`2491`), `POST /api/store/settings` (`2525-2745`), auth `/api/auth/*` (`2843-3756`), y montaje de los routers modulares (`2459-2840` y `3759-3803`).
   - Routers modulares activos en `server/modules/*`: `plans_billing`, `shipping_payments`, `caja`, `orders`, `reports`, `catalog`, `promotions`, `mi_web`, `admin_saas`, `crm`, `campaigns`.
   - Re-exports de transición aún presentes en raíz de `server/`: `server/crmRouter.ts` (10 líneas) y `server/campaignsRouter.ts` (11 líneas).
   - `server/chatbot/chatbotRouter.ts` (5 307 líneas, montado en `/api/chatbot` y `/api/admin/chatbot` en `server.ts:3781-3782`, más webhooks en `145-146`): aún concentra webhooks, evolución QR, SSE, inbox, media, reglas, creación paralela de pedidos y simulación IA.
   - `server/maintenanceAudit.ts` (2 168 líneas): auditoría y limpieza de R2 y huérfanos en BD.
3. **Frontend SPA (`src/App.tsx` + `src/views/**` + `src/services/**`)**:
   - Carga inicial y sincronización vía `src/services/storeService.ts` (4 189 líneas) + Supabase Realtime (`src/hooks/useLiveSync.ts`).
   - Persistencia híbrida en `src/services/workspaceConfigService.ts` (1 666 líneas): de 13 secciones del workspace, **solo 7 sincronizan con `/api/chatbot/agent-config`** (`BACKEND_SYNC_SECTIONS` en `workspaceConfigService.ts:1099-1107`); las otras 6 viven únicamente en `localStorage`.
   - Motor de IA **duplicado** en cliente (`src/services/agentEngineService.ts`, 615 líneas, heurístico regex para simulación local) y servidor (`server/chatbot/aiEngine.ts`, 3 813 líneas, máquina de estados + `aiProvider.ts`).

---

## 2. Inventario de Módulos Detectados

| # | Módulo (`key` en `registry`) | Router / Entrada Backend | Vistas Frontend Principales | Tablas Prisma / SQL |
|---|---|---|---|---|
| 1 | Catálogo y Variantes (`catalog`) | `server/modules/catalog/` (`catalogRouter.ts:55-446`, `catalogService.ts`) | `ProductsView.tsx`, `AddProductDrawer.tsx` | `Category`, `Product`, `ProductVariant`, `ProductVariantOption` |
| 2 | Promociones y Descuentos (`promotions`) | `server/modules/promotions/` (`promotionsRouter.ts:49-218`, `promotionsService.ts`) | `PromotionsView.tsx` | `Promotion`, `PromotionProduct`, `PromotionCategory`, `PromotionHistory` |
| 3 | Pedidos y Tracking (`orders`) | `server/modules/orders/` (`ordersRouter.ts:62-503`, `ordersService.ts`) | `orders/PedidosModule.tsx`, `OrderTrackingView.tsx` | `Order`, `OrderItem`, `OrderHistory` |
| 4 | Caja / POS (`caja`) | `server/modules/caja/` (`cajaRouter.ts:41-172`, `cajaService.ts`) | `CajaView.tsx` | `Store` (`cajaAsk*`), `StoreCustomer`, `Order` |
| 5 | CRM y Segmentos (`crm`) | `server/modules/crm/` (`crmRouter.ts:86-890`, `crmService.ts`) | `ContactsView.tsx`, `contacts/*` | `StoreCustomer`, `StoreCustomerTag`, `StoreCustomerEvent`, `ContactCustomField`, `StoreCustomerFieldValue`, `ContactSegment*`, `ChatbotTag` |
| 6 | Campañas y Plantillas (`campaigns`) | `server/modules/campaigns/` (`campaignsRouter.ts`, `campaignsService.ts`) | `CampaignsView.tsx`, `campaigns/*` | `Campaign`, `CampaignRecipient`, `CampaignTemplate*`, `CampaignCustomColumn`, `ChatbotConfig` |
| 7 | Chatbot, Inbox y Vendedor IA (`chatbot`) | `server/chatbot/chatbotRouter.ts` + `server/modules/chatbot/` + `server.ts:145-146` | `ChatbotView.tsx`, `chatbot/*`, `settings/Seller*`, `ExtraChannelsAndCatalogView.tsx` | `ChatbotConfig`, `ChatbotChannelConfig`, `ChatbotPauseRule`, `ChatbotTag`, `ChatbotConversation*`, `ChatbotMessage`, `ChatbotTemplate`, `ChatbotPaymentRequest`, `chatbot_agent_configs` *(fuera de Prisma)* |
| 8 | Comentarios IG / TikTok *(sin módulo backend)* | *(Sin backend)* | `ComentariosView.tsx` | *(Solo `localStorage` vía `workspaceConfigService.ts`)* |
| 9 | Mi Web / Storefront (`mi_web`) | `server/modules/mi_web/` (`miWebRouter.ts:53-183`) + `server.ts:2491` | `MiWebView.tsx`, `miweb/*` | `Store` (`webBuilderDraft`/`Published`, tema), `Category`, `Product`, `DaySchedule`, `Shipping*`, `StorePaymentConfig` |
| 10 | Envíos, Horarios y Pagos (`shipping_payments`) | `server/modules/shipping_payments/` (`shippingPaymentsRouter.ts:28-67`) + `server.ts:2525-2745` | `settings/EnviosYPlazosView.tsx`, `MetodosDePagoView.tsx`, `SettingsView.tsx` | `DaySchedule`, `TimeRange`, `ShippingZone*`, `ShippingDeliveryType`, `ShippingSchedulePromise`, `ShippingPickup*`, `StoreShippingIntegration`, `StorePaymentConfig`, `StoreManualPaymentMethod` |
| 11 | Reportes y Visitas (`reports`) | `server/modules/reports/` (`reportsRouter.ts:39-208`, `reportsService.ts`) | `ReportsView.tsx`, `HomeView.tsx` | `StoreVisit`, `Order`, `Product`, `Promotion` |
| 12 | Planes, Suscripciones y Saldo (`plans_billing`) | `server/modules/plans_billing/` (`plansBillingRouter.ts:45-231`, `plansBillingService.ts`) | `PlansView.tsx`, `components/BalanceModal.tsx` | `PlanConfig`, `Subscription`, `BalanceTransaction`, `SaasSetting`, `Store.balance` |
| 13 | Portal Admin SaaS, Novedades y Feedback (`admin_saas`) | `server/modules/admin_saas/` (`adminSaasRouter.ts:85-812`, `adminSaasService.ts`) + `chatbotRouter.ts:4974` + `maintenanceAudit.ts` | `admin/AdminPortalView.tsx`, `admin/*`, `HomeView.tsx`, `PromoteView.tsx` | Todas + `AdminAuditLog`, `SaasSetting`, `BusinessCategory`, `User`, `Feedback`, `NewsItem` |
| 14 | Infraestructura Transversal (Auth, R2, Negocio, Integraciones) | `server.ts:1746-1908, 2451-2490, 2843-3756` | `LoginView.tsx`, `SignupView.tsx`, `WelcomeView.tsx`, `IntegrationsView.tsx`, `settings/BusinessConfigView.tsx` | `User`, `Store`, Cloudflare R2 / encriptación (`server/privateMediaCrypto.ts`) |

---

## 3. Fichas Detalladas por Módulo

---

### Módulo 1: Catálogo y Variantes (`catalog`)

- **Pantallas y servicios del front**:
  - `src/views/ProductsView.tsx` (listado, drag-and-drop de categorías/productos, filtros por SKU/barcode `ProductsView.tsx:1047`, edición masiva de dimensiones, exportación/importación CSV/Excel planilla, ordenamiento persistido en `localStorage` `ProductsView.tsx:298-317`).
  - `src/views/AddProductDrawer.tsx` (alta/edición, imágenes, `price`/`previousPrice`, variantes `una`/`ilimitadas`/`definir`, stock por producto y por opción, SKU, barcode, dimensiones).
  - `src/services/storeService.ts`: `syncProductToSupabase`, `syncProductsBulkToSupabase`, `deleteProductFromSupabase`, `addCategoryToSupabase`, `syncCategoryRenameToSupabase`, `syncCatalogOrderToSupabase`.
- **Endpoints, servicios y tools**:
  - Router (`server/modules/catalog/catalogRouter.ts`): `POST /api/products/delete` (`55`), `POST /api/products/sync` (`129`), `POST /api/products/bulk-sync` (`282`), `POST /api/catalog/reorder` (`327`), `POST /api/categories` (`375`), `POST /api/categories/rename` (`410`).
  - Servicios (`server/modules/catalog/catalogService.ts`): `deleteCatalogProduct` (`27`), `syncCatalogProduct` (`95`), `bulkSyncCatalogProducts` (`498`), `reorderCatalog` (`891`), `createCategory` (`995`), `renameCategory` (`1017`), `listCatalogProducts` (`1033`), `adjustCatalogPricesByPercent` (`1096`), `updateProductStatusOrStock` (`1200`).
  - Tools declaradas (`server/modules/catalog/index.ts:39-190`): `catalog_list_products`, `catalog_update_prices_percent`, `catalog_set_product_status_or_stock`.
  - Emite eventos `product.price_changed` y `product.stock_changed` vía `domainEventBus.emit` (`catalogService.ts:453, 475, 845, 865, 1172, 1257`).
- **Tablas que lee y escribe**: `categories` (`schema.prisma:158-171`), `products` (`174-212`), `product_variants` (`215-229`), `product_variant_options` (`232-247`), más lectura de `subscriptions` + `plans` para validar `productLimit`.
- **Configuraciones que expone**: `PlanConfig.productLimit`, `Store.groupingMode`/`layoutBlock`/`hideDecimals`, `manageStock`, `hasStock`, `stockQuantity`, `isArchived`, `isFeatured`, `badges`.
- **Dependencias con otros módulos**: Pedidos/Caja (stock y precios), Promociones (`PromotionProduct`, `PromotionCategory`), Chatbot (`storeContext.ts`), Mi Web (`miWebRouter.ts:95`), R2.
- **Lógica pendiente de desacoplar / unificar**:
  - `catalogRouter.ts` todavía no usa esquemas Zod compartidos para todas sus entradas; falta historial de precios/stock (`product_price_history`, `stock_movements`) al emitir `product.price_changed`/`product.stock_changed` (hoy `subscribesTo: {}`).
  - `catalog_update_prices_percent` y `catalog_set_product_status_or_stock` existen como tools pero no están conectadas al LLM en `aiEngine.ts`.

---

### Módulo 2: Promociones y Descuentos (`promotions`)

- **Pantallas y servicios del front**: `src/views/PromotionsView.tsx`, `src/services/promotionService.ts`.
- **Endpoints, servicios y tools**:
  - Router (`server/modules/promotions/promotionsRouter.ts`): `GET /api/promotions` (`49`), `POST /api/promotions` (`73`), `POST /api/promotions/undo` (`106`), `PATCH /api/promotions/:id` (`141`), `DELETE /api/promotions/:id` (`179`).
  - Servicios (`server/modules/promotions/promotionsService.ts`): `listStorePromotionsAndHistory` (`97`), `upsertPromotionRecord` (`125`), `savePromotionWithHistory` (`345`), `undoPromotionHistoryEntry` (`395`), `togglePromotionActiveStatus` (`444`), `deletePromotionRecord` (`509`), `listStorePromotionsForAgent` (`548`).
  - Tools (`server/modules/promotions/index.ts:50-241`): `promotions_list`, `promotions_create_or_update`, `promotions_toggle_status`. Emite `promotion.activated` (`promotionsService.ts:371, 486`).
- **Tablas que lee y escribe**: `promotions` (`schema.prisma:1006-1036`), `promotion_products` (`1039-1052`), `promotion_categories` (`1055-1067`), `promotion_history` (`1070-1084`), lectura de `orders` (`promotionId`).
- **Configuraciones que expone**: `code`, `type` (`descuento`/`2x1`/`regalo`), `discountMode` (`porcentaje`/`monto_fijo`), `discountValue`, `minPurchase`, `maxDiscountCap`, `buyQuantity`/`payQuantity`, `giftDescription`, `scope`, `tagFilterMode`, `firstPurchaseOnly`, `startDate`/`endDate`, `maxTotalUses`/`maxUsesPerCustomer`.
- **Dependencias con otros módulos**: Pedidos, Caja POS, Mi Web, Chatbot (`storeContext.ts:49-78`).
- **Lógica mezclada / duplicada verificada**:
  - **Desacople incompleto**: `server/modules/orders/ordersService.ts:1045-1075` sigue evaluando cupones inline consultando directamente `prisma.promotion.findFirst` con `type: 'descuento'` fijo, ignorando `2x1`, `regalo`, `scope` por producto/categoría, `firstPurchaseOnly`, `maxTotalUses` y `maxUsesPerCustomer`.
  - La ruta de creación de pedidos en `server/chatbot/chatbotRouter.ts:1988-2075` omite validación de promociones y no guarda `promotionId` ni `discountAmount`.
  - `server/chatbot/storeContext.ts:49-78` sigue separando la misma tabla `Promotion` en `ChatbotActivePromotion` y `ChatbotPromoCode`.

---

### Módulo 3: Pedidos y Tracking Público (`orders`)

- **Pantallas y servicios del front**:
  - `src/views/orders/PedidosModule.tsx`, `OrderDetailModal.tsx`, `ManualOrderModal.tsx`, `OrdersExportPdfModal.tsx`, `orderHelpers.ts`.
  - `src/views/OrderTrackingView.tsx` (polling cada 15s a `/api/orders/track/:orderId`).
  - `src/services/storeService.ts`: `createOrderInSupabase`, `updateOrderStatusInBackend`, `bulkUpdateOrderStatusInBackend`, `patchOrderInBackend`, `deleteOrderFromSupabase`.
- **Endpoints, servicios y tools**:
  - Router (`server/modules/orders/ordersRouter.ts`): `POST /api/orders/status` (`62`), `POST /api/orders/bulk-status` (`117`), `PATCH /api/orders/:id` (`168`), `POST /api/orders/delete` (`220`), `GET /api/orders/track/:orderId` (`316`), `POST /api/orders` (`413`).
  - Servicios (`server/modules/orders/ordersService.ts`): `applyOrderStatusTransition` (`209`), `bulkApplyOrdersStatusTransition` (`463`), `patchFullOrder` (`825`), `createFullOrder` (`1559` impl), `listStoreOrdersForAgent` (`1559`), `getOrderDetailForAgent` (`1629`), `updateOrderStatusForAgent` (`1654`).
  - Tools (`server/modules/orders/index.ts:63-242`): `orders_list`, `orders_get_detail`, `orders_update_status`. Emite `order.created`, `order.status_changed`, `contact.updated` (`ordersService.ts:326, 439, 801, 1516, 1530`).
- **Tablas que lee y escribe**: `orders` (`schema.prisma:276-340`), `order_items` (`496-515`), `order_history` (`518-532`), triggers SQL sobre `products`/`product_variant_options` y `store_customers`. Lee `shipping_zones`, `shipping_delivery_types`, `promotions`, `store_payment_configs`.
- **Configuraciones que expone**: `workflowStage` (8 etapas), `paymentCondition` (5 condiciones), `additionalFieldValues` (`Json`), `salesChannel` / `orderOrigin`.
- **Lógica duplicada / inconsistencias verificadas**:
  - **Doble ruta de creación de pedidos**: `server/chatbot/chatbotRouter.ts:1988-2075` sigue ejecutando `prisma.order.create` directo con `generateOrderCode` y sufijo aleatorio (`177500 + Date.now() % 80000`), saltándose `ordersService.createFullOrder` (`ordersService.ts:825-1557`), la validación de montos mínimos, cálculo de tarifas `ShippingZone`, validación de cupones y `domainEventBus.emit('order.created')`.
  - `OrderTrackingView.tsx:52-58` sigue mapeando 5 estados legacy (`Pendiente`, `Confirmado`, `Cobrado`, `Enviado`, `Entregado`) frente a las 8 etapas `OrderWorkflowStage` (`schema.prisma:790-799`).

---

### Módulo 4: Caja / POS (`caja`)

- **Pantallas y servicios del front**: `src/views/CajaView.tsx`, `src/services/storeService.ts` (`saveCajaFieldsToDB`).
- **Endpoints, servicios y tools**:
  - Router (`server/modules/caja/cajaRouter.ts`): `PATCH /api/caja/settings` (`41`), `GET /api/caja/customers` (`86`), `POST /api/caja/customers` (`119`), más reutilización de `POST /api/orders` desde `CajaView`.
  - Servicios (`server/modules/caja/cajaService.ts`): `getCajaSettings` (`10`), `updateCajaSettings` (`26`), `listCajaCustomers` (`59`), `upsertCajaCustomer` (`72`), `getCajaSalesSummaryForAgent` (`169`).
  - Tools (`server/modules/caja/index.ts:37-113`): `caja_get_settings`, `caja_update_settings`, `caja_sales_summary`. Emite `contact.updated` (`cajaService.ts:144`).
- **Tablas que lee y escribe**: `stores` (`cajaAskName`, `cajaAskEmail`, `cajaAskNote` en `schema.prisma:70-72`), `store_customers`, `orders`, `order_items`, `order_history`.
- **Lógica duplicada**: `upsertCajaCustomer` (`cajaService.ts:72-167`) duplica la lógica de búsqueda/creación de `StoreCustomer` respecto a `server/modules/crm/crmService.ts` y `chatbotRouter.ts:1995-2025`.

---

### Módulo 5: CRM (Contactos, Etiquetas, Campos Personalizados y Segmentos) (`crm`)

- **Pantallas y servicios del front**: `src/views/ContactsView.tsx`, `src/views/contacts/ContactDetailView.tsx`, `CrmModals.tsx`, `segmentEngine.ts`, `src/services/contactService.ts` (596 líneas).
- **Endpoints, servicios y tools**:
  - Router (`server/modules/crm/crmRouter.ts`): `GET /` (`86`), `POST /` (`101`), `POST /import` (`215`), `PATCH /:id` (`340`), `DELETE /:id` (`516`), `POST /bulk` (`540`), `POST /:id/tags` (`625`), `DELETE /:id/tags/:tagId` (`680`), `POST /columns` (`707`), `PATCH /columns/:colId` (`747`), `DELETE /columns/:colId` (`785`), `POST /segments` (`807`), `DELETE /segments/:segId` (`869`).
  - Servicios (`server/modules/crm/crmService.ts`, 748 líneas): `ensureUnlinkedConversationsSynced` (`90`), `resolveOrCreateTagsByNames` (`196`), `syncCustomerTagsToConversations` (`238`), `buildEnrichedContactPayload` (`280`), `searchCrmContactsForAgent` (`564`), `updateCrmContactForAgent` (`627`), `listCrmSegmentsAndTags` (`733`).
  - Tools (`server/modules/crm/index.ts:50-167`): `crm_search_contacts`, `crm_update_contact`, `crm_list_segments_and_tags`. Emite `contact.updated` (`crmRouter.ts:191, 491`, `crmService.ts:705`).
- **Tablas que lee y escribe**: `store_customers`, `store_customer_tags`, `store_customer_events`, `contact_custom_fields`, `store_customer_field_values`, `contact_segments`, `contact_segment_groups`, `contact_segment_conditions`, `chatbot_tags`, lectura/sync de `chatbot_conversations`, lectura masiva de `orders`.
- **Lógica mezclada / duplicada verificada**:
  - `buildEnrichedContactPayload` (`crmService.ts:314-450`) todavía escanea hasta **2 500 pedidos en cada `GET /api/contacts`** para recalcular en memoria `ordersCount`, `totalSpent`, `lastOrderAt`, productos favoritos y `nextRepurchaseAt`.
  - `src/views/contacts/segmentEngine.ts` evalúa segmentos personalizados únicamente en cliente; el backend de campañas no comparte ese motor.
  - `server/crmRouter.ts` (10 líneas) sigue existiendo como re-export de compatibilidad.

---

### Módulo 6: Campañas y Plantillas Meta / WhatsApp (`campaigns`)

- **Pantallas y servicios del front**: `src/views/CampaignsView.tsx`, `src/views/campaigns/TemplateStartModal.tsx`, `src/services/campaignService.ts` (313 líneas, incluye `fetchTeamModulesApi` y `updateTeamModulesApi`).
- **Endpoints, servicios y tools**:
  - Router (`server/modules/campaigns/campaignsRouter.ts`, montado en `/api/campaigns`): `GET /`, `GET /team-modules`, `PATCH /team-modules`, `POST/PATCH/DELETE /templates*`, `POST /templates/:id/submit-meta`, `POST /templates/sync-meta`, `POST/PATCH/DELETE /:id`, `POST /:id/send`, `POST/DELETE /columns*`.
  - Servicios (`server/modules/campaigns/campaignsService.ts`, 1 122 líneas): `getCampaignsDashboardPayload` (`274`), `getTeamModulesState`/`updateTeamModulesState` (`348, 357`), CRUD de plantillas Meta (`402-779`), `sendCampaignNow` (`868`), `listCampaignsAndTemplatesForAgent` (`1042`), `createDraftCampaignForAgent` (`1073`), `toggleCampaignStatusForAgent` (`1094`).
  - Tools (`server/modules/campaigns/index.ts:88-201`): `campaigns_list`, `campaigns_create_draft`, `campaigns_toggle_status`.
- **Tablas que lee y escribe**: `campaigns`, `campaign_recipients`, `campaign_templates`, `campaign_template_buttons`, `campaign_template_variables`, `campaign_custom_columns`, `chatbot_configs` (banderas `sellerActive`, `showCampaignsModule`, `showMiWebModule` en `campaignsService.ts:342-398`), `store_customers`, `store_shipping_integrations`.
- **Lógica mezclada / bugs verificados**:
  - **Bug activo**: `sendCampaignNow` (`campaignsService.ts:914-929`) **ignora `campaign.segmentId`** y solo evalúa `builtinSegmentKey` (`todos`, `compraron_30d`, `frecuentes`, `sin_confirmar`), aunque la UI y `campaignsService.ts:797` guardan `segmentId`.
  - `sendCampaignNow` (`campaignsService.ts:905-973`) ejecuta un loop síncrono secuencial sobre máximo 500 clientes en la petición HTTP.
  - Los flags globales *"Tu equipo"* (`GET/PATCH /team-modules`) siguen acoplados al módulo `campaigns` y escritos en `chatbot_configs`.
  - `server/campaignsRouter.ts` (11 líneas) persiste como re-export de compatibilidad.

---

### Módulo 7: Chatbot, Inbox Multicanal y Vendedor IA (`chatbot`)

- **Pantallas y servicios del front**:
  - `src/views/ChatbotView.tsx`, `src/views/chatbot/*` (`WhatsAppChannelView.tsx`, `ContactDetailsDrawer.tsx`, `ConversationOrderDrawer.tsx`, `TemplatesDrawer.tsx`, `SellerConfigModal.tsx`), `src/views/settings/Seller*` (`SellerOverviewView.tsx`, `SellerAgentSubViews.tsx`, `SellerRecordatoriosView.tsx`, `SellerFaqTemplatesView.tsx`), `ExtraChannelsAndCatalogView.tsx`, `TestSellerMayaWidget.tsx`.
  - `src/services/chatbotService.ts` (841 líneas), `src/services/agentEngineService.ts` (615 líneas), `src/services/workspaceConfigService.ts` (1 666 líneas).
- **Endpoints, servicios y tools**:
  - `server.ts:145-146` (`POST /api/chatbot/webhook` y `/:storeId`).
  - `server/chatbot/chatbotRouter.ts` (5 307 líneas, montado en `/api/chatbot` y `/api/admin/chatbot`): SSE `/events` (`2356`), conexión/QR (`2369-2703`), `PUT /seller-config` (`2747`), etiquetas (`2857-2943`), conversaciones y reply/media (`3017-3973+`), plantillas rápidas (`3318-3345`), `GET/PUT /agent-config` (`3360, 3403`), `POST /simulate` (`3432`), `GET /reminders-preview` (`3562`), `GET /api/admin/chatbot/overview` (`4974`).
  - `server/modules/chatbot/chatbotService.ts` (267 líneas): helpers para tools (`getChatbotModuleSummaryForAgent`, `toggleChatbotSellerOrModeForAgent`, `setConversationModeForAgent`, `listChatbotTagsAndTemplatesForAgent`).
  - Tools (`server/modules/chatbot/index.ts:61-214`): `chatbot_get_status`, `chatbot_toggle_seller_or_bot`, `chatbot_set_conversation_mode`, `chatbot_list_tags_and_templates`. Suscribe a `agent.config_changed` para invalidar `featureFlags` (`chatbot/index.ts:217`).
- **Tablas que lee y escribe**: `chatbot_configs`, `chatbot_channel_configs`, `chatbot_pause_rules`, `chatbot_tags`, `chatbot_conversation_tags`, `chatbot_conversations`, `chatbot_messages`, `chatbot_templates`, y **`chatbot_agent_configs`** (vía `$queryRawUnsafe` en `chatbotStoreRepo.ts:2553-2675`, **ausente de `prisma/schema.prisma`**).
- **Pendientes críticos**:
  - `chatbotRouter.ts` (5 307 líneas) y `chatbotStoreRepo.ts` (2 700 líneas) aún no fueron divididos por responsabilidad (webhooks, media R2, SSE, Evolution Go, inbox, config del agente).
  - `server/chatbot/aiEngine.ts` (3 813 líneas) **no usa tool calling de `@google/genai` ni llama a `moduleRegistry.executeToolForStore`**; sigue siendo una máquina de estados cerrada para ventas, sin modo de administración autenticado para el dueño.
  - `src/services/agentEngineService.ts` (615 líneas) mantiene un simulador regex paralelo en cliente.

---

### Módulo 8: Comentarios (Instagram / TikTok) *(Sin módulo backend)*

- **Pantallas y servicios del front**: `src/views/ComentariosView.tsx`, `src/services/workspaceConfigService.ts` (sección `comments` ausente de `BACKEND_SYNC_SECTIONS` `1099-1107`).
- **Backend / BD**: **Ninguno**. La columna `showCommentsModule` fue eliminada en `prisma/migrations/20261209000000_drop_chatbot_comments_module/migration.sql:1-4`. Todo vive en `localStorage`.

---

### Módulo 9: Mi Web / Storefront Público (`mi_web`)

- **Pantallas y servicios del front**: `src/views/MiWebView.tsx`, `src/views/miweb/*`, `src/services/miWebService.ts` (132 líneas), `src/services/storeService.ts` (`getStoreDataBySlug`).
- **Endpoints, servicios y tools**:
  - `GET /api/store/:slug` (`server.ts:2491-2521` usa `serializePublicStorefront`).
  - Router (`server/modules/mi_web/miWebRouter.ts`): `POST /api/mi-web/publish` (`53`), `POST /api/mi-web/categories` (`95`), `GET /api/mi-web/live-context` (`125`), `POST /api/mi-web/ai-fill` (`152`).
  - Servicios (`server/modules/mi_web/miWebService.ts`, 668 líneas): `serializePublicStorefront` (`19`), `publishMiWebStorefront` (`69`), `updateMiWebCategories` (`203`), `getMiWebLiveContext` (`237`), `generateMiWebAiFill` (`377`, llama a `@google/genai`), `getMiWebSummaryForAgent` (`518`), `updateMiWebAppearanceForAgent` (`564`), `toggleMiWebCategoryVisibilityForAgent` (`629`).
  - Tools (`server/modules/mi_web/index.ts:49-167`): `mi_web_get_status`, `mi_web_update_settings`, `mi_web_toggle_category_visibility`.
- **Tablas**: `stores` (`webBuilderDraft`, `webBuilderPublished`, tema), lectura de `categories`, `products`, `day_schedules`, `shipping_zones`, `store_payment_configs`, `promotions`.
- **Lógica duplicada**: `getMiWebLiveContext` (`miWebService.ts:237`) construye un contexto paralelo al de `server/chatbot/storeContext.ts`; `generateMiWebAiFill` (`miWebService.ts:377`) instancia `GoogleGenAI` aparte de `server/chatbot/aiProvider.ts`.

---

### Módulo 10: Envíos, Horarios y Métodos de Pago (`shipping_payments`)

- **Pantallas y servicios del front**: `src/views/settings/EnviosYPlazosView.tsx`, `MetodosDePagoView.tsx`, `SettingsView.tsx`, `src/services/storeService.ts` (`syncStoreSettingsToSupabase`).
- **Endpoints, servicios y tools**:
  - Router (`server/modules/shipping_payments/shippingPaymentsRouter.ts`): `POST /api/store/integrations/shalom` (`28`).
  - **Nota de deuda de Fase 3**: `POST /api/store/settings` sigue directamente en `server.ts:2525-2745`, aunque invoca `saveStoreBusinessHoursSchedule`, `saveStoreShippingZones` y `saveStorePaymentConfig` importados de `server/modules/shipping_payments` (`server.ts:20-27, 2674-2702`).
  - Servicios (`server/modules/shipping_payments/shippingPaymentsService.ts`, 688 líneas): `normalizeServerSchedules` (`19`), `saveStoreBusinessHoursSchedule` (`38`), `saveStoreShippingZones` (`112`), `saveStorePaymentConfig` (`279`), `connectOrDisconnectShalom` (`379`), y 3 funciones `*ForAgent` (`479, 581, 613, 645`).
  - Tools (`server/modules/shipping_payments/index.ts:54-202`): `shipping_payments_get_summary`, `shipping_toggle_zone`, `payments_toggle_manual_method`, `shipping_update_min_order`.
- **Tablas**: `day_schedules`, `time_ranges`, `shipping_zones`, `shipping_delivery_types`, `shipping_schedule_promises`, `shipping_pickup_day_schedules`, `shipping_pickup_time_slots`, `store_shipping_integrations`, `store_payment_configs`, `store_manual_payment_methods`, `stores` (`minOrder*`, `hasBusinessHours`, `businessHoursTimezone`).
- **Lógica duplicada**: El cálculo de costo de envío en `ordersService.ts:1079-1140` duplica reglas frente a `MiWeb` y `storeContext.ts`; Mercado Pago sigue simulado en UI (`MetodosDePagoView.tsx`, `MiWebView.tsx`).

---

### Módulo 11: Reportes, Métricas y Visitas (`reports`)

- **Pantallas y servicios del front**: `src/views/ReportsView.tsx`, `src/views/HomeView.tsx`.
- **Endpoints, servicios y tools**:
  - Router (`server/modules/reports/reportsRouter.ts`): `POST /api/visits` (`39`), `GET /api/visits` (`166`).
  - Servicios (`server/modules/reports/reportsService.ts`, 248 líneas): `recordPublicStoreVisit` (`5`), `listStoreVisits` (`25`), `getStoreSalesAndVisitsReport` (`77`), `getTopSellingProductsReport` (`190`).
  - Tools (`server/modules/reports/index.ts:36-107`): `reports_sales_and_visits_summary`, `reports_top_selling_products`.
- **Tablas**: `store_visits` (`schema.prisma:554-563`), `orders`, `order_items`, `products`.
- **Pendientes**: `ReportsView.tsx` sigue calculando la mayoría de métricas en cliente sobre el dump de `loadStoreData`; la configuración Meta Ads Pixel/CAPI (`integrations.metaAds`) y presets de métricas viven solo en `localStorage` (`workspaceConfigService.ts`).

---

### Módulo 12: Planes, Suscripciones, Saldo y Recargas SaaS (`plans_billing`)

- **Pantallas y servicios del front**: `src/views/PlansView.tsx`, `src/components/BalanceModal.tsx`, `src/services/storeService.ts` (`addBalanceTransactionToSupabase`, `refreshBalanceData`).
- **Endpoints, servicios y tools**:
  - Router (`server/modules/plans_billing/plansBillingRouter.ts`): `GET /api/plans` (`45`), `GET /api/store/:slug/balance` (`59`), `POST /api/balance/transactions` (`91`), `POST /api/plans/pay-balance` (`129`), `POST /api/plans/cancel` (`178`), `POST /api/store/sync-limits` (`204`). `GET /api/saas/config` está en `adminSaasRouter.ts:231`.
  - Servicios (`server/modules/plans_billing/plansBillingService.ts`, 378 líneas): `listActivePlans` (`11`), `getStoreBalanceAndTransactions` (`38`), `createBalanceTransaction` (`88`), `payPlanWithBalance` (`166`, RPC `pay_plan_with_balance`), `cancelSubscriptionToFreePlan` (`271`), `syncStoreProductLimits` (`290`), `getStorePlanAndBalanceForAgent` (`303`).
  - Tools (`server/modules/plans_billing/index.ts:49-103`): `billing_get_plan_and_balance`, `billing_sync_product_limits`.
- **Tablas**: `plans`, `subscriptions`, `balance_transactions`, `saas_settings`, `stores.balance`.

---

### Módulo 13: Portal Admin SaaS, Novedades, Feedback y Auditoría (`admin_saas`)

- **Pantallas y servicios del front**: `src/views/admin/AdminPortalView.tsx` y subvistas (`AdminTiendas.tsx`, `AdminChatbot.tsx`, `AdminConfiguracion.tsx`, `AdminPlanes.tsx`, `AdminRecargas.tsx`, `AdminNovedades.tsx`, `AdminFeedbacks.tsx`, `AdminAuditoria.tsx`, `AdminResumen.tsx`), `HomeView.tsx` (bandeja de novedades y envío de feedback), `PromoteView.tsx`, `src/services/adminService.ts` (1 746 líneas).
- **Endpoints, servicios y tools**:
  - Router (`server/modules/admin_saas/adminSaasRouter.ts`): 28 rutas (`/api/feedbacks`, `/api/news`, `/api/saas/config`, `/api/admin/*` desde línea `85` a `812`).
  - `GET /api/admin/chatbot/overview` sigue en `server/chatbot/chatbotRouter.ts:4974`.
  - Servicios (`server/modules/admin_saas/adminSaasService.ts`, 1 830 líneas) + `server/maintenanceAudit.ts` (2 168 líneas).
  - Tools (`server/modules/admin_saas/index.ts:120-166`): `admin_saas_get_metrics`, `admin_saas_list_pending_recharges`.
- **Tablas**: Todas + `admin_audit_logs`, `saas_settings`, `business_categories`, `news`, `feedbacks`, `users`, `chatbot_payment_requests`.
- **Bugs/deudas verificadas**:
  - `admin_delete_store()` en `prisma/migrations/20261208000000_drop_legacy_duplicates_and_normalize_sources/migration.sql:241` referencia `"dayScheduleId"` en `shipping_pickup_time_slots` cuando la columna real es `"pickupDayId"` (`schema.prisma:1275`).
  - `maintenanceAudit.ts` sigue sin auditar las tablas nuevas (`chatbot_agent_configs`, `campaigns*`, `contact_segments*`, `shipping_*`, `store_payment_configs`, `promotion_products/categories`).
  - `HomeView.tsx` persiste lectura de novedades (`lidini_news_seen_*`) solo en `localStorage`.

---

### Módulo 14: Infraestructura Transversal (Auth, Media R2, Perfil Negocio e Integraciones)

- **Pantallas y servicios del front**: `LoginView.tsx`, `SignupView.tsx`, `WelcomeView.tsx`, `AuthResultView.tsx`, `IntegrationsView.tsx`, `settings/BusinessConfigView.tsx`, `src/services/r2Service.ts` (204 líneas), `authRedirect.ts` (192 líneas).
- **Endpoints en `server.ts`**:
  - Media R2 y Proxy Privado (`server/privateMediaCrypto.ts`, 873 líneas): `POST /api/r2/upload` (`1746`), `GET /api/media/private` (`1798`), `POST /api/r2/delete` (`1882`), `GET /api/r2/status` (`1908`).
  - Auth y alta atómica: `POST /api/auth/complete-store` (`2843`), `POST /api/auth/register` (`2890`), `POST /api/auth/login` (`3456`), `GET /api/auth/me` (`3650`), `POST /api/auth/logout` (`3733`).
  - Catálogo de rubros y salud: `GET /api/rubros` (`2471`), `GET /api/app-version` (`2451`).
- **Configuraciones sin backend**: Toda la configuración de `BusinessConfigView.tsx` (moneda, miembros, invitaciones, módulos mayoristas/asesores, números de prueba Maya, notificaciones, tarjetas de facturación, API keys) y de `IntegrationsView.tsx` vive únicamente en `localStorage` vía `workspaceConfigService.ts`.

---

## 4. Conclusión Arquitectónica y Estado para las Siguientes Fases

1. **Lo ya completado respecto al plan original**: `server/core/` (Fase 2) y la capa inicial `server/modules/*` (Fase 3) están implementadas y registradas en `server/modules/index.ts`.
2. **Remanentes de Fase 3 antes de seguir**:
   - Extraer `POST /api/store/settings` (`server.ts:2525-2745`) a un servicio/router modular y dividir `server/chatbot/chatbotRouter.ts` (5 307 líneas) por responsabilidad (webhooks, evolución QR, inbox/SSE, media, config del agente).
   - Eliminar el bypass de creación de pedidos en `server/chatbot/chatbotRouter.ts:1988-2075` redirigiéndolo a `ordersService.createFullOrder`, y conectar `ordersService.ts:1045-1075` con un evaluador único de `PromotionService`.
   - Retirar shims obsoletos (`server/crmRouter.ts`, `server/campaignsRouter.ts`) cuando no tengan consumidores.
3. **Brecha principal para Fases 4–6**:
   - Normalizar en BD los hallazgos de `docs/AUDITORIA_DB.md` (sobre todo `chatbot_agent_configs`, bug `admin_delete_store`, unificación `StoreCustomer` vs `ChatbotConversation`, historial de precios/stock/acciones IA y secciones en `localStorage`).
   - Implementar `server/agent/` para conectar las 33 `tools` ya declaradas en los 12 módulos de `server/modules/*/index.ts` con Gemini function calling, diferenciando estrictamente el modo **VENTAS** (cliente final) del modo **ADMINISTRACIÓN** (dueño autenticado con vista previa y confirmación).

---

<!-- AUTO_GENERATED_MODULE_MAP_START -->
## 5. Registro Vivo Generado desde `moduleRegistry`

> Generado automáticamente por `scripts/generate_platform_map.ts` (**15 módulos**, **39 tools**, **39/39 con schema Zod**, **18 mutantes**, **18 con confirmación obligatoria**). No editar manualmente entre los marcadores.

| # | Key | Nombre | Versión | Plan | Feature Flag | Tools | Emite Eventos | Suscrito a Eventos |
|---|---|---|---|---|---|---|---|---|
| 1 | `auth` | Autenticación, Sesión y Control de Acceso | `1.0.0` | Todos (`gratuito`+) | — | `auth_get_store_access_summary` | — | — |
| 2 | `catalog` | Catálogo y Variantes | `1.0.0` | Todos (`gratuito`+) | — | `catalog_list_products`<br/>`catalog_update_prices_percent` *(confirm)*<br/>`catalog_set_product_status_or_stock` *(confirm)* | `product.price_changed`<br/>`product.stock_changed` | — |
| 3 | `promotions` | Promociones y Descuentos | `1.0.0` | Todos (`gratuito`+) | — | `promotions_list`<br/>`promotions_create_or_update` *(confirm)*<br/>`promotions_toggle_status` *(confirm)* | `promotion.activated` | — |
| 4 | `orders` | Pedidos y Flujo Comercial | `1.0.0` | Todos (`gratuito`+) | — | `orders_list`<br/>`orders_get_detail`<br/>`orders_update_status` *(confirm)* | `order.created`<br/>`order.status_changed`<br/>`contact.updated` | — |
| 5 | `caja` | Caja / Punto de Venta (POS) | `1.0.0` | Todos (`gratuito`+) | — | `caja_get_settings`<br/>`caja_update_settings` *(confirm)*<br/>`caja_sales_summary` | `contact.updated` | — |
| 6 | `crm` | CRM, Contactos y Segmentos | `1.0.0` | Todos (`gratuito`+) | — | `crm_search_contacts`<br/>`crm_update_contact` *(confirm)*<br/>`crm_list_segments_and_tags` | `contact.updated` | — |
| 7 | `campaigns` | Campañas y Plantillas | `1.0.0` | Todos (`gratuito`+) | `showCampaignsModule` | `campaigns_list`<br/>`campaigns_create_draft` *(confirm)*<br/>`campaigns_toggle_status` *(confirm)* | `agent.config_changed` | — |
| 8 | `mi_web` | Mi Web / Storefront | `1.0.0` | Todos (`gratuito`+) | `showMiWebModule` | `mi_web_get_status`<br/>`mi_web_update_settings` *(confirm)*<br/>`mi_web_toggle_category_visibility` *(confirm)* | — | — |
| 9 | `shipping_payments` | Envíos, Horarios y Métodos de Pago | `1.0.0` | Todos (`gratuito`+) | — | `shipping_payments_get_summary`<br/>`shipping_toggle_zone` *(confirm)*<br/>`payments_toggle_manual_method` *(confirm)*<br/>`shipping_update_min_order` *(confirm)* | — | — |
| 10 | `reports` | Reportes, Métricas y Visitas | `1.0.0` | Todos (`gratuito`+) | — | `reports_sales_and_visits_summary`<br/>`reports_top_selling_products` | — | — |
| 11 | `plans_billing` | Planes, Suscripciones y Saldo | `1.0.0` | Todos (`gratuito`+) | — | `billing_get_plan_and_balance`<br/>`billing_sync_product_limits` *(confirm)* | — | — |
| 12 | `chatbot` | Chatbot, Inbox y Vendedor IA | `1.0.0` | Todos (`gratuito`+) | `sellerActive` | `chatbot_get_status`<br/>`chatbot_toggle_seller_or_bot` *(confirm)*<br/>`chatbot_set_conversation_mode` *(confirm)*<br/>`chatbot_list_tags_and_templates` | `agent.config_changed`<br/>`order.created`<br/>`contact.updated` | `agent.config_changed`<br/>`product.price_changed`<br/>`product.stock_changed`<br/>`promotion.activated`<br/>`contact.updated`<br/>`order.status_changed` |
| 13 | `admin_saas` | Portal Admin SaaS y Auditoría | `1.0.0` | Todos (`gratuito`+) | — | `admin_saas_get_metrics`<br/>`admin_saas_list_pending_recharges` | — | — |
| 14 | `media_r2` | Almacenamiento R2 y Medios Privados | `1.0.0` | Todos (`gratuito`+) | — | `media_r2_status` | — | — |
| 15 | `store_settings` | Configuración de Tienda, Rubros y Storefront | `1.0.0` | Todos (`gratuito`+) | — | `store_settings_get_summary`<br/>`store_settings_update_profile` *(confirm)* | — | `product.price_changed`<br/>`product.stock_changed`<br/>`promotion.activated`<br/>`agent.config_changed`<br/>`order.status_changed` |

<!-- AUTO_GENERATED_MODULE_MAP_END -->
