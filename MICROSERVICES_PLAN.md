# Plan de Arquitectura y Migración a Microservicios — Lidini Platform (`lidiniApp`)

> **Estado del documento:** Propuesta arquitectónica (Solo lectura sobre el repositorio actual — ningún archivo de código ha sido modificado).  
> **Base de análisis:** Código fuente real en `server.ts`, `server/`, `lib/`, `src/`, `prisma/schema.prisma`, `.env.example`, `package.json` y `docs/db/objetos-sql.md`.

---

## PASO 1: Análisis del Proyecto Actual

### 1.1 Stack Tecnológico, Runtime y Despliegue
- **Lenguaje y Runtime:** TypeScript `^7.0.2` sobre Node.js ESM (`"type": "module"`, target `NIXPACKS_NODE_VERSION=22`), compilado con `esbuild` (`dist-server/server.mjs`) para servidor y `Vite ^8.3.8` para SPA/PWA (`vite-plugin-pwa ^2.0.0`).
- **Frameworks HTTP (Arquitectura Híbrida):**
  - **Express `^5.3.0`** (`server.ts`): sirve ~18 routers modulares de negocio, SSR/Vite en desarrollo y estáticos `dist/` en producción.
  - **Fastify `^5.12.8`** (`server/core/hotPublicFastify.ts`): intercepta en el `http.createServer` raíz las rutas públicas de lectura caliente (`GET /api/app-version`, `/api/rubros`, `/api/plans`, `/api/saas/config`, `/api/news`, `/api/orders/track/:orderId`, `/api/store/:slug`) para bajar latencia.
- **Frontend:** React `^19.3.1`, Tailwind CSS `^4.3.5`, `@tanstack/react-query`, `@xyflow/react` (editor de flujos del agente), `recharts`, `radix-ui`. Segmentado por host en `src/groups/` (`accounts/`, `admin/`, `app/`).
- **Persistencia y Caché:**
  - **PostgreSQL (Supabase + PgBouncer):** `Prisma ^6.4.1` (`DATABASE_URL` en puerto `6543` con pooling, `DIRECT_URL` en `5432`) + `@supabase/supabase-js` y `@supabase/ssr`.
  - **Redis (`ioredis ^6.1.0` + fallback en memoria `lru-cache ^11.5.3`):** `server/core/distributedStore.ts` provee caché L1/L2, Pub/Sub (`lidini:domain:events` y realtime SSE) y rate limiting distribuido.
- **Integraciones Externas:**
  - **WhatsApp:** Evolution Go (`EVOLUTION_GO_URL`, `EVOLUTION_SYSTEM_INSTANCE`).
  - **IA / LLM:** Multi-proveedor (`server/chatbot/aiProvider.ts`) con Gemini (`AI_DEFAULT_PROVIDER=gemini`), OpenAI-compatible y Anthropic (chat, visión/comprobantes, transcripción de audio).
  - **Almacenamiento Privado/Público:** Cloudflare R2 (`@aws-sdk/client-s3`) con cifrado/tokens HMAC (`server/privateMediaCrypto.ts`).
  - **Pagos:** Mercado Pago OAuth por tienda (`MP_*`) + pagos manuales con QR.
  - **Dominios Custom:** Cloudflare for SaaS (`CLOUDFLARE_*`).
  - **Notificaciones:** Web Push VAPID (`web-push`) y correo transaccional (`RESEND_API_KEY`).
- **Infraestructura / CI/CD existente:**
  - **No existen** `Dockerfile`, `docker-compose.yml` ni pipelines `.github/workflows/` en el repositorio.
  - El despliegue actual apunta a PaaS tipo Nixpacks/Railway o Cloud Run (`NIXPACKS_NODE_VERSION=22` en `.env.example`, detección de `K_REVISION` en `server.ts`, script `start: "NODE_ENV=production node dist-server/server.mjs"`).

---

### 1.2 Estructura Actual de Carpetas y Módulos
El repositorio ya opera como un **Monolito Modular** con enrutamiento multi-host:

| Carpeta / Archivo | Rol Actual |
|---|---|
| `server.ts` | Entrypoint único: arma middlewares globales, resuelve subdominios, monta los 20 módulos, arranca Fastify hot-path, Vite/estáticos y 5 procesos/monitores en background. |
| `lib/hostConfig.ts`, `lib/reserved.ts`, `server/middleware/hostRouter.ts` | Clasificación de host para 4 superficies (`accounts.*`, `app.*`, `admin.*`, `api.*`) + subdominios/dominios custom de tiendas (`*.lidini.com` o CNAME propios). |
| `server/core/` | Núcleo modular: `registry.ts` (`PlatformModule` + catálogo de herramientas de agente), `eventBus.ts` (`TypedDomainEventBus` local + Redis PubSub), `distributedStore.ts`, `featureFlags.ts`, `httpCache.ts`, `hotPublicFastify.ts`. |
| `server/modules/` (20 carpetas) | `admin_saas`, `auth`, `caja`, `catalog`, `chatbot`, `crm`, `domains`, `mcp`, `media_r2`, `mi_web`, `oidc` (dividido en `accountsIdpRouter`, `apiOAuthRouter`, `appOidcClientRouter`, `adminOidcClientRouter`), `orders`, `plans_billing`, `promotions`, `public_storefront`, `reports`, `shipping_payments`, `store_settings`, `storefront_api`, `index.ts`. |
| `server/chatbot/` y `server/modules/chatbot/` | Capa legacy/compartida (`aiEngine.ts`, `aiProvider.ts`, `evolutionClient.ts`, `storeContext.ts`, `chatbotRealtime.ts`, `chatbotStoreRepo.ts`) + rutas moduladas (`webhookHandler.ts`, `chatbotRuntime.ts`, `chatbotAiOrchestrator.ts`, `inboxRoutes.ts`, `channelRoutes.ts`, `agentConfigRoutes.ts`, `adminAndMonitorRoutes.ts`). |
| `server/agent/` | Copiloto IA ("Maya") para dueños (`agentRouter.ts`, `agentService.ts`, `confirmationStore.ts`, `toolBridge.ts`, `promptGuard.ts`). |
| `server/push/` | Suscripciones VAPID y dispatch Web Push (`pushRouter.ts`, `pushService.ts`). |
| `prisma/schema.prisma` | Esquema único de **74 modelos** en el schema `public` de PostgreSQL. |
| `src/groups/` | Frontends diferenciados por subdominio: `accounts/`, `admin/`, `app/`, más tienda pública y vistas de panel en `src/views/`. |

---

### 1.3 Entidades Principales (74 Modelos Prisma) y Relaciones Clave
La raíz relacional del sistema es `Store` (`stores`), hacia la cual convergen mediante **FK con `onDelete: Cascade`** casi todas las tablas multi-tenant:

1. **Identidad, OIDC y Accesos (15 modelos):**
   - *Dueños y equipo:* `User`, `UserOnboardingProfile`, `StoreMember`, `StoreApiKey`.
   - *IdP OIDC 2.1 (`accounts.*` / `api.*`):* `OAuthClient`, `IdpSession`, `OAuthAuthorizationCode`, `OAuthToken`, `OAuthConsent`, `OidcSigningKey`, `OAuthAuditLog`.
   - *Clientes finales Headless (`Storefront API`):* `CustomerAccount`, `CustomerPasskey`, `CustomerAddress`, `CustomerOtpChallenge`, `CustomerSession`, `CustomerOAuthCode`.
2. **Núcleo Store y Gobernanza SaaS (10 modelos):**
   - `Store`, `StoreDomain`, `Subscription`, `PlanConfig`, `BalanceTransaction`, `StoreBillingCard`, `BusinessCategory`, `SaasSetting`, `NewsItem`, `Feedback`, `AdminAuditLog`.
