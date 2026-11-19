# FASE 0 — Mapa de Arquitectura y Módulos de la Plataforma

> **Alcance del documento**: Relevamiento de solo lectura sobre el estado actual del repositorio (`src/**`, `server/**`, `server.ts`, `prisma/schema.prisma`, `prisma/migrations/**`). No modifica código ni comportamiento. Todas las afirmaciones citan `archivo:línea` verificados.

---

## 1. Visión General de la Arquitectura

La aplicación sigue una arquitectura monolítica híbrida desplegada sobre Express (`server.ts`, 10 585 líneas) + React 19 / Vite (`src/App.tsx`, 2 099 líneas) + PostgreSQL/Supabase con Prisma ORM (55 modelos declarados en `prisma/schema.prisma`, 1 489 líneas) y 1 tabla creada fuera de `schema.prisma` (`chatbot_agent_configs`).

### Superficies principales
1. **Backend Express (`server.ts` + 3 routers modulares)**:
   - `server.ts`: concentra autenticación, carga de tienda/catálogo, configuración de tienda (`POST /api/store/settings`), Caja POS, pedidos, visitas, productos/categorías, planes/saldo/recargas, promociones, Mi Web/IA, R2/media privada y panel Admin SaaS (~59 rutas `app.*` directas).
   - `server/crmRouter.ts` (1 300 líneas, montado en `/api/contacts`): CRM de contactos, importación CSV, columnas personalizadas, etiquetas y segmentos.
   - `server/campaignsRouter.ts` (1 163 líneas, montado en `/api/campaigns`): campañas, automatizaciones, plantillas Meta/WhatsApp y visibilidad de módulos *"Tu equipo"*.
   - `server/chatbot/chatbotRouter.ts` (5 308 líneas, montado en `/api/chatbot` y `/api/admin/chatbot`, más webhooks tempranos en `server.ts:137-138`): WhatsApp Evolution Go, inbox multicanal SSE, agente vendedor IA (Gemini), reglas de pausa, etiquetas, plantillas rápidas y configuración publicada/borrador del agente.
   - `server/maintenanceAudit.ts` (2 169 líneas): auditoría y limpieza de R2 y huérfanos en BD.
2. **Frontend SPA (`src/App.tsx` + `src/views/**` + `src/services/**`)**:
   - Carga inicial y sincronización vía `src/services/storeService.ts` (4 190 líneas) + Supabase Realtime (`src/hooks/useLiveSync.ts`, `src/App.tsx:723`).
   - Persistencia híbrida en `src/services/workspaceConfigService.ts` (1 667 líneas): de 13 secciones de configuración del workspace, **solo 7 sincronizan con el backend** (`BACKEND_SYNC_SECTIONS` en `src/services/workspaceConfigService.ts:1099-1107`); las otras 6 viven únicamente en `localStorage` del navegador.
   - Motor de IA **duplicado** en cliente (`src/services/agentEngineService.ts`, 616 líneas, heurístico por regex para simulación local) y servidor (`server/chatbot/aiEngine.ts`, 3 814 líneas, máquina de estados + `@google/genai`).

---

## 2. Inventario de Módulos Detectados

| # | Módulo | Router / Entrada Backend | Vistas Frontend Principales | Tablas Prisma / SQL |
|---|---|---|---|---|
| 1 | Catálogo y Variantes | `server.ts:5202-6165` | `ProductsView.tsx`, `AddProductDrawer.tsx` | `Category`, `Product`, `ProductVariant`, `ProductVariantOption` |
| 2 | Promociones y Descuentos | `server.ts:6698-6899` | `PromotionsView.tsx` | `Promotion`, `PromotionProduct`, `PromotionCategory`, `PromotionHistory` |
| 3 | Pedidos y Tracking Público | `server.ts:3614-5049` | `orders/PedidosModule.tsx`, `OrderTrackingView.tsx` | `Order`, `OrderItem`, `OrderHistory` |
| 4 | Caja / POS | `server.ts:3268-3613` | `CajaView.tsx` | `Store` (flags `cajaAsk*`), `StoreCustomer`, `Order` |
| 5 | CRM (Contactos y Segmentos) | `server/crmRouter.ts:577-1299` | `ContactsView.tsx`, `contacts/*` | `StoreCustomer`, `StoreCustomerTag`, `StoreCustomerEvent`, `ContactCustomField`, `StoreCustomerFieldValue`, `ContactSegment*`, `ChatbotTag` |
| 6 | Campañas y Plantillas Meta | `server/campaignsRouter.ts:339-1162` | `CampaignsView.tsx`, `campaigns/*` | `Campaign`, `CampaignRecipient`, `CampaignTemplate*`, `CampaignCustomColumn`, `ChatbotConfig` |
| 7 | Chatbot, Inbox y Vendedor IA | `server/chatbot/chatbotRouter.ts` + `server.ts:137-138` | `ChatbotView.tsx`, `chatbot/*`, `settings/Seller*`, `ExtraChannelsAndCatalogView.tsx` | `ChatbotConfig`, `ChatbotChannelConfig`, `ChatbotPauseRule`, `ChatbotTag`, `ChatbotConversation*`, `ChatbotMessage`, `ChatbotTemplate`, `ChatbotPaymentRequest`, `chatbot_agent_configs` *(fuera de Prisma)* |
| 8 | Comentarios (IG / TikTok) | *(Sin backend)* | `ComentariosView.tsx` | *(Solo `localStorage` vía `workspaceConfigService.ts`)* |
| 9 | Mi Web / Storefront | `server.ts:2528-2604, 6933-7367` | `MiWebView.tsx`, `miweb/*` | `Store` (`webBuilderDraft`/`Published`, tema), `Category`, `Product`, `DaySchedule`, `Shipping*`, `StorePaymentConfig` |
| 10 | Envíos, Horarios y Pagos | `server.ts:2676-3267` | `settings/EnviosYPlazosView.tsx`, `MetodosDePagoView.tsx` | `DaySchedule`, `TimeRange`, `ShippingZone*`, `ShippingDeliveryType`, `ShippingSchedulePromise`, `ShippingPickup*`, `StoreShippingIntegration`, `StorePaymentConfig`, `StoreManualPaymentMethod` |
| 11 | Reportes y Visitas | `server.ts:5050-5201` | `ReportsView.tsx`, `HomeView.tsx` | `StoreVisit`, `Order`, `Product`, `Promotion` |
| 12 | Planes, Suscripciones y Saldo | `server.ts:2474, 2605, 6194-6384, 6900` | `PlansView.tsx`, `components/BalanceModal.tsx` | `PlanConfig`, `Subscription`, `BalanceTransaction`, `SaasSetting`, `Store.balance` |
| 13 | Promocionar, Feedback y Novedades | `server.ts:6385, 8789` | `PromoteView.tsx`, `HomeView.tsx` | `Feedback`, `NewsItem` |
| 14 | Admin SaaS y Auditoría | `server.ts:8284-10527`, `chatbotRouter.ts:4974`, `maintenanceAudit.ts` | `admin/AdminPortalView.tsx` y `admin/*` | Todas + `AdminAuditLog`, `SaasSetting`, `BusinessCategory`, `User` |
| 15 | Auth, Media R2 e Integraciones | `server.ts:1742-1904, 7368-8283` | `LoginView.tsx`, `SignupView.tsx`, `WelcomeView.tsx`, `IntegrationsView.tsx`, `settings/BusinessConfigView.tsx` | `User`, `Store`, almacenamiento Cloudflare R2 / encriptación (`privateMediaCrypto.ts`) |

