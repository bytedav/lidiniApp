# Historial de Avance y Hoja de Ruta de Arquitectura

Este documento registra **lo que ya está implementado y verificado** en el repositorio y **lo que falta por ejecutar** en cada fase del plan maestro (Fases 0 a 8), citando exclusivamente archivos reales verificados en disco.

---

## 1. Resumen Ejecutivo por Fases

| Fase | Nombre | Estado | Entregable / Evidencia principal |
|---|---|---|---|
| **Fase 0** | Mapeo de plataforma (solo lectura) | **Completada y aprobada** | `docs/PLATAFORMA_MAPA.md` |
| **Fase 1** | Auditoría de base de datos | **Completada y aprobada** | `docs/AUDITORIA_DB.md` |
| **Fase 2** | Núcleo modular (`server/core/`) + EventBus + Feature Flags + validación Zod en runtime | **Completada y aprobada** | `server/core/types.ts`, `registry.ts`, `eventBus.ts`, `featureFlags.ts`, `docs/ARQUITECTURA_MODULOS.md` |
| **Fase 3** | Refactor modular en 5 capas + extracción de `server.ts` y división de `chatbotRouter.ts` | **Completada y verificada** | Los 15 módulos en `server/modules/` completos (`auth` y `chatbot` incluidos); `server.ts` reducido a 554 líneas y `chatbotRouter.ts` a 55 líneas; `inputSchema` Zod en el 100% de herramientas; suscriptores `domainEventBus` conectados; 6/6 suites de regresión en verde |
| **Fase 4** | Normalización de BD y migraciones SQL reversibles + historial + RLS tests | **Completada y verificada** | `prisma/schema.prisma` (1,617 líneas), `prisma/migrations/20261211000000_fase4_normalization_rls_and_audit_tables/` (`migration.sql` + `rollback.sql`), `chatbot_agent_configs` con RLS, fix `admin_delete_store`, `product_price_history`, `stock_movements`, `chatbot_agent_config_versions`, `ai_action_logs`, `memorySummary`/`memoryUpdatedAt` en `StoreCustomer` |
| **Fase 5** | Agente IA Administrativo y de Ventas con Gemini Function Calling (`@google/genai`), preview + confirmación + rollback | **Completada y verificada** | `server/agent/` (`agentService.ts`, `agentRouter.ts`, `toolBridge.ts`, `confirmationStore.ts`, `promptGuard.ts`, `platformHelp.ts`, `types.ts`, `index.ts`) montado en `/api/agent` (`server.ts`, 564 líneas) |
| **Fase 6** | Contexto enriquecido del negocio (`storeContext.ts`) + invalidación por eventos + herramienta de ayuda interna | **Completada y verificada** | `server/chatbot/storeContext.ts` (872 líneas: moneda dinámica, `promotions[]` unificado, `buildCompactStoreSummaryForPrompt`, caché por `storeId` invalidada por `domainEventBus`) + `platform_help_search` desde `docs/PLATAFORMA_MAPA.md` |
| **Fase 7** | Flujos deterministas + LLM, memoria CRM en conversaciones y resiliencia en `aiProvider.ts` | **Completada y verificada** | `server/chatbot/aiProvider.ts` (485 líneas: `Retry-After`, backoff con jitter, `AI_MAX_RETRIES`, cadena `AI_FALLBACK_PROVIDER`), `aiEngine.ts` (3,820 líneas) con resumen compacto + memoria CRM y persistencia `upsertCustomerMemorySummaryInRepo` en `chatbotRepo.ts` |
| **Fase 8** | Generador automático de `docs/PLATAFORMA_MAPA.md`, suite `npm run eval:agent`, tests de contrato y CI | **Completada y verificada** | `scripts/generate_platform_map.ts` (99 líneas), `scripts/test_module_contracts.ts` (227 líneas — 15 módulos / 39 tools), `scripts/eval_agent.ts` (326 líneas — 7/7 evals) y scripts en `package.json` (`docs:map`, `test:contracts`, `eval:agent`) |