3. **Catálogo, Promociones e Inventario (10 modelos):**
   - `Category`, `Product`, `ProductWholesaleTier`, `ProductVariant`, `ProductVariantOption`, `ProductPriceHistory`, `StockMovement`, `Promotion`, `PromotionProduct`, `PromotionCategory`, `PromotionHistory`.
   - Horarios y configuración web: `DaySchedule`, `TimeRange`.
4. **Pedidos, POS y Logística/Pagos (12 modelos):**
   - `Order`, `OrderItem`, `OrderHistory`, `OrderOnlinePayment`.
   - `ShippingZone`, `ShippingDeliveryType`, `ShippingSchedulePromise`, `ShippingPickupDaySchedule`, `ShippingPickupTimeSlot`, `StoreShippingIntegration`.
   - `StorePaymentConfig`, `StoreManualPaymentMethod`, `StoreMercadoPagoCredential`, `MercadoPagoOAuthState`.
5. **CRM y Analítica (8 modelos):**
   - `StoreCustomer`, `StoreCustomerTag`, `StoreCustomerEvent`, `ContactCustomField`, `StoreCustomerFieldValue`, `ContactSegment`, `ContactSegmentGroup`, `ContactSegmentCondition`, `StoreVisit`.
6. **Chatbot WhatsApp, Flujos e IA (19 modelos):**
   - `ChatbotConfig`, `ChatbotChannelConfig`, `ChatbotPauseRule`, `ChatbotTag`, `ChatbotConversationTag`, `ChatbotConversation`, `ChatbotMessage`, `ChatbotTemplate`, `ChatbotPaymentRequest`, `StoreMayaNumber`, `StoreIntegration`.
   - `ChatbotAgentConfig`, `ChatbotAgentConfigVersion`, `AgentFlowNode`, `AgentFlowEdge`, `AgentFlowDataSlot`, `AgentFlowAutoRule`, `AgentFlowMediaItem`, `AgentCheckoutVariation`, `AgentCheckoutVariationDelivery`.
   - `AgentCopilotSession`, `AgentCopilotMessage`, `AiActionLog`.
7. **Notificaciones Push (2 modelos):**
   - `PushSubscription`, `PushVapidConfig`.

---

### 1.4 Endpoints y Flujos de Negocio Principales
1. **Autenticación Federada Multi-Subdominio (`oidc/`, `auth/`):**
   - `accounts.*`: UI e IdP (`/api/idp/login`, `/signup`, `/mfa/*`, `/authorize/context`, `/authorize/decision`, `/oauth/end_session`).
   - `api.*`: Endpoints OAuth 2.1 estándar (`/api/oauth/jwks`, `/register`, `/token`, `/userinfo`, `/revoke`) + servidor MCP (`/api/mcp` y `/api/mcp/oauth/*`).
   - `app.*` y `admin.*`: Clientes OIDC (`/api/auth/oidc/login|callback|session|logout`) + rutas legacy/onboarding (`/api/auth/*`).
2. **Storefront Público y Headless API (`public_storefront/`, `storefront_api/`, `mi_web/`, `domains/`):**
   - Resolución por host (`/api/public/store-by-host`, `/api/domains/resolve`).
   - API pública tienda (`/api/public/store/:slug/overview|catalog`, `/auth/*`, `/me`, `/orders`) y API v1 externa con Customer OAuth PKCE (`/api/storefront/v1/oauth/*`, `/v1/store`, `/v1/products`, `/v1/orders`).
3. **Checkout, Pedidos y Mercado Pago (`orders/`, `shipping_payments/`, `caja/`):**
   - Creación/gestión de pedidos (`/api/orders`, `/status`, `/bulk-status`, `/track/:orderId`), generación de links Mercado Pago (`/api/payments/mercadopago/payment-link`) y recepción de webhooks IPN.
4. **Chatbot WhatsApp Omnicanal y Agente IA (`chatbot/`, `server/chatbot/`, `server/agent/`):**
   - Webhooks entrantes de Evolution Go, debounce de mensajes, ejecución de flujos (`AgentFlow*`) + LLM (`aiEngine.ts`), detección de comprobantes, creación automática de pedidos vía AI, bandeja realtime SSE (`/api/chatbot/...`) y Copiloto Maya (`/api/agent/*`).
5. **Administración SaaS y Facturación (`plans_billing/`, `admin_saas/`, `reports/`):**
   - Recargas de saldo (`/api/balance/transactions`), pago de planes con saldo (`/api/plans/pay-balance`), revisión admin (`/api/admin/recharges/review`, `/api/admin/stores/*`), auditoría R2/DB y registro de visitas (`/api/visits`).

---

### 1.5 Dependencias Reales entre Módulos y Acoplamientos Críticos
El análisis de imports y base de datos revela **4 focos duros de acoplamiento** que condicionan toda la migración:

1. **Acoplamiento en PostgreSQL por 28 Triggers, 46 RPCs y 77 políticas RLS (`docs/db/objetos-sql.md`):**
   - **Stock y Clientes vía triggers:** `trg_orders_after_status_stock` y `trg_order_items_*` modifican directamente `products`/`product_variant_options`; `trg_orders_sync_customer_stats` recalcula `store_customers`.
   - **Sincronización bidireccional Chatbot ↔ CRM:** `trg_sync_chatbot_conv_to_customer` y `trg_sync_store_customer_to_convs`.
   - **Catálogo ↔ Billing:** `trg_enforce_store_product_limit` en `products` consulta `subscriptions` y `plans`.
   - **Saldo blindado:** `trg_prevent_direct_store_balance_update` exige ejecutar RPCs (`pay_plan_with_balance`, `admin_add_balance`, `admin_review_recharge`) con `set_config('app.allow_balance_update', ...)`.
   - **Borrado monolítico cross-context:** `public.admin_delete_store()` elimina en una única transacción SQL registros de **más de 40 tablas** (IA, chatbot, campañas, CRM, pedidos, catálogo, pagos, suscripciones, `stores` y `auth.users`).
2. **Acoplamiento de Imports hacia `server/chatbot/*`:**
   - `orders`, `catalog`, `domains`, `mi_web`, `plans_billing`, `mcp`, `store_settings`, `storefront_api` y `server/agent` importan directamente `chatbotRealtime.ts` (`publishStoreInvalidate`, `publishStoreEvent`), `storeContext.ts` (`invalidateStoreContextCache`), `chatbotStoreRepo.ts`, `evolutionClient.ts` o `chatbotRuntime.ts`.
3. **Acoplamiento en `ordersService.ts` y `storefrontApiService.ts`:**
   - `ordersService.ts` llama de forma directa a `promotions` (`evaluatePromotionForOrder`), `shipping_payments` (`createMercadoPagoOrderPaymentLink`), `chatbotRuntime` (`cancelAllChatbotDebounceForStore`), `chatbotStoreRepo` y `store_settings`.
4. **Acoplamiento de `server/agent/confirmationStore.ts`:**
   - Importa mutadores directos de 7 módulos (`store_settings`, `promotions`, `orders`, `mi_web`, `shipping_payments`, `chatbot`, `caja`).
5. **Estado Local en Memoria y Timers de Proceso (`server.ts`):**
   - `server/modules/chatbot/chatbotRuntime.ts` mantiene `Map` y `setTimeout` en memoria (cola debounce de mensajes, deduplicación de media, cooldowns).
   - `server.ts` levanta `setInterval` acoplados en el mismo proceso para: monitor de salud WhatsApp (`chatbotModule`), refresco de tokens Mercado Pago (`mercadoPagoService.ts`), verificación DNS/Cloudflare (`domainsService.ts`) y heartbeats SSE (`chatbotRealtime.ts`).

---

## PASO 2: Propuesta de Arquitectura de Microservicios