---

## 3. Fichas Detalladas por Módulo

---

### Módulo 1: Catálogo y Variantes

- **Pantallas y servicios del front**:
  - `src/views/ProductsView.tsx` (listado, drag-and-drop de categorías/productos, filtros por SKU/barcode `ProductsView.tsx:1047`, edición masiva de dimensiones `ProductsView.tsx:1383-1386`, exportación/importación CSV/Excel planilla `ProductsView.tsx:9, 1632, 1843-2070`, ordenamiento persistido en `localStorage` `ProductsView.tsx:298-317`).
  - `src/views/AddProductDrawer.tsx` (alta/edición de producto, imágenes, precio, `previousPrice`, variantes con reglas `una`/`ilimitadas`/`definir`, stock por producto y por opción, SKU, código de barras, dimensiones).
  - `src/services/storeService.ts`: `syncProductToSupabase`, `syncProductsBulkToSupabase`, `deleteProductFromSupabase`, `addCategoryToSupabase`, `syncCategoryRenameToSupabase`, `syncCatalogOrderToSupabase` (`src/App.tsx:29-35`).
- **Endpoints y funciones**:
  - `POST /api/products/delete` (`server.ts:5202`), `POST /api/products/sync` (`server.ts:5312`), `POST /api/products/bulk-sync` (`server.ts:5732`), `POST /api/catalog/reorder` (`server.ts:6004`), `POST /api/categories` (`server.ts:6130`), `POST /api/categories/rename` (`server.ts:6165`).
  - Validación de límites del plan en backend y archivado automático al bajar de plan (`POST /api/store/sync-limits` en `server.ts:6900`).
- **Tablas que lee y escribe**:
  - `categories` (`prisma/schema.prisma:158-171`)
  - `products` (`prisma/schema.prisma:174-212`)
  - `product_variants` (`prisma/schema.prisma:215-229`)
  - `product_variant_options` (`prisma/schema.prisma:232-247`)
  - Lectura de `subscriptions` + `plans` para validar `productLimit`.
- **Configuraciones que expone**:
  - Límite de productos activos por plan (`PlanConfig.productLimit`), modo de visualización en storefront (`Store.groupingMode`, `Store.layoutBlock`, `Store.hideDecimals`), control de stock (`manageStock`, `hasStock`, `stockQuantity`, `isArchived`, `isFeatured`, `badges`).
- **Dependencias con otros módulos**:
  - **Pedidos / Caja POS**: lee precios, variantes y valida stock; triggers SQL descuentan/restauran stock al cambiar `Order.status`.
  - **Promociones**: relaciones `PromotionProduct` y `PromotionCategory`.
  - **Chatbot IA**: `storeContext.ts:3-47` (`buildStoreContextFromFullStore`) inyecta catálogo, variantes y stock al prompt/catálogo del bot.
  - **Mi Web**: expone catálogo público y categorías en `POST /api/mi-web/categories` (`server.ts:7062`).
  - **Media R2**: limpieza/alta de imágenes de productos.
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - `server.ts:5312-6193` ejecuta directamente en los handlers Express toda la transacción de sincronización de variantes/opciones, diffing de imágenes R2, conteo contra límites del plan y reordenamiento de categorías. Debería extraerse a `CatalogService`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - Filtrado de productos disponibles/archivados y cálculo de precio base + opciones se replica en `ProductsView.tsx`, `server.ts` (`/api/orders` y `/api/store/:slug`), `server/chatbot/storeContext.ts` y `src/views/miweb/StorefrontContext.tsx`.

---

### Módulo 2: Promociones y Descuentos

- **Pantallas y servicios del front**:
  - `src/views/PromotionsView.tsx` (creación/edición de promociones tipo `descuento`, `2x1`, `regalo`, alcance por catálogo/productos/categorías, exclusiones, fechas `startDate`/`endDate`, límites de uso `maxTotalUses`/`maxUsesPerCustomer`, botón Deshacer).
  - `src/services/promotionService.ts`.
- **Endpoints y funciones**:
  - `GET /api/promotions` (`server.ts:6698`), `POST /api/promotions` (`server.ts:6720`), `POST /api/promotions/undo` (`server.ts:6757`), `PATCH /api/promotions/:id` (`server.ts:6815`), `DELETE /api/promotions/:id` (`server.ts:6852`).
- **Tablas que lee y escribe**:
  - `promotions` (`prisma/schema.prisma:1006-1036`)
  - `promotion_products` (`prisma/schema.prisma:1039-1052`)
  - `promotion_categories` (`prisma/schema.prisma:1055-1067`)
  - `promotion_history` (`prisma/schema.prisma:1070-1084`)
  - Lectura de `orders` (`promotionId`) para estadísticas/conteo de usos.
- **Configuraciones que expone**:
  - Código promocional, `discountMode` (`porcentaje`/`monto_fijo`), `discountValue`, `minPurchase`, `maxDiscountCap`, `buyQuantity`/`payQuantity`, `giftDescription`, `scope`, `tagFilterMode`, `firstPurchaseOnly`, vigencia y topes.