---

## 2. Estado Detallado de Fase 3 — Módulos en `server/modules/`

El estándar de arquitectura para cada módulo en `server/modules/<modulo>/` contempla **5 capas**:
1. `*Schemas.ts`: schemas Zod para requests HTTP y `inputSchema` de cada `ModuleTool`.
2. `*Repo.ts`: acceso exclusivo a Prisma/SQL (cero `prisma.*` en routers ni lógica de negocio).
3. `*Service.ts`: lógica de dominio pura, reglas de negocio y emisión de `domainEventBus`.
4. `*Router.ts` (y sub-routers por responsabilidad cuando aplica): endpoints Express finos con auth/validación.
5. `index.ts`: contrato `PlatformModule` registrado en `server/modules/index.ts`.

### 2.1 Módulos COMPLETADOS (5 capas + Zod + Repo separado)

| Módulo | Archivos y líneas reales | Notas clave implementadas |
|---|---|---|
| **`promotions`** | `index.ts` (253), `promotionsRouter.ts` (227), `promotionsService.ts` (460), `promotionsRepo.ts` (417), `promotionsSchemas.ts` (79) | Hook unificado `evaluatePromotionForOrder()` conectado con `ordersService`; emisión de eventos; `inputSchema` Zod en tools. |
| **`catalog`** | `index.ts` (201), `catalogRouter.ts` (368), `catalogService.ts` (864), `catalogRepo.ts` (829), `catalogSchemas.ts` (66) | Sin `prisma.*` en router ni service; `inputSchema` Zod en sus 3 tools; eventos de precio/stock. |
| **`orders`** | `index.ts` (259), `ordersRouter.ts` (411), `ordersService.ts` (1,731), `ordersRepo.ts` (460), `ordersSchemas.ts` (81) | Evaluación de promociones vía `promotionsService`; borrado transaccional SQL CTE y tracking público movidos a servicio/repo; `inputSchema` Zod en sus 3 tools. |
| **`crm`** | `index.ts` (201), `crmRouter.ts` (86), `contactsRoutes.ts` (225), `customFieldsRoutes.ts` (70), `segmentsRoutes.ts` (51), `crmService.ts` (1,224), `crmRepo.ts` (580), `crmSchemas.ts` (93) | Router dividido en 3 sub-routers por responsabilidad; eliminado shim legado `/server/crmRouter.ts`; `inputSchema` Zod en sus 3 tools. |
| **`campaigns`** | `index.ts` (230), `campaignsRouter.ts` (187), `teamModulesRoutes.ts` (76), `templatesRoutes.ts` (120), `columnsRoutes.ts` (49), `campaignsService.ts` (1,117), `campaignsRepo.ts` (539), `campaignsSchemas.ts` (124) | Router dividido en 3 sub-routers + orquestador; evaluación real de `segmentId` (grupos/condiciones personalizadas) y todos los segmentos built-in en `sendCampaignNow()`; eliminado shim `/server/campaignsRouter.ts`; `inputSchema` Zod en sus 3 tools. |
| **`shipping_payments`** | `index.ts` (219), `shippingPaymentsRouter.ts` (73), `shippingPaymentsService.ts` (524), `shippingPaymentsRepo.ts` (471), `shippingPaymentsSchemas.ts` (31) | Transacciones de horarios (`day_schedules`), zonas de envío, métodos de pago manuales/QR e integración Shalom Pro extraídas a repo; `inputSchema` Zod en sus 4 tools. |
| **`reports`** | `index.ts` (128), `reportsRouter.ts` (185), `reportsService.ts` (234), `reportsRepo.ts` (131), `reportsSchemas.ts` (23) | Eliminadas consultas `prisma.store.*` directas de `reportsRouter.ts`; validación Zod en `POST /api/visits`; `inputSchema` Zod en sus 2 tools. |
| **`plans_billing`** | `index.ts` (118), `plansBillingRouter.ts` (267), `plansBillingService.ts` (302), `plansBillingRepo.ts` (171), `plansBillingSchemas.ts` (30) | Extraídas consultas Prisma y llamadas RPC (`pay_plan_with_balance`, `cancel_and_downgrade_to_free_plan`, `sync_store_product_limits`) a `plansBillingRepo.ts`; validación Zod HTTP e `inputSchema` Zod en sus 2 tools. |
| **`mi_web`** | `index.ts` (185), `miWebRouter.ts` (222), `miWebService.ts` (569), `miWebRepo.ts` (194), `miWebSchemas.ts` (40) | Extraídas consultas Prisma de publicación, categorías, live-context, apariencia y AI fill a `miWebRepo.ts`; validación Zod HTTP e `inputSchema` Zod en sus 3 tools. |
| **`caja`** | `index.ts` (130), `cajaRouter.ts` (180), `cajaService.ts` (199), `cajaRepo.ts` (104), `cajaSchemas.ts` (40) | Creados `cajaSchemas.ts` y `cajaRepo.ts`; eliminadas consultas `prisma.*` en servicio/router; validación Zod HTTP e `inputSchema` Zod en sus 3 tools (`caja_get_settings`, `caja_update_settings`, `caja_sales_summary`). |
| **`admin_saas`** | `index.ts` (205), `adminSaasRouter.ts` (54), `storesRoutes.ts` (283), `plansBillingRoutes.ts` (157), `contentRoutes.ts` (259), `securityMaintenanceRoutes.ts` (234), `adminSaasService.ts` (1,357), `adminSaasRepo.ts` (836), `adminSaasSchemas.ts` (104) | Creados `adminSaasSchemas.ts` y `adminSaasRepo.ts`; eliminado acceso directo a `prisma.*` en servicio/routers; router de 813 líneas dividido en 4 sub-routers por subdominio + orquestador; `inputSchema` Zod conectado en `admin_saas_get_metrics` y `admin_saas_list_pending_recharges`. |
| **`media_r2`** | `index.ts` (110), `mediaR2Router.ts` (267), `mediaR2Service.ts` (919), `mediaR2Repo.ts` (247), `mediaR2Schemas.ts` (20) | Extraído de `server.ts` (reduciendo `server.ts` de 3,900 a 2,694 líneas); sirve `/uploads/*`, `/api/r2/*` y `/api/media/private` (AES-256-GCM + `Range` + rate limiters); registrado en `server/modules/index.ts`; `inputSchema` Zod en `media_r2_status`. |
| **`store_settings`** | `index.ts` (142), `storeSettingsRouter.ts` (111), `storeSettingsService.ts` (544), `storeSettingsRepo.ts` (562), `storeSettingsSchemas.ts` (24) | Extraído de `server.ts` (reduciendo `server.ts` de 2,694 a 1,829 líneas); incluye caché de resumen de tienda (`getCachedStoreSummary`) y rubros, consultas `fullStore` SQL/Prisma, `GET /api/rubros`, `GET /api/store/:slug` y `POST /api/store/settings`; registrado en `server/modules/index.ts`; `inputSchema` Zod en `store_settings_get_summary` y `store_settings_update_profile`. |
| **`auth`** | `index.ts` (117), `authRouter.ts` (150), `authService.ts` (1,041), `authRepo.ts` (533), `authSchemas.ts` (19) | Extraído de `server.ts` (reduciendo `server.ts` de 1,829 a 554 líneas); JWKS/Supabase Auth, sesión multi-tenant, caché de usuario, middlewares `requireAuth`/`requireStore`/`requireAdmin`; `inputSchema` Zod en tools de sesión. |
| **`chatbot`** | `index.ts` (245), `chatbotService.ts` (266), `chatbotRepo.ts` (417), `chatbotSchemas.ts` (67), `chatbotRuntime.ts` (896), `chatbotAiOrchestrator.ts` (1,025), `channelRoutes.ts` (605), `inboxRoutes.ts` (1,092), `agentConfigRoutes.ts` (284), `webhookHandler.ts` (1,221), `adminAndMonitorRoutes.ts` (332) | `server/chatbot/chatbotRouter.ts` reducido de 5,308 a 55 líneas delegando en sub-routers por responsabilidad; creación de pedidos del bot unificada vía `ordersService.createFullOrder`; 4 tools con `inputSchema` Zod; suscriptores `domainEventBus` conectados en `chatbot/index.ts` y `store_settings/index.ts`. |