### 2.1 Bounded Contexts y División Propuesta (7 Microservicios + Edge/BFF)
Para evitar caer en *nano-servicios* con latencia excesiva y transacciones distribuidas inviables (especialmente en checkout y storefront público), se proponen **7 microservicios de dominio/plataforma** más un **API Gateway & Storefront BFF**:

1. **`api-gateway-bff` (Edge Routing, Subdomain Dispatcher & Hot Storefront Cache)**
   - **Justificación:** Hoy `server.ts` + `hostRouter.ts` + `hotPublicFastify.ts` ya separan tráfico por subdominios (`accounts.*`, `app.*`, `admin.*`, `api.*`, dominios custom) y sirven lecturas calientes en Fastify. Este componente unifica el enrutamiento externo, proyección de lectura rápida en Redis y entrega de los frontends (`src/groups/*`).
2. **`identity-idp-service` (Identidad, OIDC/OAuth 2.1, RBAC y Auth Headless de Compradores)**
   - **Justificación:** Ya cuenta con aislamiento natural en `accounts.*` y tablas propias (`OAuthClient`, `IdpSession`, `CustomerAccount`, etc.). Su ciclo de cambio y requisitos criptográficos/seguridad (JWKS RS256, MFA, Passkeys, PKCE) son totalmente independientes del negocio comercial.
3. **`catalog-promotions-service` (Catálogo, Inventario Lógico, Promociones y Configuración Mi Web)**
   - **Justificación:** Productos, variantes, listas mayoristas (`ProductWholesaleTier`), reglas de promoción y visibilidad/diseño de la tienda forman un agregado cohesivo. Separar `promotions` de `catalog` en fase inicial generaría llamadas síncronas constantes para calcular precios de vitrina.
4. **`orders-payments-service` (Pedidos, POS/Caja, Envíos y Pasarelas de Pago)**
   - **Justificación:** `orders`, `caja` y `shipping_payments` participan dentro del mismo invariante transaccional de checkout (cálculo de tarifas de envío, creación del pedido, generación del link de Mercado Pago, registro de comprobante y confirmación de cobro/POS). Mantenerlos en un mismo bounded context evita un *Distributed Monolith* con 2PC.
5. **`crm-analytics-service` (CRM de Compradores, Segmentación y Analítica/Visitas)**
   - **Justificación:** `StoreCustomer`, etiquetas, campos personalizados, segmentos y telemetría de visitas (`StoreVisit`) tienen un ritmo de crecimiento alto en lecturas/escrituras analíticas y no deben bloquear el checkout ni el motor conversacional.
6. **`chatbot-ai-service` (Subdividido internamente en `chatbot-api` + `chatbot-ai-worker` + Copiloto Maya)**
   - **Justificación:** Es el dominio de mayor carga CPU/IO externo (webhooks Evolution Go, transcripción de audio/visión, llamadas LLM de varios segundos, SSE en vivo). Debe escalar horizontalmente de forma independiente al resto de la plataforma.
7. **`saas-billing-admin-service` (Suscripciones, Billetera SaaS, Dominios, Novedades y Superadmin)**
   - **Justificación:** Gestiona la relación B2B plataforma-comercio (`PlanConfig`, `Subscription`, `BalanceTransaction`, `StoreDomain`, `AdminAuditLog`, `SaasSetting`). Tiene requisitos estrictos de auditoría e inmutabilidad financiera separados del tráfico B2C de las tiendas.
8. **`media-notifications-service` (Servicio Transversal de Soporte: R2 Media + Push/Email/Alertas)**
   - **Justificación:** Centraliza el acceso a credenciales de Cloudflare R2 (`PRIVATE_MEDIA_SECRET`), firmas/proxy de comprobantes privados, Web Push VAPID y envío de correos Resend/alertas, permitiendo que ningún servicio de negocio necesite secretos de infraestructura de mensajería/storage.

> **Nota sobre `mcp` (`server/modules/mcp/`):** El servidor MCP se mantiene como un adaptador/BFF sobre `api.*` conectado vía `identity-idp-service` (para tokens OAuth) y llamando por APIs internas a `catalog-promotions`, `orders-payments` y `crm-analytics`, o integrado inicialmente dentro de `api-gateway-bff` / `mcp-gateway`.

---

### 2.2 Ficha Detallada por Microservicio