- **Dependencias con otros módulos**:
  - **Pedidos y Caja POS**: aplicación de descuentos en `Order.promotionId` y `Order.discountAmount`.
  - **Chatbot IA**: `storeContext.ts:49-78` expone `activePromotions` y `promoCodes` al agente.
  - **Mi Web**: validación de cupones en checkout público.
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - Validación y cálculo de descuento embebidos inline en `server.ts:4598-4634` (`/api/orders`), además de CRUD e historial en `server.ts:6698-6899`. Requiere un `PromotionService` único con método `evaluateAndApplyPromotion(...)`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - **Inconsistencia grave**: en `server.ts:4601-4631`, `/api/orders` únicamente busca promociones con `type: 'descuento'` e ignora promociones `2x1`, `regalo`, `scope` por producto/categoría, `firstPurchaseOnly`, `maxTotalUses` y `maxUsesPerCustomer`.
  - El flujo de orden por webhook en `server/chatbot/chatbotRouter.ts:1988-2075` ni siquiera pasa por el validador unificado ni guarda `promotionId`/`discountAmount` en `prisma.order.create` (`chatbotRouter.ts:2028-2070`).
  - `storeContext.ts:49-78` separa innecesariamente `ChatbotActivePromotion` y `ChatbotPromoCode` sobre la misma entidad `Promotion`.

---

### Módulo 3: Pedidos y Tracking Público

- **Pantallas y servicios del front**:
  - `src/views/orders/PedidosModule.tsx` (bandejas por estado y `workflowStage`, acciones masivas).
  - `src/views/orders/OrderDetailModal.tsx` (1 726 líneas: edición de items, datos de cliente, envío, tracking Shalom/carrier, cobro parcial/completo, rechazo con motivo, historial).
  - `src/views/orders/ManualOrderModal.tsx` (1 070 líneas: creación manual desde panel).
  - `src/views/orders/OrdersExportPdfModal.tsx` (233 líneas) y `src/views/orders/orderHelpers.ts`.
  - `src/views/OrderTrackingView.tsx` (363 líneas: consulta pública con polling cada 15s en `/api/orders/track/:orderId`, `OrderTrackingView.tsx:87`).
  - `src/services/storeService.ts`: `createOrderInSupabase`, `updateOrderStatusInBackend`, `bulkUpdateOrderStatusInBackend`, `patchOrderInBackend`, `deleteOrderFromSupabase`.
- **Endpoints y funciones**:
  - `POST /api/orders/status` (`server.ts:3614`), `POST /api/orders/bulk-status` (`server.ts:3731`), `PATCH /api/orders/:id` (`server.ts:3829`), `POST /api/orders/delete` (`server.ts:4155`), `GET /api/orders/track/:orderId` (`server.ts:4255`), `POST /api/orders` (`server.ts:4352`).
- **Tablas que lee y escribe**:
  - `orders` (`prisma/schema.prisma:276-340`), `order_items` (`schema.prisma:496-515`), `order_history` (`schema.prisma:518-532`).
  - Lectura/escritura indirecta vía triggers SQL: `products` y `product_variant_options` (descuento/devolución de stock controlado por `stockCommitted`, `stockDeducted`, `optionStockDeducted`) y `store_customers` (`ordersCount`, `totalSpent`, `lastOrderAt`).
  - Lectura de `shipping_zones`, `shipping_delivery_types`, `promotions`, `store_payment_configs`.
- **Configuraciones que expone**:
  - `workflowStage` (`en_validacion` -> `finalizado`/`cancelado`/`rechazado`), `paymentCondition` (`pendiente`, `parcial`, `completo`, `por_validar`, `contra_entrega`), campos dinámicos `additionalFieldValues` (`Json`), `salesChannel` / `orderOrigin`.
- **Dependencias con otros módulos**:
  - **Catálogo**: reserva/descuenta stock. **Envíos y Pagos**: calcula costo de envío y valida mínimos de pedido (`minOrderGeneral`/`Pickup`/`Delivery`). **CRM**: vincula o crea `StoreCustomer`. **Chatbot**: `chatbotConversationId` liga pedidos generados por WhatsApp y dispara pausa por venta (`chatbotRouter.ts:2082-2090`). **Campañas**: dispara notificaciones Shalom (automatización `shalom_tracking`).
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - `server.ts:4352-5049` concentra en el controlador HTTP la resolución de tienda, normalización/upsert de cliente, verificación de stock por producto y variante, cálculo de promoción, cálculo de tarifa de envío, generación de `orderNumber` y creación del historial.
  - `server/chatbot/chatbotRouter.ts:1988-2075` contiene una **segunda ruta de creación de pedidos** completamente independiente de `POST /api/orders`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - Dos implementaciones separadas de generación de código/número de pedido: `server.ts:4352+` vs `chatbotRouter.ts:1990, 2027` (`generateOrderCode` + `177500 + Date.now() % 80000`).
  - La creación de pedido por bot (`chatbotRouter.ts:2028-2071`) omite validación de montos mínimos, cálculo de envío por `ShippingZone`, validación de promociones y manejo de `isTestOrder`.
  - `OrderTrackingView.tsx:52-58` usa el arreglo de 5 estados legacy (`Pendiente`, `Confirmado`, `Cobrado`, `Enviado`, `Entregado`) en lugar del `workflowStage` normalizado de 8 etapas (`schema.prisma:790-799`).

---

### Módulo 4: Caja / POS

- **Pantallas y servicios del front**:
  - `src/views/CajaView.tsx` (punto de venta rápido presencial: búsqueda de productos, lectura por código de barras/SKU, selección rápida o creación de cliente POS, configuración de campos solicitados en caja).
  - `src/services/storeService.ts`: `saveCajaFieldsToDB` (`src/App.tsx:53`).
- **Endpoints y funciones**:
  - `PATCH /api/caja/settings` (`server.ts:3268`), `GET /api/caja/customers` (`server.ts:3319`), `POST /api/caja/customers` (`server.ts:3357`), más reutilización de `POST /api/orders` para emitir ventas POS.
- **Tablas que lee y escribe**:
  - `stores` (`cajaAskName`, `cajaAskEmail`, `cajaAskNote` en `schema.prisma:70-72`).
  - `store_customers` (`schema.prisma:343-380`).
  - `orders`, `order_items`, `order_history`.
- **Configuraciones que expone**:
  - Flags de captura en venta rápida: pedir nombre (`cajaAskName`), pedir correo (`cajaAskEmail`), pedir nota (`cajaAskNote`).