### 2.2 Módulos PENDIENTES de completar sus 5 capas en Fase 3

*Ninguno.* Los 15 módulos de `server/modules/` (`promotions`, `catalog`, `orders`, `crm`, `campaigns`, `shipping_payments`, `reports`, `plans_billing`, `mi_web`, `caja`, `admin_saas`, `media_r2`, `store_settings`, `auth`, `chatbot`) cumplen el contrato `PlatformModule` con capas separadas, validación Zod en el 100% de sus herramientas y suscripciones de eventos conectadas.

---

## 3. Alcance Implementado y Verificado en Fases 4 a 8

### Fase 4 — Normalización de Base de Datos y Migraciones *(Completada y verificada)*
- `prisma/migrations/20261211000000_fase4_normalization_rls_and_audit_tables/migration.sql` y su script de reversión `rollback.sql`.
- Corrección SQL en `admin_delete_store` (`"pickupDayId"` en `shipping_pickup_time_slots`).
- Incorporación explícita de `chatbot_agent_configs` en `prisma/schema.prisma` con políticas RLS multi-tenant.
- Creación de tablas de trazabilidad/auditoría y memoria: `product_price_history`, `stock_movements`, `chatbot_agent_config_versions`, `ai_action_logs`, más `memorySummary` y `memoryUpdatedAt` en `StoreCustomer`.
- Scripts SQL de aislamiento multi-tenant (`prisma/tests/rls_security_test.sql` y `tenant_isolation_test.sql`) y validación `prisma validate` OK.