| Servicio | Responsabilidad Principal | Módulos / Archivos Actuales que Migran | API (Externa / Interna) | Base de Datos Propia (Tablas Prisma) |
|---|---|---|---|---|
| **`api-gateway-bff`** | Terminación TLS, resolución de host (`accounts/app/admin/api`/custom domains), caché L1/L2 lectura rápida vitrina, hosting SPA/PWA y proxy MCP. | `server/middleware/hostRouter.ts`, `server/core/hotPublicFastify.ts`, `server/modules/public_storefront/*`, `server/modules/mi_web/miWebRouter.ts` (lectura pública), `server/modules/domains/hostResolution.ts`, `server/modules/mcp/*`, `lib/hostConfig.ts`, `lib/reserved.ts`, `src/*` | **Pública:** `/api/public/store/:slug/*`, `/api/store/:slug`, `/api/orders/track/:orderId`, `/api/mcp*`, `/api/domains/resolve` | **Redis Read-Model** (sin PostgreSQL propio; consume eventos para invalidar/hidratar proyecciones). |
| **`identity-idp-service`** | Emisión de JWT RS256 (JWKS), sesiones IdP, Google OAuth, RBAC por tienda (`StoreMember`), Auth de clientes finales (OTP, Password, Passkeys, PKCE) y API Keys. | `server/modules/oidc/*`, `server/modules/auth/*`, rutas OAuth de `server/modules/storefront_api/storefrontApiRouter.ts`, `src/groups/accounts/*` (frontend OIDC opcionalmente servido por Gateway). | **Pública (`accounts.*`/`api.*`):** `/api/idp/*`, `/api/oauth/*`, `/api/auth/*`, `/api/storefront/v1/oauth/*`<br>**Interna:** `/internal/v1/auth/introspect`, `/internal/v1/stores/:id/members` | **DB `identity_db`:** `User`, `UserOnboardingProfile`, `StoreMember`, `StoreApiKey`, `OAuthClient`, `IdpSession`, `OAuthAuthorizationCode`, `OAuthToken`, `OAuthConsent`, `OidcSigningKey`, `OAuthAuditLog`, `CustomerAccount`, `CustomerPasskey`, `CustomerAddress`, `CustomerOtpChallenge`, `CustomerSession`, `CustomerOAuthCode`. |
| **`catalog-promotions-service`** | CRUD catálogo, variantes/mayorista, historial de precios, inventario lógico (`StockMovement`), reglas promocionales, horarios y configuración `Mi Web`. | `server/modules/catalog/*`, `server/modules/promotions/*`, `server/modules/mi_web/*`, rutas `/products` de `storefront_api`. | **Pública:** `/api/products*`, `/api/categories*`, `/api/catalog/*`, `/api/promotions*`, `/api/mi-web/*`, `/api/storefront/v1/products*`<br>**Interna:** `ReserveStock`, `ReleaseStock`, `EvaluatePromotions`, `GetCatalogSnapshot` | **DB `catalog_db`:** `Category`, `Product`, `ProductWholesaleTier`, `ProductVariant`, `ProductVariantOption`, `ProductPriceHistory`, `StockMovement`, `Promotion`, `PromotionProduct`, `PromotionCategory`, `PromotionHistory`, `DaySchedule`, `TimeRange` + réplica ligera `StoreCatalogProfile` (solo `storeId`, `slug`, `isDisabled`, `productLimit`). |
| **`orders-payments-service`** | Creación/estado de pedidos, seguimiento público, POS/Caja, zonas y tarifas de envío, integración Mercado Pago (OAuth/links/IPN) y métodos QR manuales. | `server/modules/orders/*`, `server/modules/caja/*`, `server/modules/shipping_payments/*`, rutas `/orders` de `storefront_api`. | **Pública:** `/api/orders*`, `/api/caja/*`, `/api/payments/mercadopago/*`, `/api/shipping/*`, `/api/storefront/v1/orders*`, `/api/storefront/v1/my-orders*`<br>**Interna:** `CreateOrderFromBot`, `GetOrderMetrics` | **DB `orders_db`:** `Order`, `OrderItem`, `OrderHistory`, `OrderOnlinePayment`, `ShippingZone`, `ShippingDeliveryType`, `ShippingSchedulePromise`, `ShippingPickupDaySchedule`, `ShippingPickupTimeSlot`, `StoreShippingIntegration`, `StorePaymentConfig`, `StoreManualPaymentMethod`, `StoreMercadoPagoCredential`, `MercadoPagoOAuthState` (+ snapshot de config caja). |
| **`crm-analytics-service`** | Directorio de clientes por tienda, tags, campos dinámicos, segmentos, línea temporal de eventos y analítica de visitas/conversión. | `server/modules/crm/*`, `server/modules/reports/*`. | **Pública:** `/api/crm/*`, `/api/visits`, `/api/reports/*`<br>**Interna:** `UpsertCustomerFromChannel`, `GetCustomerProfile` | **DB `crm_db`:** `StoreCustomer`, `StoreCustomerTag`, `StoreCustomerEvent`, `ContactCustomField`, `StoreCustomerFieldValue`, `ContactSegment`, `ContactSegmentGroup`, `ContactSegmentCondition`, `StoreVisit`. |
| **`chatbot-ai-service`** (`api` + `worker`) | **API:** Inbox, SSE en tiempo real, canales Evolution Go, editor de flujos y Copiloto Maya.<br>**Worker:** Ingesta webhook, cola debounce BullMQ, motor LLM, transcripción y visión de comprobantes. | `server/modules/chatbot/*`, `server/chatbot/*`, `server/agent/*`. | **Pública:** `/api/chatbot/*`, `/api/agent/*`, `/api/webhooks/evolution/*`<br>**Interna:** `SendWhatsAppAlert`, `PublishRealtimeInvalidate` | **DB `chatbot_db`:** `ChatbotConfig`, `ChatbotChannelConfig`, `ChatbotPauseRule`, `ChatbotTag`, `ChatbotConversationTag`, `ChatbotConversation`, `ChatbotMessage`, `ChatbotTemplate`, `ChatbotPaymentRequest`, `StoreMayaNumber`, `StoreIntegration`, `ChatbotAgentConfig`, `ChatbotAgentConfigVersion`, `AgentFlowNode`, `AgentFlowEdge`, `AgentFlowDataSlot`, `AgentFlowAutoRule`, `AgentFlowMediaItem`, `AgentCheckoutVariation`, `AgentCheckoutVariationDelivery`, `AgentCopilotSession`, `AgentCopilotMessage`, `AiActionLog`. |
| **`saas-billing-admin-service`** | Ciclo de vida de tiendas (`Store`), dominios custom Cloudflare, planes, suscripciones, billetera/recargas, novedades, feedbacks y panel Superadmin. | `server/modules/plans_billing/*`, `server/modules/admin_saas/*`, `server/modules/domains/*` (control plane), `server/modules/store_settings/*`. | **Pública:** `/api/plans*`, `/api/balance/*`, `/api/store/settings`, `/api/domains*`, `/api/admin/*`, `/api/news`, `/api/feedbacks`, `/api/saas/config`<br>**Interna:** `GetStoreEntitlements`, `CheckDomainOwner` | **DB `saas_db`:** `Store`, `StoreDomain`, `Subscription`, `PlanConfig`, `BalanceTransaction`, `StoreBillingCard`, `BusinessCategory`, `SaasSetting`, `NewsItem`, `Feedback`, `AdminAuditLog`. |
| **`media-notifications-service`** | Upload/borrado en Cloudflare R2, firma/proxy de media privada (comprobantes/audios), gestión VAPID + envío Web Push y emails Resend. | `server/modules/media_r2/*`, `server/push/*`, `server/privateMediaCrypto.ts`, `server/maintenanceAudit.ts` (lógica R2). | **Pública:** `/api/r2/*`, `/api/media/private`, `/api/push/*`<br>**Interna:** `SignPrivateMedia`, `SendPush`, `SendEmail` | **DB `notifications_db`:** `PushSubscription`, `PushVapidConfig`, `MediaAssetRegistry` (nueva tabla ligera para ownership/TTL de objetos R2 y auditoría de huérfanos). |

> **Eliminación de FKs Cross-DB:** Todas las relaciones actuales tipo `store Store @relation(fields: [storeId], references: [id], onDelete: Cascade)` en tablas fuera de `saas_db` pasan a ser **identificadores lógicos (`storeId: String`)** sin FK física entre bases de datos. Los campos de usuario (`userId`, `customerId`) también pasan a ser IDs lógicos validados por JWT o eventos.

---

### 2.3 Comunicación entre Servicios: Síncrona vs. Asíncrona

#### Comunicación Síncrona (REST/JSON interno sobre HTTP/2 o gRPC con Protobuf)
Se usa **solo cuando el usuario o flujo requiere respuesta inmediata y consistente de lectura o validación bloqueante**:
- **`api-gateway-bff` → servicios:** Enrutamiento REST/HTTP2 con timeouts estrictos (`2s–5s` lecturas, `8s` mutaciones).
- **`orders-payments-service` → `catalog-promotions-service` (gRPC / REST interno):** Validar precios vigentes, calcular descuentos de promoción y ejecutar **reserva atómica de stock** (`ReserveStock`) en checkout.
- **`chatbot-ai-worker` / `agent` → `orders-payments` / `catalog-promotions` / `crm`:** Lectura rápida de catálogo (`GetCatalogSnapshot`) y ejecución de acciones confirmadas del Copiloto Maya (reemplazando los imports directos de `server/agent/confirmationStore.ts` por llamadas HTTP firmadas con `idempotencyKey`).
- **Reglas de resiliencia:** Timeouts explícitos, *Circuit Breaker* (ej. `opossum`), *retries* con *exponential backoff* **solo en operaciones idempotentes o GET**, y degradación elegante (ej. si `crm` no responde durante checkout, el pedido se crea y el CRM se actualiza luego vía evento).

#### Comunicación Asíncrona (Event Bus & Colas de Trabajo)
Evoluciona el actual `server/core/eventBus.ts` (`lidini:domain:events` sobre Redis) a un broker durable con colas y *Dead Letter Queue* (**BullMQ sobre Redis Streams** en fase intermedia; **RabbitMQ o NATS JetStream** al escalar):