- **Dependencias con otros módulos**:
  - **Catálogo**: lectura de productos, variantes y `sku`/`barcode`. **CRM**: comparte tabla `store_customers`. **Pedidos**: las ventas POS se almacenan en `orders`.
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - `GET/POST /api/caja/customers` en `server.ts:3319-3410` duplica la gestión de `StoreCustomer` fuera de `server/crmRouter.ts`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - Búsqueda/creación de clientes por teléfono/nombre se implementa 3 veces: `server.ts:3319-3410` (Caja), `server/crmRouter.ts:590-805` (CRM) y `server/chatbot/chatbotRouter.ts:1995-2025` (Webhook IA).

---

### Módulo 5: CRM (Contactos, Etiquetas, Campos Personalizados y Segmentos)

- **Pantallas y servicios del front**:
  - `src/views/ContactsView.tsx` (tabla de contactos, filtros, visibilidad de columnas en `localStorage` `ContactsView.tsx:155, 172`, disparo de campaña rápida `ContactsView.tsx:517`).
  - `src/views/contacts/ContactDetailView.tsx`, `src/views/contacts/CrmModals.tsx`, `src/views/contacts/segmentEngine.ts` (motor de evaluación de segmentos en cliente).
  - `src/services/contactService.ts` (597 líneas).
- **Endpoints y funciones**:
  - Montado en `/api/contacts` (`server/crmRouter.ts`):
    - `GET /` (`crmRouter.ts:577`), `POST /` (`590`), `POST /import` (`686`), `PATCH /:id` (`806`), `DELETE /:id` (`959`), `POST /bulk` (`981`).
    - Etiquetas por contacto: `POST /:id/tags` (`1054`), `DELETE /:id/tags/:tagId` (`1102`).
    - Columnas personalizadas: `POST /columns` (`1127`), `PATCH /columns/:colId` (`1165`), `DELETE /columns/:colId` (`1201`).
    - Segmentos guardados: `POST /segments` (`1221`), `DELETE /segments/:segId` (`1279`).
- **Tablas que lee y escribe**:
  - `store_customers`, `store_customer_tags`, `store_customer_events`, `contact_custom_fields`, `store_customer_field_values`, `contact_segments`, `contact_segment_groups`, `contact_segment_conditions`, `chatbot_tags`.
  - Lectura masiva de `orders` (hasta 2 500 por request en `crmRouter.ts:337-355`) y `chatbot_conversations`.
- **Configuraciones que expone**:
  - Definición de columnas personalizadas (`ContactCustomField`), reglas booleanas `AND`/`OR` de segmentos (`ContactSegment*`), estado de consentimiento `optInStatus` (`sin_confirmar`, `confirmado`, `de_baja`), ciclo de recompra (`repurchaseCycleDays`).
- **Dependencias con otros módulos**:
  - **Chatbot**: comparte `ChatbotTag` vía `StoreCustomerTag` y sincroniza `customerId` en `ChatbotConversation`.
  - **Campañas**: `Campaign.segmentId` apunta a `ContactSegment`, y `CampaignRecipient.customerId` a `StoreCustomer`.
  - **Pedidos y Caja POS**: alimentan `StoreCustomer` y su historial de compras.
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - `server/crmRouter.ts:337-450` recalcula en memoria durante `GET /api/contacts` las estadísticas de compras, ticket promedio, productos favoritos y fecha estimada de recompra sobre 2 500 pedidos, pese a existir columnas materializadas (`ordersCount`, `totalSpent`, `lastOrderAt`) en `store_customers`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - El evaluador de condiciones de segmentos (`src/views/contacts/segmentEngine.ts:313-370`) existe solo en frontend; el backend de campañas no lo tiene implementado para segmentos personalizados.
  - La normalización de teléfono (cola de dígitos `normalizePhoneTail`) y resolución de etiquetas se duplica entre `crmRouter.ts` y `chatbotRouter.ts`.

---

### Módulo 6: Campañas y Plantillas Meta / WhatsApp

- **Pantallas y servicios del front**:
  - `src/views/CampaignsView.tsx` (envíos masivos, automatizaciones como seguimiento Shalom, selección de segmento `campSegmentId` en `CampaignsView.tsx:385, 808`, constructor de plantillas Meta).
  - `src/views/campaigns/TemplateStartModal.tsx`.
  - `src/services/campaignService.ts` (314 líneas): incluye `fetchTeamModulesApi` y `updateTeamModulesApi`.
- **Endpoints y funciones**:
  - Montado en `/api/campaigns` (`server/campaignsRouter.ts`):
    - Campañas: `GET /` (`339`), `POST /` (`856`), `PATCH /:id` (`899`), `DELETE /:id` (`942`), `POST /:id/send` (`968`).
    - Plantillas Meta: `POST /templates` (`471`), `PATCH /templates/:id` (`537`), `DELETE /templates/:id` (`626`), `POST /templates/:id/submit-meta` (`646`), `POST /templates/sync-meta` (`786`).
    - Columnas de tabla: `POST /columns` (`1105`), `DELETE /columns/:id` (`1146`).
    - Visibilidad de módulos *"Tu equipo"*: `GET /team-modules` (`424`), `PATCH /team-modules` (`443`).
- **Tablas que lee y escribe**:
  - `campaigns`, `campaign_recipients`, `campaign_templates`, `campaign_template_buttons`, `campaign_template_variables`, `campaign_custom_columns`.
  - Lee/escribe `chatbot_configs` (banderas `sellerActive`, `showCampaignsModule`, `showMiWebModule` en `campaignsRouter.ts:411-462`).
  - Lee `store_customers`, `store_shipping_integrations`.
- **Configuraciones que expone**:
  - Automatizaciones (`triggerKey`: ej. `shalom_tracking` en `configJson`), plantillas oficiales Meta (categoría, idioma, header/body/footer, botones y variables `{{...}}`), visibilidad de pestañas del sidebar ("Tu equipo").
- **Dependencias con otros módulos**:
  - **CRM**: usa `StoreCustomer` (`optInStatus != 'de_baja'`) y refiere a `ContactSegment`.
  - **Chatbot / Evolution Go**: el envío en `POST /api/campaigns/:id/send` (`campaignsRouter.ts:1049-1053`) despacha vía `sendEvolutionTextMessage` usando la instancia del chatbot de la tienda.
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - Loop síncrono de envío WhatsApp uno a uno (`campaignsRouter.ts:1039-1076`, límite duro de 500 clientes) dentro del handler HTTP sin cola ni reintentos.
  - Los flags globales de menú *"Tu equipo"* (`GET/PATCH /team-modules`) viven acoplados dentro de `campaignsRouter.ts:424-468` y persisten en `chatbot_configs`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - **Bug funcional documentado**: `POST /api/campaigns/:id/send` (`campaignsRouter.ts:1004-1028`) **ignora `campaign.segmentId`** (segmento personalizado de CRM) y solo evalúa `builtinSegmentKey` (`todos`, `compraron_30d`, `frecuentes`, `sin_confirmar`), a pesar de que la UI permite elegir segmentos personalizados (`CampaignsView.tsx:385, 808`).
  - La gestión de plantillas está partida en 3 silos incompatibles: `CampaignTemplate` (Meta), `ChatbotTemplate` (BD: solo `name`+`content`) y `QuickTemplateItem` (solo `localStorage` en `workspaceConfigService.ts`).