### Fase 5 — Agente IA Conectado a Toda la Plataforma (`server/agent/`) *(Completada y verificada)*
- Motor de **Gemini Function Calling** (`@google/genai`, `gemini-4-hydrogen`) en `server/agent/agentService.ts` (457 líneas) alimentado dinámicamente por `moduleRegistry.getAgentCatalogForStore` vía `server/agent/toolBridge.ts` (277 líneas), más fallback determinístico cuando no hay API key configurada.
- Separación estricta en `server/agent/promptGuard.ts` (106 líneas):
  - **Modo `ventas`**: limitado a herramientas read-only (`SALES_MODE_ALLOWED_TOOLS` y `SALES_MODE_READONLY_PERMISSIONS`), detección de *prompt injection* (`detectPromptInjectionSignals`) y sanitización de entradas de clientes.
  - **Modo `administracion`**: exige actor dueño/admin verificado, rechaza con `UNAUTHORIZED_ADMIN_AGENT_MODE` a clientes finales e incluye `platform_help_search`.
- Flujo de 2 pasos en `server/agent/confirmationStore.ts` (965 líneas): vista previa del impacto (`pendingConfirmation`) → confirmación explícita (`POST /api/agent/confirm`) → registro en `ai_action_logs` → reversión completa (`POST /api/agent/rollback/:logId`), montado en `/api/agent` desde `server.ts`.

