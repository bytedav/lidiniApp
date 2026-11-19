# Historial de Avance y Hoja de Ruta de Arquitectura

Este documento registra **lo que ya está implementado y verificado** en el repositorio y **lo que falta por ejecutar** en cada fase del plan maestro (Fases 0 a 8), citando exclusivamente archivos reales verificados en disco.

---

## 1. Resumen Ejecutivo por Fases

| Fase | Nombre | Estado | Entregable / Evidencia principal |
|---|---|---|---|
| **Fase 0** | Mapeo de plataforma (solo lectura) | **Completada y aprobada** | `docs/PLATAFORMA_MAPA.md` |
| **Fase 1** | Auditoría de base de datos | **Completada y aprobada** | `docs/AUDITORIA_DB.md` |
| **Fase 2** | Núcleo modular (`server/core/`) + EventBus + Feature Flags + validación Zod en runtime | **Completada y aprobada** | `server/core/types.ts`, `registry.ts`, `eventBus.ts`, `featureFlags.ts`, `docs/ARQUITECTURA_MODULOS.md` |
| **Fase 3** | Refactor modular en 5 capas + extracción de `server.ts` y división de `chatbotRouter.ts` | **En progreso (~92%)** | 13 módulos en 5 capas completados (incluye `media_r2` y `store_settings` extraídos de `server.ts`); falta extraer `auth` de `server.ts`, refactorizar `chatbot` (`chatbotRouter.ts`) y conectar suscriptores de eventos |
| **Fase 4** | Normalización de BD y migraciones SQL reversibles + historial + RLS tests | **Pendiente** | Pendiente tras cerrar Fase 3 |
| **Fase 5** | Agente IA Administrativo y de Ventas con Gemini Function Calling (`@google/genai`), preview + confirmación + rollback | **Pendiente** | Carpeta `server/agent/` aún no creada |
| **Fase 6** | Contexto enriquecido del negocio (`storeContext.ts`) + invalidación por eventos + herramienta de ayuda interna | **Pendiente** | `server/chatbot/storeContext.ts` (719 líneas) aún sin caché invalidada por `domainEventBus` |
| **Fase 7** | Flujos deterministas + LLM, memoria CRM en conversaciones y resiliencia en `aiProvider.ts` | **Pendiente** | `server/chatbot/aiEngine.ts` (3,813 líneas) y `aiProvider.ts` (424 líneas) por endurecer |
| **Fase 8** | Generador automático de `docs/PLATAFORMA_MAPA.md`, suite `npm run eval:agent`, tests de contrato y CI | **Pendiente** | Scripts de evaluación y pruebas de contrato por crear |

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

### 2.2 Módulos PENDIENTES de completar sus 5 capas en Fase 3

| Orden sugerido | Módulo / Dominio | Estado actual verificado | Qué falta hacer |
|---|---|---|---|
| **1 (Siguiente)** | **Dominio `auth` inline en `server.ts`** (1,829 líneas) | Endpoints de autenticación aún montados en `server.ts`:<br>- `auth`: líneas `774`, `821`, `1387`, `1581`, `1664` (`/api/auth/*`) + helpers de sesión Supabase/JWKS/`userCache` | Extraer `auth` a `server/modules/auth/` en 5 capas y dejar `server.ts` únicamente con bootstrap, middlewares globales y montaje de routers. |
| **2** | **`chatbot` + `server/chatbot/`** | `server/modules/chatbot/` tiene `index.ts` (221) y `chatbotService.ts` (266), pero la lógica pesada sigue en `server/chatbot/chatbotRouter.ts` (**5,307 líneas**) y `chatbotStoreRepo.ts` (**2,700 líneas**). Además `chatbotRouter.ts:1988-2075` sigue creando pedidos con `prisma.order.create` directo. | Dividir `chatbotRouter.ts` en sub-routers por responsabilidad (webhooks, Evolution/QR WhatsApp, SSE realtime, inbox/mensajes, agent-config/simulación, Shalom/recordatorios, admin overview); mover creación de pedidos del chatbot hacia `ordersService.createFullOrder`; completar `chatbotSchemas.ts` e `inputSchema` en tools. |
| **3** | **Suscripciones de eventos entre módulos** | `domainEventBus` opera en `server/core/eventBus.ts`, falta conectar suscriptores de invalidación de caché y auditoría | Conectar suscriptores reales entre módulos (p. ej. invalidación de `storeContext` y cachés de tienda ante `product.*`, `promotion.activated`, `agent.config_changed`). |