---

### Módulo 7: Chatbot, Inbox Multicanal y Vendedor IA

- **Pantallas y servicios del front**:
  - `src/views/ChatbotView.tsx` (inbox estilo WhatsApp, stream SSE, aceptación de términos QR en `localStorage` `ChatbotView.tsx:700, 1253`).
  - `src/views/chatbot/WhatsAppChannelView.tsx` (659 líneas: conexión Coexistence QR; opciones *"Horario de atención"*, *"Cobertura de respuesta (%)"* y *"Conexión API nuevo número"* muestran modal *"¡Pronto disponible!"* en `WhatsAppChannelView.tsx:576-592`).
  - `src/views/chatbot/ContactDetailsDrawer.tsx` (597 líneas), `ConversationOrderDrawer.tsx` (809 líneas), `TemplatesDrawer.tsx` (236 líneas), `SellerConfigModal.tsx` (767 líneas).
  - `src/views/settings/SellerOverviewView.tsx` (489 líneas), `SellerAgentSubViews.tsx` (1 600 líneas: personalidad, mensajes, flujos, FAQs, catálogo visual, simulador), `SellerRecordatoriosView.tsx` (989 líneas), `SellerFaqTemplatesView.tsx`.
  - `src/views/ExtraChannelsAndCatalogView.tsx` (canales extra Telegram/Webchat/IG/Messenger/TikTok y Catálogo Visual PDF) y `src/components/TestSellerMayaWidget.tsx`.
  - `src/services/chatbotService.ts` (842 líneas), `src/services/agentEngineService.ts` (616 líneas), `src/services/workspaceConfigService.ts` (1 667 líneas).
- **Endpoints y funciones**:
  - Webhook público temprano: `POST /api/chatbot/webhook` y `/api/chatbot/webhook/:storeId` (`server.ts:137-138` -> `chatbotRouter.ts:4184`).
  - Montado en `/api/chatbot` (`chatbotRouter.ts:2356-3973`):
    - SSE y conexión Evolution: `GET /events`, `GET /status`, `POST /connect`, `GET /qr`, `POST /disconnect`, `PUT /excluded-phones`.
    - Vendedor y reglas: `PUT /seller-config`, `POST /seller-config/reactivate-paused`.
    - Etiquetas y metadatos: `GET/POST/PATCH/DELETE /tags`, `PUT /conversations/:id/tags`, `PATCH /conversations/:id/metadata`.
    - Conversaciones y respuestas: `GET /conversations`, `POST /conversations/:id/read`, `unread`, `analyze`, `mode`, `complete`, `reopen`, `reply`, envío multimedia.
    - Plantillas rápidas: `GET/POST/DELETE /templates`.
    - Config del Agente IA y pruebas: `GET /agent-config` (`3360`), `PUT /agent-config` (`3403`), `POST /simulate` (`3432`), `GET /reminders-preview` (`3562`).
  - Monitor de salud en background: `startChatbotHealthMonitor` (`chatbotRouter.ts:5193`).
- **Tablas que lee y escribe**:
  - `chatbot_configs`, `chatbot_channel_configs`, `chatbot_pause_rules`, `chatbot_tags`, `chatbot_conversation_tags`, `chatbot_conversations`, `chatbot_messages`, `chatbot_templates`.
  - **`chatbot_agent_configs`** (tabla SQL creada vía `20261210000000` y fallback DDL `chatbotStoreRepo.ts:2496-2515`, leída/escrita con `$queryRawUnsafe` en `chatbotStoreRepo.ts:2553-2675`, **ausente de `prisma/schema.prisma`**).
  - Lee/escribe `store_customers`, `orders`, `order_items`, `order_history`, `products`, `promotions`, `shipping_*`, `store_payment_configs`.
- **Configuraciones que expone**:
  - Reglas de pausa (`manual`, `handoff`, `sale`, `cell_reply`, `history`), teléfonos excluidos, modo `IA`/`PERSONAL`, temperatura de lead (`frio`/`tibio`/`caliente`), habilitación por canal (`whatsapp`, `instagram`, `messenger`, `tiktok`, `telegram`, `webchat`), y el árbol completo del agente en JSONB (`personality`, `messages`, `flows`, `faqs`, `reminders`, `visualCatalog`, `sellerOverview`, `publishedSnapshot`).
- **Dependencias con otros módulos**:
  - **Catálogo, Promociones, Pedidos, Envíos, Pagos, CRM**: alimentan `buildStoreContextFromFullStore` (`server/chatbot/storeContext.ts`) y reciben mutaciones (ej. creación de `Order` y `StoreCustomer` al confirmar venta).
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - `chatbotRouter.ts` (5 308 líneas) mezcla ingesta webhook, deduplicación de mensajes, subida/descarga de media Evolution -> R2, rate limiting, creación de clientes/pedidos (`1988-2075`), evaluación de reglas de pausa y SSE.
  - `aiEngine.ts` (3 814 líneas) mezcla definición de máquina de estados del carrito (`ConversationCartState`), parsing de catálogo, prompts de Gemini (`aiProvider.ts`) y formateo de respuestas, **sin sistema de tools estructuradas** para consultar/ejecutar acciones sobre la plataforma.
  - `SellerRecordatoriosView.tsx:527` solo guarda `attachmentName` (string), sin subir ni persistir URL de archivo en R2.
  - `ExtraChannelsAndCatalogView.tsx:189-221` genera URLs ficticias `https://cdn.lidini.com/...` o `dataUrl` base64 en `visualCatalog`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - **Doble motor IA**: `src/services/agentEngineService.ts` (simulador local en cliente sin LLM) vs `server/chatbot/aiEngine.ts` (servidor con Gemini + `POST /api/chatbot/simulate`).
  - **Doble creación de pedidos y clientes**: `chatbotRouter.ts:1988-2075` vs `server.ts:4352+` (`/api/orders`).
  - **Doble almacenamiento de datos de contacto**: `ChatbotConversation` (`customerPhone`, `realPhone`, `customerName`, `contactEmail`, `contactCountry`, `contactLanguage`, `contactPermission`) duplica `StoreCustomer`.