### Fase 6 — Conocimiento Profundo del Negocio y la Plataforma *(Completada y verificada)*
- `server/chatbot/storeContext.ts` (872 líneas): resolución dinámica de moneda (`PEN`, `USD`, `MXN`, `COP`, `CLP`, `ARS`, `UYU`, `BOB`, `PYG`, `BRL`, `EUR`, etc.), catálogo unificado `promotions[]` (`ChatbotUnifiedPromotion`), `buildCompactStoreSummaryForPrompt()` y campos CRM `memorySummary`/`memoryUpdatedAt`.
- Caché por `storeId` invalidada automáticamente mediante suscriptores de `domainEventBus` en `server/modules/chatbot/index.ts` y `server/modules/store_settings/index.ts` ante `product.price_changed`, `product.stock_changed`, `promotion.activated`, `agent.config_changed`, `order.status_changed` y `contact.updated`.
- Herramienta interna `platform_help_search` en `server/agent/platformHelp.ts` (177 líneas) respaldada por `docs/PLATAFORMA_MAPA.md` y el estado activo de módulos por tienda en `moduleRegistry`.

### Fase 7 — Inteligencia Conversacional, Memoria y Resiliencia *(Completada y verificada)*
- `server/chatbot/aiProvider.ts` (485 líneas): reintentos configurables (`AI_MAX_RETRIES`, default `1` = 2 intentos), *exponential backoff* con jitter, soporte del header `Retry-After` y cadena de proveedor fallback opcional (`AI_FALLBACK_PROVIDER` / `AI_FALLBACK_API_KEY` / `AI_FALLBACK_MODEL` / `AI_FALLBACK_BASE_URL`).
- `server/chatbot/aiEngine.ts` (3,820 líneas) y `server/modules/chatbot/chatbotRepo.ts` + `chatbotAiOrchestrator.ts`: flujos deterministas de checkout intactos enriquecidos con resumen compacto del negocio, promociones unificadas y persistencia de resumen conversacional en `StoreCustomer.memorySummary` (`upsertCustomerMemorySummaryInRepo`).

### Fase 8 — Observabilidad, Evals y Pruebas de Contrato *(Completada y verificada)*
- `scripts/generate_platform_map.ts` (99 líneas, `npm run docs:map` y `--check`): mantiene sincronizada la sección viva de `docs/PLATAFORMA_MAPA.md` con `moduleRegistry` (15 módulos, 39 tools, 39/39 esquemas Zod).
- `scripts/test_module_contracts.ts` (227 líneas, `npm run test:contracts`): valida registro único de los 15 módulos, contratos Zod del 100% de herramientas, gating por toggles/overrides/`requiresPlan`, permisos multi-tenant y aislamiento de errores en `domainEventBus`.
- `scripts/eval_agent.ts` (326 líneas, `npm run eval:agent`): valida las 7 evaluaciones de seguridad, prompt injection, separación ventas/administración, preview → confirmación → `AiActionLog` → rollback, ayuda interna e invalidación de caché por eventos.

---

## 4. Registro Cronológico de Hitos Ejecutados