| Evento de Dominio | Productor | Consumidores | Uso Principal |
|---|---|---|---|
| `store.created` / `store.updated` / `store.suspended` | `saas-billing-admin` | `catalog`, `orders`, `chatbot`, `identity`, `gateway-bff` | Actualizar réplicas locales de estado de tienda, invalidar caché de host/vitrina y pausar bot si hay suspensión. |
| `store.plan_entitlements_changed` | `saas-billing-admin` | `catalog`, `domains`, `chatbot`, `gateway-bff` | Actualizar cuota `productLimit` (reemplaza trigger `enforce_store_product_limit`), habilitar/deshabilitar dominios custom y plan IA. |
| `store.offboarding_requested` | `saas-billing-admin` | Todos los servicios | Iniciar Saga de borrado en cascada por dominio (reemplaza RPC `admin_delete_store`). |
| `catalog.product_changed` / `catalog.stock_changed` / `catalog.promotion_changed` | `catalog-promotions` | `gateway-bff`, `chatbot-ai`, `mcp` | Invalidar caché pública de storefront, rehidratar contexto del agente IA y emitir SSE al panel. |
| `order.created` / `order.status_changed` | `orders-payments` | `crm-analytics`, `chatbot-ai`, `media-notifications`, `gateway-bff` | Actualizar métricas de cliente (reemplaza trigger `orders_sync_customer_stats`), enviar alerta WhatsApp/Push y refrescar SSE. |
| `payment.mercadopago_approved` / `payment.rejected` | `orders-payments` | `orders-payments` (interno), `chatbot-ai`, `media-notifications` | Marcar pedido cobrado, notificar al cliente en WhatsApp y enviar push al dueño. |
| `chatbot.inbound_received` (Job de cola) | `chatbot-api` (webhook) | `chatbot-ai-worker` | Debounce distribuido en Redis/BullMQ antes de invocar LLM. |
| `chatbot.conversation_contact_synced` | `chatbot-ai` | `crm-analytics` | Sincronizar teléfono/nombre/estado sin triggers SQL (`trg_sync_chatbot_conv_to_customer`). |
| `crm.customer_updated` | `crm-analytics` | `chatbot-ai`, `gateway-bff` | Actualizar contexto de conversación y refrescar bandeja SSE. |
| `media.orphan_cleanup_requested` | Varios (`orders`, `chatbot`, `catalog`) | `media-notifications` | Borrado diferido/asíncrono de objetos en R2 sin bloquear requests HTTP. |

---

### 2.4 Componentes Transversales

1. **API Gateway (`api-gateway-bff` + Proxy Edge):**
   - Capa Edge (Traefik / Kong / Envoy o Fastify Gateway dedicado) frente a los servicios internos.
   - Mantiene las reglas de `lib/hostConfig.ts` (`accounts.*`, `app.*`, `admin.*`, `api.*`, `*.lidini.com`, CNAME custom) mediante consulta al *read-model* en Redis alimentado por `saas-billing-admin`.
   - Rate Limiting distribuido por IP/tenant/API Key (migrando `createDistributedRateLimiter`), compresión gzip/brotli y CORS por origen autorizado (`allowedOrigins` de `Store`).
2. **Autenticación y Autorización (Zero-Trust Interno):**
   - **Tráfico Externo (Usuarios/Clientes/MCP):** `identity-idp-service` emite tokens JWT firmados con **RS256** (`OidcSigningKey`). El API Gateway valida la firma localmente usando el endpoint JWKS (`/api/oauth/jwks`) cacheado en memoria/Redis e inyecta headers firmados hacia adentro (`X-Actor-Id`, `X-Actor-Role`, `X-Store-Id`, `X-Permissions`).
   - **Compradores Headless:** Validación de `CustomerSession` / Customer JWT por el Gateway o `identity-idp-service`.
   - **Tráfico Interno (Servicio → Servicio):** *Service Tokens* efímeros (JWT HMAC/EdDSA de corta duración con `iss`/`aud` por servicio) o **mTLS** en malla/red privada para impedir que un servicio llame a endpoints internos sin autorización.
3. **Configuración Centralizada y Secretos:**
   - Reemplazo progresivo del `.env` monolítico (`server/config/env.ts`) por un gestor centralizado (**Doppler**, **HashiCorp Vault** o **GCP Secret Manager**), inyectando a cada servicio únicamente sus secretos (principio de mínimo privilegio: `orders-payments` no ve claves LLM, `catalog` no ve tokens de Mercado Pago).
   - Paquete interno `@lidini/config` con validación estricta Zod al arranque (`fail-fast`).
4. **Observabilidad:**
   - **Tracing Distribuido:** OpenTelemetry SDK en Node/Fastify/Express/Prisma propagando `traceparent` (W3C Trace Context) tanto en llamadas HTTP/gRPC como en el metadata de eventos en cola.
   - **Logging Estructurado:** `pino` en formato JSON obligatorio con campos estándar (`service`, `traceId`, `storeId`, `requestId`, `durationMs`, sin PII ni tokens).
   - **Métricas y Healthchecks:** Endpoints `/healthz` (liveness) y `/readyz` (readiness verificando DB + Redis + Broker) en cada microservicio; métricas Prometheus (`/metrics`: latencia p95/p99, tasa de error 5xx, profundidad de cola `chatbot-worker`, hit ratio de caché storefront).

---

### 2.5 Consistencia de Datos Distribuida (Sagas, Outbox y Reemplazo de Triggers SQL)

Al dividir `prisma/schema.prisma` en bases/esquemas propios, se deben reemplazar las transacciones locales multi-módulo y los **triggers SQL cross-table** mediante **Transactional Outbox + Idempotency Keys + Sagas**:

#### Patrón Base: Transactional Outbox + Idempotencia
- Cada servicio con PostgreSQL propio incorpora una tabla `outbox_events (id, aggregateType, aggregateId, eventType, payload, createdAt, publishedAt)` y una tabla `processed_events (eventId, consumerGroup, processedAt)`.
- Toda mutación de negocio escribe en su tabla + inserta en `outbox_events` **dentro de la misma transacción local**. Un *relay* (polling ligero o `LISTEN/NOTIFY` / Debezium) publica al broker con garantía *at-least-once*, y los consumidores deduplican por `eventId`.

#### Sagas Críticas Basadas en los Flujos Reales del Repositorio

1. **Saga de Checkout y Creación de Pedido (`orders-payments` ↔ `catalog-promotions` ↔ `crm` ↔ `notifications/chatbot`):**
   - *Problema actual:* `ordersService.ts` llama directo a `promotions` y Mercado Pago, mientras triggers SQL (`orders_after_status_stock`, `orders_sync_customer_stats`) modifican `products` y `store_customers` en la misma transacción.
   - *Flujo Saga (Orquestada por `orders-payments` para el paso crítico + Coreografiada para efectos secundarios):*
     1. `orders-payments` valida carrito/envío con `idempotencyKey` y crea el pedido en estado `pending_stock_reservation`.
     2. Llama síncronamente a `catalog-promotions` (`POST /internal/v1/inventory/reserve` con `orderId` + ítems) para descontar/reservar stock y validar promos vigentes.
     3. **Compensación si falla paso 2 o falla pago síncrono:** `orders-payments` marca pedido `rejected_stock` o emite `order.reservation_release_requested` → `catalog-promotions` libera el stock (`StockMovement` de reversión).
     4. Si reserva OK y aplica pago online, crea preferencia/link en Mercado Pago y marca pedido `Pendiente`.
     5. Al confirmar en BD local, inserta evento `order.created` en su `outbox_events`.
     6. `crm-analytics` consume `order.created` y actualiza `ordersCount` / `totalSpent` (reemplazando `trg_orders_sync_customer_stats`).
     7. `chatbot-ai` y `media-notifications` consumen `order.created` para cancelar debounce pendiente y enviar push/WhatsApp.

2. **Saga de Facturación SaaS, Recargas y Límites de Plan (`saas-billing-admin` ↔ `catalog` ↔ `domains`):**
   - *Problema actual:* RPCs `pay_plan_with_balance` y `admin_review_recharge` + trigger `enforce_store_product_limit`.
   - *Solución:*
     - La integridad del saldo (`stores.balance` + `balance_transactions`) permanece **100% atómica dentro de `saas_db`** usando bloqueo optimista/pesimista (`SELECT ... FOR UPDATE`) dentro de `saas-billing-admin`.
     - Al activarse/vencer/cancelar un plan, `saas-billing-admin` emite vía Outbox `store.plan_entitlements_changed` con `{ maxProducts, allowCustomDomains, chatbotTier }`.
     - `catalog-promotions` guarda ese entitlement en una tabla local de proyección (`store_entitlements`) y valida el límite en capa de aplicación (reemplazando el trigger SQL cross-table).