---

### Módulo 8: Comentarios (Instagram / TikTok)

- **Pantallas y servicios del front**:
  - `src/views/ComentariosView.tsx` (conecta handles de IG/TikTok y define reglas automáticas de respuesta a comentarios `CommentReplyRule[]`).
  - `src/services/workspaceConfigService.ts` (`comments` no está en `BACKEND_SYNC_SECTIONS` `1099-1107`).
- **Endpoints y funciones**:
  - **Ninguno**. La columna `showCommentsModule` fue eliminada en `prisma/migrations/20261209000000_drop_chatbot_comments_module/migration.sql:1-4`.
- **Tablas que lee y escribe**:
  - **Ninguna** (100% `localStorage`).
- **Configuraciones que expone**:
  - Handles sociales y lista `CommentReplyRule[]` locales.
- **Dependencias con otros módulos**:
  - Debería integrarse como extensión de canales/reglas del módulo Chatbot cuando tenga backend real.
- **Lógica mezclada / duplicada**:
  - Las respuestas automáticas de comentarios no comparten formato ni persistencia con `ChatbotTemplate` o `ChatbotChannelConfig`.

---

### Módulo 9: Mi Web / Storefront Público

- **Pantallas y servicios del front**:
  - `src/views/MiWebView.tsx` (constructor visual por bloques, borrador vs publicado, vista previa, conexión de dominio/link, verificación de canales de pago).
  - `src/views/miweb/*` (`StorefrontBlocks.tsx`, `StorefrontContext.tsx`, `TemplateDeckModal.tsx`, `miWebUtils.ts`).
  - `src/services/miWebService.ts` (133 líneas), `src/services/storeService.ts` (`getStoreDataBySlug`).
- **Endpoints y funciones**:
  - `GET /api/store/:slug` (`server.ts:2528`), `POST /api/mi-web/publish` (`server.ts:6933`), `POST /api/mi-web/categories` (`server.ts:7062`), `GET /api/mi-web/live-context` (`server.ts:7106`), `POST /api/mi-web/ai-fill` (`server.ts:7267`).
- **Tablas que lee y escribe**:
  - `stores` (`primaryColor`, `isDarkMode`, `hideDecimals`, `groupingMode`, `layoutBlock`, `logoUrl`, `bannerUrl`, `mobileBannerUrl`, `websiteUrl`, `lastPublishedAt`, `webBuilderDraft`, `webBuilderPublished` en `schema.prisma:50-77`).
  - Lee `categories`, `products` (con variantes), `day_schedules`, `shipping_zones`, `store_payment_configs`, `promotions`.
- **Configuraciones que expone**:
  - Tema, bloques de página en `webBuilderDraft`/`webBuilderPublished` (`Json`), campos personalizados del checkout web, publicación atómica de borrador.
- **Dependencias con otros módulos**:
  - **Catálogo, Envíos/Pagos, Promociones, Pedidos, Visitas**: el storefront público consume todo el contexto comercial y crea pedidos (`POST /api/orders`) + visitas (`POST /api/visits`).
  - **Chatbot / IA**: `POST /api/mi-web/ai-fill` (`server.ts:7267`) invoca Gemini directamente desde `server.ts` para autocompletar textos del storefront.
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - `server.ts:2528-2604` y `server.ts:7106-7367` mezclan ensamblaje del contexto público del storefront, sanitización de config de pagos, y llamada directa a Gemini (`ai-fill`) sin pasar por `server/chatbot/aiProvider.ts`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - `GET /api/mi-web/live-context` (`server.ts:7106`) arma un contexto del negocio casi idéntico al `buildStoreContextFromFullStore` de `server/chatbot/storeContext.ts`.
  - La configuración de campos de checkout vive en el JSON del constructor web mientras que `Order.additionalFieldValues` es texto/JSON sin esquema compartido entre Web, Caja y Chatbot.

---

### Módulo 10: Envíos, Horarios y Métodos de Pago

- **Pantallas y servicios del front**:
  - `src/views/settings/EnviosYPlazosView.tsx` (zonas de cobertura, modalidades `motorizado`/`shalom`/`olva`/`recojo_tienda`/`personalizado`, tarifas fijas/rango/envío gratis desde monto, promesas horarias, horarios de retiro, pagos parciales y campos requeridos, integración Shalom Pro).
  - `src/views/settings/MetodosDePagoView.tsx` (pagos manuales Yape/BCP/etc., QR adjuntos `dataUrl` `MetodosDePagoView.tsx:352-353`, toggle Mercado Pago simulado en cliente `MetodosDePagoView.tsx:248-281`, notificaciones de comprobantes).
  - `src/views/SettingsView.tsx` (horarios generales de atención y datos del negocio).
  - `src/services/storeService.ts` (`syncStoreSettingsToSupabase`).
- **Endpoints y funciones**:
  - `POST /api/store/settings` (`server.ts:2676` — maneja `shippingZones` en `2890-3041` y `paymentConfig` en `3042+`, más perfil y horarios).
  - `POST /api/store/integrations/shalom` (`server.ts:3175`).
- **Tablas que lee y escribe**:
  - `day_schedules`, `time_ranges`.
  - `shipping_zones`, `shipping_delivery_types`, `shipping_schedule_promises`, `shipping_pickup_day_schedules`, `shipping_pickup_time_slots`, `store_shipping_integrations`.
  - `store_payment_configs`, `store_manual_payment_methods`.
  - `stores` (`minOrderGeneral`, `minOrderPickup`, `minOrderDelivery`, `hasBusinessHours`, `businessHoursTimezone`).
- **Configuraciones que expone**:
  - Zonas, modalidades activas (`isReady`), costos (`fixedCost`, `minCost`, `maxCost`, `freeShippingFrom` guardados como `String?`), timing de pago online, métodos manuales, QR de cobro y credenciales de agencia Shalom.