---

## 3. Pendientes de Fases 4 a 8 (Hoja de Ruta Posterior a Fase 3)

### Fase 4 — Normalización de Base de Datos y Migraciones
- Diagrama Mermaid del esquema objetivo antes/después.
- Migraciones Prisma incrementales y reversibles (patrón expandir → backfill → verificar → contraer) para corregir hallazgos de `docs/AUDITORIA_DB.md`:
  - Corregir bug SQL en `admin_delete_store` (`"pickupDayId"` vs columna real en `shipping_pickup_time_slots`).
  - Incorporar `chatbot_agent_configs` explícitamente en `prisma/schema.prisma` + políticas RLS.
  - Consolidar `StoreCustomer` como única fuente de verdad de contacto, perfil/envíos/pagos y plantillas unificadas.
  - Crear tablas de trazabilidad/auditoría: `product_price_history`, `stock_movements`, `chatbot_agent_config_versions` y `ai_action_logs`.
  - Corregir y verificar scripts SQL de aislamiento multi-tenant (`prisma/tests/rls_security_test.sql` y `tenant_isolation_test.sql`).

### Fase 5 — Agente IA Conectado a Toda la Plataforma (`server/agent/`)
- Motor de **Gemini Function Calling** (`@google/genai`) alimentado dinámicamente por `moduleRegistry.getAgentCatalogForStore(prisma, storeId)` (todos los `inputSchema` Zod ya quedarán listos al cierre de Fase 3).
- Separación estricta de capacidades y permisos entre:
  - **Modo VENTAS** (cliente final en WhatsApp/Web): solo lectura catálogo/promociones/envíos + creación de pedido/consulta de estado.
  - **Modo ADMINISTRACIÓN** (dueño verificado): gestión masiva/unitaria de precios, stock, promociones, pedidos, campañas y reportes.
- Flujo obligatorio en herramientas mutantes (`requiresConfirmation: true`): **vista previa del impacto → confirmación explícita del dueño → ejecución → registro en `ai_action_logs` → soporte de rollback**.
- Guardas contra *prompt injection* en contexto de cliente final.

### Fase 6 — Conocimiento Profundo del Negocio y la Plataforma
- Enriquecer `server/chatbot/storeContext.ts` (horarios, métodos de pago, zonas/tarifas de envío, puntos de recojo, promociones vigentes, políticas, variaciones de precios).
- Caché por `storeId` invalidada automáticamente mediante `domainEventBus` (`product.*`, `promotion.activated`, `agent.config_changed`, etc.).
- Herramienta interna de ayuda de plataforma derivada de `docs/PLATAFORMA_MAPA.md` para responder dudas del dueño sobre cómo usar cada módulo.

### Fase 7 — Inteligencia Conversacional, Memoria y Resiliencia
- Mantener flujos deterministas de alta confiabilidad combinados con negociación/intenciones vía LLM.
- Memoria estructurada de conversación en CRM (`StoreCustomer` + resúmenes de conversación).
- Resiliencia en `server/chatbot/aiProvider.ts`: timeouts por llamada, reintentos con *backoff*, manejo de errores y degradación controlada cuando el proveedor falle.

### Fase 8 — Observabilidad, Evals y Pruebas de Contrato
- Script generador que mantenga sincronizado `docs/PLATAFORMA_MAPA.md` desde `moduleRegistry` (fuente única de verdad).
- Suite de evaluación automatizada del agente (`npm run eval:agent`) y pruebas de contrato para cada `PlatformModule`.
- Verificación integral (`compile_applet`, `tsc --noEmit`, `prisma validate`, tests de contrato).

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



