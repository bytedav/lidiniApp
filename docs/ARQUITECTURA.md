# Arquitectura de la Plataforma LIDINI

Este documento describe la arquitectura actual verificada sobre `server.ts`, `server/**`, `src/**` y `prisma/schema.prisma`.

---

## 1. Visión General

Lidini funciona como un **monolito modular unificado** en Node.js/TypeScript:

- **Puerto único (`3000`, `0.0.0.0`)**: En desarrollo (`npm run dev`), `server.ts` monta los routers API y `vite.middlewares`; en producción (`npm start`), sirve los assets compilados desde `dist/`.
- **Doble plano HTTP en `server.ts`**:
  - **`createHotPublicFastifyRouter`** (`server/core/hotPublicFastify.ts`): Fastify 5 atiende rutas `GET` públicas de alto tráfico (`/api/app-version`, `/api/rubros`, `/api/plans`, `/api/saas/config`, `/api/news`, `/api/orders/track/:orderId` y `/api/store/:slug` sin sesión) con compresión Brotli/Gzip y `ETag`/`304`.
  - **Express 5**: atiende el resto de rutas `/api/*`, webhooks, SSE, OAuth, MCP y el fallback SPA.
- **Resiliencia en desarrollo**: Si no hay `DATABASE_URL`, `server.ts` crea un cliente Prisma mock para permitir el arranque del servidor; si no hay `REDIS_URL`, `server/core/distributedStore.ts` degrada automáticamente a caché `LRUCache` y pub/sub local en memoria.

---

## 2. Núcleo Modular (`server/core/` y `server/modules/`)

El backend está organizado por dominios en `server/modules/<modulo>/` siguiendo el patrón `index.ts` (contrato `PlatformModule` + tools Zod), `*Router.ts`, `*Service.ts`, `*Repo.ts` y `*Schemas.ts`.

| Capa / Archivo | Responsabilidad |
| --- | --- |
| `server/core/registry.ts` | Registro central (`moduleRegistry`) de los **16 módulos** y **41 tools** con validación Zod y verificación de permisos/planes por tienda |
| `server/core/eventBus.ts` | Bus tipado de eventos de dominio (`domainEventBus`) con aislamiento de errores por suscriptor y puente a SSE (`publishStoreInvalidate`) |
| `server/core/featureFlags.ts` | Resolución de módulos activos según `PlanConfig`, `Subscription`, `SaasSetting` y toggles de equipo (`sellerActive`, `showMiWebModule`) |
| `server/core/distributedStore.ts` | Caché distribuida (`LRUCache` + Redis), pub/sub multi-instancia y rate limiting |
| `server/core/httpCache.ts` & `timing.ts` | ETags débiles, headers `Cache-Control` y `Server-Timing` |
| `server/modules/index.ts` | `registerAllPlatformModules()` y suscripciones de eventos hacia SSE |

### Módulos fuera del registro de herramientas del agente
- `server/modules/domains/`: gestión de subdominios y dominios propios vía Cloudflare for SaaS, resolución de host (`createHostResolutionMiddleware`) y monitor de verificación SSL/DNS.
- `server/push/`: gestión de claves VAPID y envío de notificaciones Web Push ante nuevos pedidos.

---

## 3. Subsistemas Especializados

### 3.1 Agente Copiloto Administrativo (`server/agent/`)
- Expuesto en `/api/agent/*` (`agentRouter.ts`, `agentService.ts`, `toolBridge.ts`).
- Ejecuta las herramientas registradas en `moduleRegistry` bajo permisos del usuario autenticado (`isStoreOwnerOrAdmin` / `isStoreManagerOrAdmin`).
- `confirmationStore.ts` registra auditoría (`AiActionLog`) y exige confirmación explícita para acciones mutantes críticas, soportando reversión (*rollback*).
- `promptGuard.ts` protege contra inyección de prompts y `platformHelp.ts` consulta `docs/PLATAFORMA_MAPA.md` en tiempo de ejecución.