- **Dependencias con otros módulos**:
  - **Pedidos, Mi Web y Chatbot**: todos consumen zonas/costos de envío y métodos de pago para cotizar y validar checkout.
  - **Campañas**: `shalom_tracking` depende de `StoreShippingIntegration`.
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - `POST /api/store/settings` (`server.ts:2676-3174`, ~500 líneas) hace delete+recreate masivo en una sola ruta monolítica para perfil, horarios, zonas de envío, promesas, slots y métodos de pago.
- **Lógica duplicada entre módulos, front y chatbot**:
  - El cálculo de costo de envío (tarifa fija vs envío gratis por monto mínimo vs recojo) está duplicado en `server.ts:4636+`, `MiWebView` / `StorefrontContext`, y las instrucciones textuales generadas por `storeContext.ts`.
  - Conexión de Mercado Pago es simulada en UI (`MetodosDePagoView.tsx:259-281` y `MiWebView.tsx:2230-2249`) sin flujo OAuth/webhooks reales.

---

### Módulo 11: Reportes, Métricas y Visitas

- **Pantallas y servicios del front**:
  - `src/views/ReportsView.tsx` (paneles personalizables, granularidad, exportaciones, tarjeta de *Rendimiento por anuncio* `ReportsView.tsx:115, 1545-1719` ligada a `wsBundle.integrations.metaAds` `ReportsView.tsx:188`, modal de Pixel/CAPI `ReportsView.tsx:1753-1811`).
  - `src/views/HomeView.tsx` (resumen del día: ventas, pedidos, visitas).
- **Endpoints y funciones**:
  - `POST /api/visits` (`server.ts:5050`), `GET /api/visits` (`server.ts:5156`).
- **Tablas que lee y escribe**:
  - `store_visits` (`schema.prisma:554-563` — solo `id`, `storeId`, `sessionKey`, `visitedAt`).
  - Lectura agregada en frontend de `orders`, `products`, `promotions`, `store_visits` cargados por `loadStoreData`.
- **Configuraciones que expone**:
  - Presets/paneles activos de métricas y configuración Meta Ads Pixel/CAPI (`workspaceConfigService.ts` -> **solo `localStorage`**).
- **Dependencias con otros módulos**:
  - **Pedidos / Caja / Chatbot**: origen de ventas. **Mi Web**: dispara `POST /api/visits`. **Integraciones**: depende de Meta Ads (`metaAds`).
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - No existe servicio/API de analítica agregada en backend; el cálculo de KPIs y reportes se hace en el cliente sobre los arrays completos cargados al iniciar sesión (y tampoco existe endpoint para que el Chatbot responda *"¿cuánto vendí hoy?"* con agregación SQL segura).
- **Lógica duplicada entre módulos, front y chatbot**:
  - Reglas de pedidos válidos (excluyendo `Cancelado`/`Rechazado` y `isTestOrder`) se repiten entre `HomeView.tsx`, `ReportsView.tsx` y `server/crmRouter.ts:419-421`.

---

### Módulo 12: Planes, Suscripciones, Saldo y Recargas SaaS

- **Pantallas y servicios del front**:
  - `src/views/PlansView.tsx` (comparativa de planes, ciclo trimestral/anual/mensual, pago con saldo).
  - `src/components/BalanceModal.tsx` (solicitud de recarga con comprobante Yape / transferencia y código de operación).
  - `src/services/storeService.ts`: `addBalanceTransactionToSupabase`, `refreshBalanceData`.
- **Endpoints y funciones**:
  - `GET /api/plans` (`server.ts:2474`), `GET /api/saas/config` (`server.ts:9024`), `GET /api/store/:slug/balance` (`server.ts:2605`), `POST /api/balance/transactions` (`server.ts:6194`), `POST /api/plans/pay-balance` (`server.ts:6275`), `POST /api/plans/cancel` (`server.ts:6357`), `POST /api/store/sync-limits` (`server.ts:6900`).
- **Tablas que lee y escribe**:
  - `plans`, `subscriptions`, `balance_transactions`, `saas_settings`, `stores` (`balance` protegido por triggers RLS/RPC en `20261108000000` y `20261108040000`).
- **Configuraciones que expone**:
  - Límites por plan (`PlanConfig.productLimit`, precios/descuentos, `features`), ciclos (`mensual`/`trimestral`/`anual`), renovación/cancelación, cuentas receptoras SaaS (`SaasSetting`).
- **Dependencias con otros módulos**:
  - **Catálogo**: restringe productos activos según `productLimit`. **Admin SaaS**: aprueba recargas, ajusta saldos y modifica suscripciones. **Módulos futuros**: base natural para *feature flags* por plan (`PlanConfig`).
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - Lógica de débito vía RPC `pay_plan_with_balance` + sincronización de estado en `server.ts:6275-6384`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - Existe una tabla paralela `chatbot_payment_requests` (`schema.prisma:914-935`) con su propia lógica de revisión que no tiene UI ni endpoints activos porque `AdminChatbot.tsx:112-115` declara el chatbot gratuito.

---

### Módulo 13: Promocionar, Feedback y Novedades

- **Pantallas y servicios del front**:
  - `src/views/PromoteView.tsx` (código QR del catálogo, enlace público, materiales de difusión).
  - `src/views/HomeView.tsx` (bandeja de novedades con marca de lectura en `localStorage` `HomeView.tsx:724, 797, 1843` y modal de envío de feedback).
  - `src/services/storeService.ts` (`submitFeedbackToSupabase`), `src/services/saasPublicService.ts`.
- **Endpoints y funciones**:
  - `POST /api/feedbacks` (`server.ts:6385`), `GET /api/news` (`server.ts:8789`).
- **Tablas que lee y escribe**:
  - `feedbacks` (`schema.prisma:566-577`), `news` (`schema.prisma:580-597`).
- **Configuraciones que expone**:
  - Segmentación de novedades por audiencia (`NewsTargetAudience`: `todos`, `inicial`, `comercial`, `premium`) o tienda específica (`storeId`).
- **Dependencias con otros módulos**:
  - **Mi Web**: usa URL pública de la tienda. **Admin SaaS**: administra publicación de `news` y lectura de `feedbacks`.
- **Lógica mezclada / duplicada**:
  - Estado de lectura de novedades (`lidini_news_seen_*`) solo vive en `localStorage`, por lo que se pierde al cambiar de dispositivo.

---

### Módulo 14: Portal Admin SaaS y Auditoría / Mantenimiento