3. **Saga de Eliminación de Tienda (`admin_delete_store` distribuido):**
   - *Problema actual:* La función PL/pgSQL `admin_delete_store()` borra 40+ tablas + `auth.users` en una sola transacción.
   - *Solución (Saga Coreografiada + Soft Delete Inmediato):*
     1. `saas-billing-admin` marca la tienda como `deletedAt = NOW(), isDisabled = true` en una transacción rápida y emite `store.offboarding_requested` (o `store.hard_delete_requested`).
     2. Cada servicio suscriptor (`chatbot-ai`, `crm-analytics`, `orders-payments`, `catalog-promotions`, `media-notifications`, `identity-idp`) ejecuta su limpieza/anonimización local (y `media-notifications` encola borrado de objetos en R2) y emite `<servicio>.store_purged`.
     3. Cuando todos reportan `store_purged` (o tras ventana de retención), `saas-billing-admin` cierra el registro de auditoría en `admin_audit_logs`.

---

### 2.6 Estructura de Carpetas Recomendada: Monorepo vs. Multi-Repo

**Recomendación Fuerte: Monorepo (`pnpm workspaces` + `Turborepo`).**

**Justificación técnica:**
- El sistema actual comparte contratos TypeScript/Zod estrictos (`server/core/types.ts`, esquemas Zod de payloads, `lib/hostConfig.ts`, `lib/reserved.ts`), además de tener 3 grupos de frontend (`accounts`, `app`, `admin`) y múltiples clientes internos.
- En un equipo pequeño/mediano, un **multi-repo** prematuro multiplica la fricción de versionar paquetes privados npm, sincronizar contratos de eventos y coordinar PRs entre Gateway, IdP y módulos. Un Monorepo permite *builds* incrementales independientes por servicio (cada servicio tiene su propio `Dockerfile` y despliegue autónomo) manteniendo tipos compartidos en tiempo de compilación.

```text
lidini-platform/
├── pnpm-workspace.yaml
├── turbo.json
├── apps/
│   ├── web-app/                     # SPA/PWA actual (src/groups/app, admin, accounts + views)
│   └── api-gateway-bff/             # Fastify Edge/BFF + hostRouter + hot store cache + MCP proxy
├── services/
│   ├── identity-idp-service/        # OIDC/OAuth 2.1, auth merchant, customer headless auth
│   ├── catalog-promotions-service/  # Catálogo, variantes, stock, promociones, mi_web config
│   ├── orders-payments-service/     # Pedidos, caja POS, envíos, Mercado Pago, QR manuales
│   ├── crm-analytics-service/       # CRM contactos, segmentos, visitas, reportes
│   ├── chatbot-api-service/         # Inbox, SSE realtime, canales, flujos, Copiloto Maya
│   ├── chatbot-ai-worker/           # Consumidor BullMQ: webhooks WA, debounce, LLM, visión/audio
│   ├── saas-billing-admin-service/  # Tiendas, dominios Cloudflare, planes, billetera, admin_saas
│   └── media-notifications-service/ # R2 private/public media, Web Push VAPID, Resend emails
├── packages/
│   ├── contracts/                   # Esquemas Zod de REST/gRPC y Async Domain Events
│   ├── auth-sdk/                    # Middleware verificación JWKS + service-to-service tokens
│   ├── config/                      # Carga y validación Zod centralizada de env/secretos
│   ├── observability/               # Pino logger + OpenTelemetry + /healthz /readyz + Prometheus
│   ├── outbox-sdk/                  # Librería común Transactional Outbox + Idempotency guard
│   └── domain-shared/               # lib/reserved.ts, lib/hostConfig.ts, formatters puros
├── infra/
│   ├── docker/                      # Dockerfiles multi-stage por servicio y docker-compose.dev.yml
│   ├── k8s/                         # Helm charts / Cloud Run manifests por servicio
│   └── ci/                          # GitHub Actions (build/test selectivo con Turborepo)
└── docs/
```

---

### 2.7 Diagrama de Arquitectura Objetivo (Mermaid)

```mermaid
flowchart TB
    subgraph Clients["Clientes y Canales Externos"]
        WebBrowser["Navegador / PWA\n(accounts.* / app.* / admin.* / *.lidini.com / CNAME)"]
        StorefrontAPI["Storefronts Headless & Agentes MCP\n(api.lidini.com)"]
        EvolutionGo["Evolution Go\n(WhatsApp Webhooks)"]
        MPExternal["Mercado Pago & Cloudflare APIs"]
    end

    subgraph Edge["Capa Edge / Gateway"]
        Gateway["api-gateway-bff (Fastify + Proxy)\nHost Router · JWKS Auth · Rate Limit · Hot Public Storefront Cache"]
    end

    subgraph Services["Microservicios de Dominio y Plataforma"]
        Identity["identity-idp-service\n(OIDC RS256 · Merchant Auth · Customer PKCE/Passkeys)"]
        Saas["saas-billing-admin-service\n(Stores · Dominios · Planes · Billetera · Admin)"]
        Catalog["catalog-promotions-service\n(Productos · Stock · Promos · Mi Web)"]
        Orders["orders-payments-service\n(Pedidos · Caja POS · Envíos · Mercado Pago)"]
        CRM["crm-analytics-service\n(Clientes · Segmentos · Visitas · Reportes)"]
        ChatbotAPI["chatbot-api-service\n(Inbox · SSE Realtime · Flows · Copiloto Maya)"]
        ChatbotWorker["chatbot-ai-worker\n(Debounce · LLM Gemini/OpenAI · Audio/Visión)"]
        MediaNotif["media-notifications-service\n(R2 Private Proxy · Web Push VAPID · Email)"]
    end

    subgraph Infra["Infraestructura Compartida & Persistencia"]
        Broker[("Event Broker / Queues\nRedis Streams / BullMQ -> RabbitMQ / NATS")]
        RedisCache[("Redis Cluster\nHot Cache · Rate Limit · SSE PubSub · Debounce")]
        R2[("Cloudflare R2\nMedia Pública y Privada")]
        OBS["Observabilidad & Config\nOpenTelemetry · Prometheus/Grafana · Vault/Secrets"]
    end

    subgraph DBs["Bases de Datos Aisladas (PostgreSQL Schema-per-Service -> DB Dedicada)"]
        DB_Id[("identity_db")]
        DB_Saas[("saas_db")]
        DB_Cat[("catalog_db")]
        DB_Ord[("orders_db")]
        DB_CRM[("crm_db")]
        DB_Bot[("chatbot_db")]
        DB_Notif[("notifications_db")]
    end

    WebBrowser --> Gateway
    StorefrontAPI --> Gateway
    EvolutionGo -->|Webhooks HTTPS| Gateway
    MPExternal -->|IPN Webhooks| Gateway

    Gateway -->|Auth / JWKS| Identity
    Gateway -->|Hot Cache / PubSub| RedisCache
    Gateway --> Saas
    Gateway --> Catalog
    Gateway --> Orders
    Gateway --> CRM
    Gateway --> ChatbotAPI
    Gateway --> MediaNotif

    Orders <-->|gRPC / REST Sync: Stock y Promos| Catalog
    Orders -->|REST Sync: MP OAuth/Links| MPExternal
    Saas -->|DNS/SSL Custom Hostnames| MPExternal
    ChatbotAPI -->|Encola Jobs| Broker
    Broker -->|Consume Jobs| ChatbotWorker
    ChatbotWorker -->|Tools / Checkout / Catálogo| Orders
    ChatbotWorker -->|Catálogo| Catalog
    ChatbotWorker -->|Envía Mensajes| EvolutionGo

    Saas -.->|Outbox Events| Broker
    Catalog -.->|Outbox Events| Broker
    Orders -.->|Outbox Events| Broker
    CRM -.->|Outbox Events| Broker
    ChatbotAPI -.->|Outbox Events| Broker
    Broker -.->|Async Sync / Invalidación| Gateway
    Broker -.->|CRM Stats / Alertas / Push| CRM
    Broker -.->|Alertas / Push / Media Cleanup| MediaNotif

    Identity --- DB_Id
    Saas --- DB_Saas
    Catalog --- DB_Cat
    Orders --- DB_Ord
    CRM --- DB_CRM
    ChatbotAPI --- DB_Bot
    ChatbotWorker --- DB_Bot
    MediaNotif --- DB_Notif
    MediaNotif --- R2
```