### 3.2 Chatbot WhatsApp e Inbox (`server/chatbot/` y `server/modules/chatbot/`)
- Integración con **Evolution Go** (`evolutionClient.ts`) mediante webhooks (`/api/chatbot/webhook` y `/api/chatbot/webhook/:storeId`) y monitor de salud de instancias.
- Motor conversacional híbrido (`aiEngine.ts` + `aiProvider.ts`) con soporte para `gemini`, `openai`, `openai-compatible` y `anthropic`, más fallback automático y modo determinístico sin API key.
- Contexto de tienda en vivo (`storeContext.ts`) con caché por `storeId` invalidada por eventos de catálogo, promociones y configuración.
- Tiempo real (`chatbotRealtime.ts`) sobre SSE (`/api/chatbot/events`) para actualizar inbox, pedidos, contactos y catálogo sin recargar.

### 3.3 Pagos y Mercado Pago (`server/modules/shipping_payments/`)
- OAuth por tienda (`mercadoPagoService.ts`) con credenciales cifradas en AES-256-GCM (`mercadoPagoCrypto.ts`) y monitor automático de renovación de tokens.
- Creación de cobros/links (`mercadoPagoOrdersService.ts`), conciliación por webhook (`/api/webhooks/mercadopago` en `mercadoPagoWebhookService.ts`) y herramienta para el vendedor IA (`mercadoPagoAgentToolService.ts`).

### 3.4 Storefront Headless y MCP (`server/modules/storefront_api/` y `server/modules/mcp/`)
- **Storefront API v1** (`/api/storefront/v1/*`): endpoints públicos y autenticados con llaves `pk_live_*`, CORS dinámico por tienda, carrito/checkout validado en servidor y autenticación aislada de compradores (`CustomerAccount`, OTP, Google Sign-In y OAuth 2.0 + PKCE).
- **Servidor MCP** (`/api/mcp`): interfaz JSON-RPC 2.0 autenticada mediante OAuth 2.1 (PKCE + DCR) o llaves secretas `sk_live_*` para asistentes de desarrollo (Claude, Cursor, etc.).

### 3.5 Almacenamiento R2 y Medios Privados (`server/modules/media_r2/` y `server/privateMediaCrypto.ts`)
- Sube imágenes públicas al bucket R2 (o `/uploads/` local en desarrollo) y cifra comprobantes/archivos privados en `R2_PRIVATE_BUCKET_NAME` (o `private_uploads/`) con rotación de claves (`PRIVATE_MEDIA_KEY_VERSION`).

---

## 4. Frontend SPA (`src/`)

- **Entrada y estado global**: `src/main.tsx` inicializa React Query (`src/lib/queryClient.ts`), detección de teclado móvil y registro de Service Worker PWA; `src/App.tsx` coordina sesión, snapshot de arranque (`bootSnapshot.ts`), rutas (`src/routing/dashboardRoutes.ts`) y sincronización SSE (`src/hooks/useLiveSync.ts`).
- **Vistas principales (`src/views/`)**:
  - Panel comercial: `HomeView`, `ProductsView` + `AddProductDrawer`, `PromotionsView`, `PedidosModule`, `CajaView`, `ContactsView`, `ChatbotView`, `MiWebView`, `ReportsView`, `PlansView`, `IntegrationsView`, `PromoteView`, `SettingsView`.
  - Flujos de cuenta/onboarding: `LoginView`, `SignupView`, `BusinessesView`, `CreateStoreView`, `InviteView`, `CapturePhoneView`, `WelcomeSurveyView`, `CreateOrganizationView`, `AuthResultView`.
  - SuperAdmin SaaS (`src/views/admin/`): `AdminPortalView` y sus pestañas (`AdminResumen`, `AdminTiendas`, `AdminRecargas`, `AdminPlanes`, `AdminChatbot`, `AdminNovedades`, `AdminFeedbacks`, `AdminAuditoria`, `AdminConfiguracion`).
  - Públicos / OAuth: `OrderTrackingView`, `CustomerOAuthAuthorizeView`, `McpOAuthAuthorizeView`.