- **Pantallas y servicios del front**:
  - `src/views/admin/AdminPortalView.tsx` y subvistas en `src/views/admin/`: `AdminTiendas.tsx`, `AdminChatbot.tsx` (256 líneas), `AdminConfiguracion.tsx` (1 063 líneas), `AdminPlanes.tsx`, `AdminRecargas.tsx`, `AdminNovedades.tsx`, `AdminFeedbacks.tsx`, `AdminAuditoria.tsx`, `AdminUsuarios.tsx` (verificar vía `adminService.ts`).
  - `src/services/adminService.ts` (1 747 líneas).
- **Endpoints y funciones**:
  - `server.ts:8284-10527`: `/api/admin/news/delete`, `/api/admin/stores/delete`, `/api/admin/recharges/review`, `PUT /api/admin/saas-config`, `/api/admin/metrics`, `/api/admin/stores/:storeId/history`, `/api/admin/stores/notes`, `/api/admin/stores/balance`, `/api/admin/stores/subscription`, `/api/admin/rubros`, `/api/admin/stores`, `/api/admin/stores/toggle`, `/api/admin/recharges`, `/api/admin/plans`, `/api/admin/plans/update`, `/api/admin/news`, `/api/admin/feedbacks`, `/api/admin/audit-logs`, `/api/admin/users`, `/api/admin/users/role`, `/api/admin/maintenance/r2-audit`, `/api/admin/maintenance/db-orphans-audit`.
  - `server/chatbot/chatbotRouter.ts:4974`: `GET /api/admin/chatbot/overview`.
  - `server/maintenanceAudit.ts` (2 169 líneas).
- **Tablas que lee y escribe**:
  - `admin_audit_logs`, `saas_settings`, `business_categories`, `plans`, `news`, `feedbacks`, `balance_transactions`, `subscriptions`, `stores`, `users`, `chatbot_configs`, `chatbot_payment_requests`.
- **Configuraciones que expone**:
  - Configuración financiera SaaS (`SaasSetting`), catálogo de rubros (`BusinessCategory`), planes (`PlanConfig`), roles (`User.role`), limpieza de huérfanos en BD y R2.
- **Dependencias con otros módulos**:
  - Transversal sobre todos los módulos tenant y globales.
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - `server.ts:8284-10527` ejecuta lógica de negocio crítica (borrado en cascada, ajuste de saldo vía RPC, cambios de plan, auditoría) directamente en rutas Express.
  - `admin_delete_store()` SQL (`prisma/migrations/20261208000000/migration.sql:241`) tiene un bug latente al referenciar `"dayScheduleId"` en lugar de `"pickupDayId"` en `shipping_pickup_time_slots`.
  - `maintenanceAudit.ts` omite auditar 14+ tablas nuevas (entre ellas `chatbot_agent_configs`, `campaigns*`, `contact_segments*`, `shipping_*`, `store_payment_configs`).
- **Lógica duplicada entre módulos, front y chatbot**:
  - `src/services/adminService.ts:553-595` combina llamadas directas a Supabase client + RPC `admin_delete_store` con endpoints `/api/admin/*`.

---

### Módulo 15: Infraestructura Transversal (Auth, Media R2, Perfil e Integraciones)

- **Pantallas y servicios del front**:
  - `src/views/LoginView.tsx`, `SignupView.tsx`, `WelcomeView.tsx`, `AuthResultView.tsx`, `IntegrationsView.tsx`, `src/views/settings/BusinessConfigView.tsx` (1 398 líneas).
  - `src/services/storeService.ts`, `r2Service.ts` (205 líneas), `authRedirect.ts` (193 líneas), `workspaceConfigService.ts`.
- **Endpoints y funciones**:
  - Auth: `POST /api/auth/complete-store` (`server.ts:7368`), `POST /api/auth/register` (`7415`), `POST /api/auth/login` (`7981`), `GET /api/auth/me` (`8175`), `POST /api/auth/logout` (`8258`).
  - Media R2: `POST /api/r2/upload` (`1742`), `GET /api/media/private` (`1794`), `POST /api/r2/delete` (`1878`), `GET /api/r2/status` (`1904`).
  - Version/Salud: `GET /api/app-version` (`2466`).
- **Tablas que lee y escribe**:
  - `users`, `stores`, `subscriptions`, `balance_transactions`, `categories`, `day_schedules`, `shipping_zones`, `store_payment_configs` (creación atómica en registro).
- **Configuraciones que expone**:
  - Cuenta del negocio (`BusinessConfigView.tsx`: moneda, miembros, módulos mayoristas/asesores, números de prueba Maya, tarjetas de facturación, API Keys — todas en `localStorage`), integraciones Meta Ads / canales extra (`localStorage`), almacenamiento privado encriptado (`server/privateMediaCrypto.ts`, 873 líneas).
- **Dependencias con otros módulos**:
  - Middleware de autenticación y resolución de tienda (`server.ts:492`) y proxy privado R2 (`/api/media/private`) sirven a Pedidos, Recargas, Chatbot, Catálogo y Mi Web.
- **Lógica mezclada en router/`aiEngine` que debe ser servicio**:
  - `POST /api/auth/register` (`server.ts:7415-7980`, ~565 líneas) gestiona creación en Supabase Auth, sincronización en `public.users`, creación de `Store` y entidades iniciales directamente en `server.ts`.
- **Lógica duplicada entre módulos, front y chatbot**:
  - Cada router (`server.ts`, `crmRouter.ts`, `campaignsRouter.ts`, `chatbotRouter.ts`) mantiene funciones propias de `resolveStoreAndAuth` / verificación JWT y lectura de tienda.

---

## 4. Conclusión Arquitectónica para Fase 2

1. **Desacoplar `server.ts` y los routers**: extraer servicios de dominio puros (`CatalogService`, `OrderService`, `PromotionService`, `CrmService`, `CampaignService`, `ShippingPaymentService`, `ReportService`, `ChatbotService`) compartidos entre HTTP REST y el agente IA.
2. **Eliminar la brecha entre Agente IA y Plataforma**: hoy `server/chatbot/aiEngine.ts` solo consume un snapshot de lectura (`storeContext.ts`) y crea pedidos por una vía paralela; tras la modularización, cada módulo expondrá **tools tipadas** que el agente podrá descubrir (vía registro central en `server/core/`) y ejecutar con permisos del dueño (consultas de ventas, edición de precios/stock, creación de promociones, cambio de estado de pedidos).
3. **Unificar fuentes de verdad**: consolidar las 6 secciones de `workspaceConfigService.ts` hoy atrapadas en `localStorage` y el motor dual `agentEngineService.ts` vs `aiEngine.ts`.