---

## PASO 3: Estrategia de Migración Gradual (Strangler Fig)

La migración se plantea mediante el patrón **Strangler Fig** en **7 fases incrementales** (Fase 0 preparatoria + Fases 1 a 6 de extracción), comenzando por los componentes con **menor acoplamiento de datos transaccionales y mayor beneficio operativo/escalabilidad**. Ningún cliente o subdominio se apaga de golpe: `api-gateway-bff` redirige ruta por ruta con soporte de *canary* y *rollback* inmediato.

---

### Fase 0: Desacoplamiento Preparatorio dentro del Monolito (Prerrequisito Obligatorio)
**Objetivo:** Romper los acoplamientos ocultos en PostgreSQL y en memoria antes de mover el primer proceso fuera del monolito.
- **Cambios estructurales y reescrituras:**
  1. **Eliminar triggers SQL cross-domain en PostgreSQL** (vía nuevas migraciones Prisma):
     - Reemplazar `trg_orders_after_status_stock` / `trg_order_items_*_stock` moviendo la lógica transaccional explícita al servicio `ordersService.ts` + repositorio `catalog`.
     - Reemplazar `trg_orders_sync_customer_stats` por consumo del evento `order.created`/`order.status_changed` en `crm`.
     - Reemplazar `trg_sync_chatbot_conv_to_customer` y `trg_sync_store_customer_to_convs` por eventos de dominio entre `chatbot` y `crm`.
     - Reemplazar `trg_enforce_store_product_limit` por validación explícita en `catalogService.ts` leyendo `resolveStorePlanSnapshot`.
  2. **Implementar Transactional Outbox en el monolito:**
     - Añadir modelo `OutboxEvent` en `prisma/schema.prisma` y conectar `server/core/eventBus.ts` a un *Outbox Relay* sobre Redis en lugar de emitir solo en memoria post-commit.
  3. **Externalizar estado en memoria de `chatbotRuntime.ts`:**
     - Reemplazar los `Map` locales y `setTimeout` (`pendingDebounceTimers`, dedup de media, cooldowns) por colas Redis/BullMQ (siguiendo la línea ya iniciada en `docs/CHATBOT_WORKER_SPLIT.md`).
  4. **Desacoplar `server/agent/confirmationStore.ts` y `server.ts`:**
     - Convertir llamadas directas a funciones de otros módulos en llamadas vía un adaptador de comandos internos (`InternalCommandBus`), preparando su conversión a HTTP/gRPC.
  5. **Añadir contenedores base (`infra/docker/*`) y OpenTelemetry básico** en `server.ts`.

---

### Fase 1: Extracción de `chatbot-ai-worker` (Menor acoplamiento de salida, mayor consumo de CPU/LLM)
**Por qué primero:** Los picos de webhooks de Evolution Go, transcripción de audio y llamadas LLM bloquean actualmente el Event Loop de Node que atiende también el storefront y checkout. Ya existe un diseño base en `docs/CHATBOT_WORKER_SPLIT.md`.
- **Archivos que se mueven:**
  - `server/chatbot/aiEngine.ts`, `server/chatbot/aiProvider.ts`, `server/chatbot/evolutionClient.ts`, `server/chatbot/agentConfigTypes.ts`.
  - Lógica de procesamiento pesado de `server/modules/chatbot/chatbotAiOrchestrator.ts` y timers/colas de `server/modules/chatbot/chatbotRuntime.ts`.
- **Archivos que se dividen:**
  - `server/modules/chatbot/webhookHandler.ts`: la recepción HTTP se queda ligera validando firma y encolando el payload en Redis/BullMQ; el procesamiento pasa al worker.
  - `server/modules/chatbot/adminAndMonitorRoutes.ts`: el `setInterval` de salud Evolution Go (`startChatbotHealthMonitor`) sale de `server.ts` hacia el worker o un cron dedicado.
- **Archivos que se reescriben:**
  - `chatbotAiOrchestrator.ts`: en vez de importar `createFullOrder` (`../orders`), `createMercadoPagoOrderPaymentLink` (`../shipping_payments`) y `dispatchPaymentReceiptPush` (`../../push`), invoca endpoints internos del monolito vía HTTP autenticado (`X-Internal-Service-Token`).
  - `server/chatbot/storeContext.ts`: reemplaza imports de `catalogRepo` y `shippingPaymentsService` por lectura de proyección cacheada en Redis o API interna.

---

### Fase 2: Extracción de `media-notifications-service` (R2 Media + Push + Email)
**Por qué segundo:** Tiene frontera I/O muy clara (Cloudflare R2, VAPID keys, Resend), tablas propias (`PushSubscription`, `PushVapidConfig`) y casi cero lógica de negocio acoplada.
- **Archivos que se mueven:**
  - `server/modules/media_r2/*`, `server/privateMediaCrypto.ts`, `server/push/*`, envío email Resend de `server/modules/auth/` y `oidc/`.
- **Archivos que se dividen:**
  - `server/maintenanceAudit.ts` y `server/modules/admin_saas/securityMaintenanceRoutes.ts`: la auditoría de huérfanos en R2 se expone como endpoint interno en `media-notifications-service`, consultando referencias activas vía API.
- **Archivos que se reescriben:**
  - `server.ts`: deja de ejecutar `getOrInitVapidKeys()`, `validatePrivateMediaSecretConfig()` y `migrateLegacyPublicPrivateAssets()` al bootear.
  - `orders`, `catalog`, `chatbot` y `shipping_payments` reemplazan llamadas directas a `uploadMediaBuffer` / `deleteMediaUrl` / `dispatchOrderPushNotification` por eventos (`notification.push_requested`, `media.delete_requested`) o subida directa firmada al servicio R2.

---

### Fase 3: Extracción de `identity-idp-service` (`oidc` + `auth` + `CustomerAccount`)
**Por qué tercero:** El código ya fue separado recientemente por subdominios (`accountsIdpRouter.ts`, `apiOAuthRouter.ts`, `appOidcClientRouter.ts`, `adminOidcClientRouter.ts` y `docs/SUBDOMAIN_OIDC_MIGRATION.md`), y sus 17 tablas de identidad casi no tienen joins transaccionales con pedidos o catálogo.
- **Archivos que se mueven:**
  - `server/modules/oidc/*`, `server/modules/auth/*`.
  - Endpoints `/api/storefront/v1/oauth/*` y `/api/public/store/:slug/auth/*` de `storefrontApiRouter.ts` y `publicStorefrontRouter.ts`.
- **Archivos que se dividen:**
  - `server/modules/auth/authService.ts`: separar la emisión/validación de sesión/JWKS (va a `identity-idp-service`) de `getVerifiedAuth` local en otros servicios (se convierte en librería compartida `packages/auth-sdk` que valida JWT contra JWKS sin ir a BD en cada request).
  - `prisma/schema.prisma`: extraer los 17 modelos de identidad a `services/identity-idp-service/prisma/schema.prisma` (rompiendo FKs hacia `Store`).