1. **Migración inicial del repositorio**: limpieza de lockfiles conflictivos, configuración de `.env.example` y verificación del servidor en puerto `3000`.
2. **Fase 0 y Fase 1**: generación de `docs/PLATAFORMA_MAPA.md` y `docs/AUDITORIA_DB.md` con citas reales `archivo:línea`.
3. **Fase 2**: implementación de `server/core/` (`PlatformModule`, `moduleRegistry`, `domainEventBus`, `featureFlags`, validación runtime `.safeParse()` con `inputSchema` Zod en herramientas).
4. **Fase 3 — `promotions` + hook en `orders`**: separación de `promotionsRepo.ts` y `promotionsSchemas.ts`, unificación de cálculo promocional vía `evaluatePromotionForOrder()`. *(Verificado: build, lint, prisma validate OK).*
5. **Fase 3 — `catalog`**: creación de `catalogSchemas.ts` y `catalogRepo.ts`, refactor de `catalogService.ts` y `catalogRouter.ts`, `inputSchema` Zod en tools. *(Verificado: build, lint, prisma validate OK).*
6. **Fase 3 — `orders`**: creación de `ordersSchemas.ts` y `ordersRepo.ts`, extracción de borrado CTE y tracking público a `ordersService.ts`, `inputSchema` Zod en tools. *(Verificado: build, lint, prisma validate OK).*
7. **Fase 3 — `crm`**: creación de `crmSchemas.ts` y `crmRepo.ts`, división de router en `contactsRoutes.ts`, `customFieldsRoutes.ts`, `segmentsRoutes.ts` + orquestador `crmRouter.ts`, eliminación de shim `/server/crmRouter.ts`, `inputSchema` Zod en tools. *(Verificado: build, lint, prisma validate OK).*
8. **Fase 3 — `campaigns`**: creación de `campaignsSchemas.ts` y `campaignsRepo.ts`, división en `teamModulesRoutes.ts`, `templatesRoutes.ts`, `columnsRoutes.ts` + `campaignsRouter.ts`, soporte completo de evaluación de segmentos personalizados (`segmentId`) y built-in en `sendCampaignNow()`, eliminación de shim `/server/campaignsRouter.ts`, `inputSchema` Zod en tools. *(Verificado: build, lint, prisma validate OK).*
9. **Fase 3 — `shipping_payments`**: creación de `shippingPaymentsSchemas.ts` y `shippingPaymentsRepo.ts`, refactor de `shippingPaymentsService.ts` y `shippingPaymentsRouter.ts`, `inputSchema` Zod en tools. *(Verificado: build, lint, prisma validate OK).*
10. **Fase 3 — `reports` + historial**: creación de `reportsSchemas.ts` y `reportsRepo.ts`, eliminación de `prisma.*` directo en `reportsRouter.ts`, `inputSchema` Zod en tools y creación de `docs/HISTORIAL_Y_HOJA_DE_RUTA.md`. *(Verificado: build, lint, prisma validate OK).*
11. **Fase 3 — `plans_billing`**: creación de `plansBillingSchemas.ts` y `plansBillingRepo.ts`, separación de RPCs SQL y consultas Prisma de `plansBillingService.ts`, validación Zod en router e `inputSchema` Zod en tools. *(Verificado: build, lint, prisma validate OK).*
12. **Fase 3 — `mi_web`**: creación de `miWebSchemas.ts` y `miWebRepo.ts`, extracción de Prisma de `miWebService.ts`, validación Zod en router e `inputSchema` Zod en tools. *(Verificado: build, lint, prisma validate OK).*
13. **Fase 3 — `caja`**: creación de `cajaSchemas.ts` y `cajaRepo.ts`, eliminación de `prisma.*` en `cajaService.ts` y `cajaRouter.ts`, validación Zod HTTP e `inputSchema` Zod en tools (`caja_get_settings`, `caja_update_settings`, `caja_sales_summary`). *(Verificado: build, lint, prisma validate OK).*
14. **Fase 3 — `admin_saas`**: creación de `adminSaasSchemas.ts` y `adminSaasRepo.ts`, división de `adminSaasRouter.ts` en `storesRoutes.ts`, `plansBillingRoutes.ts`, `contentRoutes.ts` y `securityMaintenanceRoutes.ts`, validación Zod HTTP e `inputSchema` Zod en tools (`admin_saas_get_metrics`, `admin_saas_list_pending_recharges`). *(Verificado: build, lint, prisma validate OK).*
15. **Fase 3 — `media_r2` (extracción desde `server.ts`)**: creación de `server/modules/media_r2/` en 5 capas (`mediaR2Schemas.ts`, `mediaR2Repo.ts`, `mediaR2Service.ts`, `mediaR2Router.ts`, `index.ts`), registro en `server/modules/index.ts` y reducción de `server.ts` de 3,900 a 2,694 líneas. *(Verificado: build, lint, prisma validate OK).*
16. **Fase 3 — `store_settings` (extracción desde `server.ts`)**: creación de `server/modules/store_settings/` en 5 capas (`storeSettingsSchemas.ts`, `storeSettingsRepo.ts`, `storeSettingsService.ts`, `storeSettingsRouter.ts`, `index.ts`), registro en `server/modules/index.ts`, reducción de `server.ts` de 2,694 a 1,829 líneas e `inputSchema` Zod en `store_settings_get_summary` y `store_settings_update_profile`. *(Verificado: build, lint, prisma validate OK).*
17. **Fase 3 — `auth` (extracción desde `server.ts`)**: creación de `server/modules/auth/` en 5 capas (`authSchemas.ts`, `authRepo.ts`, `authService.ts`, `authRouter.ts`, `index.ts`), dejando `server.ts` en 554 líneas enfocadas en bootstrap, middlewares globales y montaje modular.
18. **Fase 3 — `chatbot` + unificación de pedidos + suscriptores `domainEventBus` + cierre de Fase 3**: división de `chatbotRouter.ts` (5,308 → 55 líneas) hacia `server/modules/chatbot/` (`channelRoutes`, `inboxRoutes`, `agentConfigRoutes`, `webhookHandler`, `adminAndMonitorRoutes`, `chatbotRuntime`, `chatbotAiOrchestrator`, `chatbotRepo`, `chatbotSchemas`); creación de pedidos del chatbot unificada vía `ordersService.createFullOrder`; `inputSchema` Zod en el 100% de las tools; suscriptores de invalidación de caché conectados en `chatbot` y `store_settings`; corrección en `resolveStoreDebounceMs`, `aiEngine.ts` (escalado silencioso a `PERSONAL`) y guardas de mock en `ordersRepo.ts`. *(Verificado: `test_private_media_security.ts`, `test_chatbot_lid_webhook.ts`, `test_chatbot_retention.ts`, `test_chatbot_fixes.ts`, `test_chatbot_order_flow.ts`, `test_ai_provider.ts` — 6/6 en verde).*
19. **Fase 4 — Normalización SQL reversible, auditoría y memoria CRM**: migración `prisma/migrations/20261211000000_fase4_normalization_rls_and_audit_tables/migration.sql` (+ `rollback.sql`), incorporación de `chatbot_agent_configs` con RLS en `prisma/schema.prisma`, corrección de `admin_delete_store`, creación de `product_price_history`, `stock_movements`, `chatbot_agent_config_versions` y `ai_action_logs`, campos `memorySummary`/`memoryUpdatedAt` en `StoreCustomer` y pruebas RLS en `prisma/tests/`. *(Verificado: `prisma validate` + `tsc --noEmit` en verde).*
20. **Fases 5, 6 y 7 — Agente IA conectado a `moduleRegistry`, `storeContext` con caché e invalidación por eventos y resiliencia de proveedor**: creación de `server/agent/` (`types.ts`, `promptGuard.ts`, `platformHelp.ts`, `confirmationStore.ts`, `toolBridge.ts`, `agentService.ts`, `agentRouter.ts`, `index.ts`) conectado a `/api/agent` en `server.ts`; separación `ventas`/`administracion`, preview → confirmación → `AiActionLog` → rollback y herramienta `platform_help_search`; actualización de `server/chatbot/storeContext.ts` (872 líneas), `aiProvider.ts` (485 líneas) y `aiEngine.ts` (3,820 líneas) con moneda dinámica, `promotions[]` unificado, caché invalidada por `domainEventBus`, backoff/fallback y memoria CRM persistente (`upsertCustomerMemorySummaryInRepo`).
21. **Fase 8 — Generador de mapa vivo, pruebas de contrato y suite `eval:agent`**: creación de `scripts/generate_platform_map.ts` (99 líneas), `scripts/test_module_contracts.ts` (227 líneas) y `scripts/eval_agent.ts` (326 líneas) con scripts `docs:map`, `test:contracts` y `eval:agent` en `package.json`. *(Verificado: `generate_platform_map.ts --check`, `npm run test:contracts` [15 módulos / 39 tools], `npm run eval:agent` [7/7 evals], 6/6 scripts de regresión, `prisma validate`, `compile_applet`, `lint_applet` y servidor vivo en puerto `3000` en verde).*