- **Archivos que se reescriben:**
  - `server.ts` y `src/groups/accounts/*`: el Gateway enruta `accounts.lidini.com` y `/api/oauth/*` hacia `identity-idp-service`.
  - `registerStore` (onboarding): cuando `identity` registra un usuario y crea una tienda, llama síncronamente a `saas-billing-admin` (`POST /internal/v1/stores/provision`) en vez de ejecutar la RPC monolítica `public.register_store`.

---

### Fase 4: Extracción de `saas-billing-admin-service` (`plans_billing` + `admin_saas` + `domains` + `store_settings`)
**Por qué cuarto:** Controla el plano de administración, facturación B2B, dominios Cloudflare y auditoría; su tráfico es bajo comparado con storefronts y puede operar con su propio schema `saas_db` una vez roto el `admin_delete_store` monolítico en Fase 0.
- **Archivos que se mueven:**
  - `server/modules/plans_billing/*`, `server/modules/admin_saas/*`, `server/modules/domains/*` (excepto `hostResolution.ts` que alimenta al Gateway), `server/modules/store_settings/*`.
- **Archivos que se dividen:**
  - `server/modules/domains/domainsService.ts`: el monitor `startCustomDomainVerificationMonitor()` corre como worker/cron dentro de `saas-billing-admin-service` y publica `store.domain_verified` hacia Redis para el Gateway.
  - `server/modules/admin_saas/storesRoutes.ts`: el borrado de tienda inicia la Saga `store.offboarding_requested` en vez de llamar a `public.admin_delete_store`.
- **Archivos que se reescriben:**
  - `server/core/hotPublicFastify.ts`: deja de importar `adminSaasService`, `plansBillingService` y `storeSettings`; lee `/api/plans`, `/api/saas/config`, `/api/news`, `/api/rubros` y `/api/store/:slug` desde proyecciones en Redis actualizadas por eventos de `saas-billing-admin` y `catalog`.

---

### Fase 5: Extracción de `crm-analytics-service` (`crm` + `reports`) y Cierre de `chatbot-api-service`
**Por qué quinto:** Una vez que `orders`, `chatbot` y `identity` ya emiten eventos estándar y no dependen de triggers SQL en `store_customers`, mover CRM y analítica (`StoreVisit`) es limpio y desahoga escrituras de telemetría en la BD transaccional.
- **Archivos que se mueven:**
  - `server/modules/crm/*`, `server/modules/reports/*`.
  - Resto de `server/modules/chatbot/*` (inbox, canales, agentConfig, flujos) + `server/agent/*` hacia `chatbot-api-service` (con su `chatbot_db` propio).
- **Archivos que se dividen:**
  - `server/chatbot/chatbotRealtime.ts`: el broker de conexiones SSE hacia navegadores puede quedarse en `chatbot-api-service` o en un *SSE Edge Gateway* conectado a Redis PubSub (`lidini:sse:*`).
- **Archivos que se reescriben:**
  - `server/agent/confirmationStore.ts`: ejecuta acciones confirmadas del Copiloto Maya llamando a las APIs internas de `catalog-promotions`, `orders-payments` y `saas-billing-admin` con token de servicio y confirmación firmada.

---

### Fase 6: Separación Final del Núcleo Comercial (`catalog-promotions-service` vs. `orders-payments-service`) y Consolidación de `api-gateway-bff`
**Por qué al final:** Son los dos módulos más acoplados en tiempo real (precios, stock, promos, checkout, Mercado Pago y el hot-path público de vitrina). Separarlos al final garantiza que ya existan observabilidad, Outbox, JWKS y Redis estables.
- **Archivos que se mueven a `catalog-promotions-service`:**
  - `server/modules/catalog/*`, `server/modules/promotions/*`, `server/modules/mi_web/*` (persistencia y mutaciones).
- **Archivos que se mueven a `orders-payments-service`:**
  - `server/modules/orders/*`, `server/modules/caja/*`, `server/modules/shipping_payments/*`, rutas `/orders` y `/my-orders` de `storefront_api` y `public_storefront`.
- **Consolidación de `api-gateway-bff`:**
  - `server.ts` queda reducido a `apps/api-gateway-bff` (Fastify + `hostRouter.ts` + `public_storefront` read-models en Redis + proxy `mcp`).
  - `startMercadoPagoTokenRefreshMonitor()` corre como tarea interna de `orders-payments-service`.

---

### 3.1 Riesgos Principales y Mitigaciones

| Riesgo | Impacto en Lidini | Mitigación Concreta |
|---|---|---|
| **Triggers SQL ocultos y RLS** (`public.*` en Supabase) | Romperían silenciosamente stock, métricas CRM o actualización de saldo si se separan schemas sin eliminarlos primero. | Fase 0 obligatoria: auditar cada uno de los 28 triggers y 46 RPCs de `docs/db/objetos-sql.md`, portarlos a código/eventos y verificar con `prisma/tests/`. |
| **Latencia agregada en Storefront Público** | Llamadas encadenadas BFF → Catalog → Saas → Promotions degradan la conversión móvil. | Mantener proyección materializada en Redis (`hotPublicFastify` read-model) actualizada por eventos `catalog.*` y `store.*` para servir vitrinas en `< 15ms`. |
| **Inconsistencia de Stock bajo concurrencia** | Dos compradores (Web + Bot WhatsApp) comprando la última unidad simultáneamente. | La reserva de stock sigue siendo una operación **síncrona e idempotente** con bloqueo atómico en `catalog_db` dentro de la Saga de checkout. |
| **Webhooks duplicados (Evolution Go y Mercado Pago)** | Mensajes dobles de IA o doble acreditación de pago. | Clave de idempotencia única por `externalMessageId` / `mpPaymentId` en Redis + tabla `processed_events` en BD. |
| **Complejidad operativa (8 servicios vs. 1)** | Sobrecarga de despliegue, logs dispersos y debugging lento en equipo pequeño. | Empezar usando **schemas separados dentro del mismo cluster PostgreSQL** (`identity`, `saas`, `catalog`, `orders`, `crm`, `chatbot`) antes de pagar instancias RDS/Supabase separadas; desplegar con Docker + OpenTelemetry desde Fase 0. |

---

### 3.2 Qué NO Conviene Separar Todavía (Antipatrones a Evitar)
1. **NO separar `orders`, `caja` y `shipping_payments` en 3 microservicios distintos:** En esta arquitectura comparten el mismo ciclo transaccional de checkout, validación de pagos manuales/MP, cálculo de tarifas y flujo POS. Separarlos ahora añadiría Sagas innecesarias y riesgo de inconsistencia en cobros.
2. **NO separar `promotions` de `catalog`:** El precio final de un producto y los combos/descuentos en vitrina y carrito se calculan en conjunto. Mantenerlos en el mismo servicio garantiza lecturas O(1) sin llamadas en cascada.
3. **NO separar `storefront_api` y `public_storefront` como servicios de datos independientes:** Son fachadas/adaptadores de acceso (BFF). Deben vivir en `api-gateway-bff` consumiendo proyecciones en Redis y delegando escrituras (`POST /orders`, auth) a `orders-payments` e `identity-idp`.
4. **NO separar `chatbot-api` de `server/agent` (Maya Copilot) hasta superar escala alta:** Ambos comparten configuración del agente (`ChatbotAgentConfig`), proveedor LLM (`aiProvider.ts`) y acceso al contexto de tienda.
5. **NO provisionar 7 clusters PostgreSQL físicos distintos el día 1:** Conviene aislar **lógicamente por schema + usuario PostgreSQL distinto por servicio** (prohibiendo joins entre schemas) dentro del cluster Supabase/Postgres existente, y extraer físicamente a otro servidor solo el schema que lo necesite por IOPS o cumplimiento (ej. `chatbot_db` o `orders_db`).
