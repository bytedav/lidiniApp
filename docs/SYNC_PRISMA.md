# Sincronización de Prisma (`SYNC_PRISMA.md`)

> Reporte de auditoría y sincronización entre `prisma/schema.prisma`, `prisma/migrations/**`, la base de datos PostgreSQL/Supabase (`DATABASE_URL` / `DIRECT_URL`) y el código en `server/**`, `src/**` y `scripts/**`.

---

## 1. Resumen Ejecutivo

- **Conexión a BD real**: Disponible vía `DIRECT_URL` / `DATABASE_URL`. Se ejecutó `npx prisma db pull --print` (solo lectura, sin sobrescribir `prisma/schema.prisma`).
- **Modelos en `prisma/schema.prisma`**: 60 modelos (correspondencia 1:1 con las 60 tablas de aplicación en `public`).
- **Migraciones**: 54 migraciones totales en `prisma/migrations/`. Al iniciar la auditoría, 52 estaban aplicadas (`20261209000000_drop_chatbot_comments_module` era la última en `_prisma_migrations`) y **2 migraciones ya existentes estaban pendientes de aplicar** en la BD real (`20261210000000_chatbot_agent_config_persistence` y `20261211000000_fase4_normalization_rls_and_audit_tables`).
- **Estado final tras sincronización**:
  - Migraciones pendientes aplicadas con `npx prisma migrate deploy` (no destructivo, sin `db push` ni `migrate reset`; 0 filas perdidas).
  - Bug crítico de columnas en `server/agent/confirmationStore.ts` corregido para alinear `AiActionLog` con `schema.prisma` y PostgreSQL.
  - `createCategoryInRepo` (`server/modules/catalog/catalogRepo.ts:680-690`) migrado a `prisma.category.createMany({ skipDuplicates: true })`.
  - Diferencias post-despliegue entre `prisma/schema.prisma` y `npx prisma db pull --print`: **`0`** (`POST_DEPLOY_DIFFS: []`).
  - `npx prisma migrate status`: **`Database schema is up to date!`**

---

## 2. Hallazgos Detectados (Comparación Schema vs Migraciones vs BD vs Código)

### 2.1 Tablas / Modelos Faltantes en la BD antes de desplegar migraciones pendientes

Las tablas ya existían en `prisma/schema.prisma` (`lines 1520-1616`) y en `prisma/migrations/20261210000000*` / `20261211000000*`, pero faltaban (o estaban incompletas) en la BD en vivo:

| Objeto / Modelo | Tabla SQL | Estado detectado al inicio | Uso en código (`archivo:línea`) | Acción aplicada |
|---|---|---|---|---|
| `ChatbotAgentConfig` | `chatbot_agent_configs` | Existía en BD con 1 fila real (`0` huérfanas), pero **sin FK** `chatbot_agent_configs_storeId_fkey`, **sin RLS** (`relrowsecurity=false`), y migración `20261210000000` sin registrar en `_prisma_migrations`. | `server/chatbot/chatbotStoreRepo.ts:2530, 2551, 2673` | Aplicadas `20261210000000` y `20261211000000` (FK `ON DELETE CASCADE`, RLS + política `chatbot_agent_configs_tenant_all`). |
| `ChatbotAgentConfigVersion` | `chatbot_agent_config_versions` | **Modelo faltante en BD** (existía en `schema.prisma:1532` y `20261211000000:133`). | `server/chatbot/chatbotStoreRepo.ts:2698, 2704, 2731, 2754` | Creada vía `20261211000000` con FK `storeId` (`CASCADE`) y RLS por `storeId`. |
| `ProductPriceHistory` | `product_price_history` | **Modelo faltante en BD** (existía en `schema.prisma:1548` y `20261211000000:160`). | `server/modules/catalog/catalogRepo.ts:852` | Creada vía `20261211000000` con FKs `storeId`/`productId` (`CASCADE`) y RLS por `storeId`. |
| `StockMovement` | `stock_movements` | **Modelo faltante en BD** (existía en `schema.prisma:1570` y `20261211000000:194`). | `server/modules/catalog/catalogRepo.ts:892` | Creada vía `20261211000000` con FKs `storeId`/`productId` (`CASCADE`) y RLS por `storeId`. |
| `AiActionLog` | `ai_action_logs` | **Modelo faltante en BD** (existía en `schema.prisma:1594` y `20261211000000:230`). | `server/agent/confirmationStore.ts:93, 133, 661, 935` | Creada vía `20261211000000` con FK `storeId` (`CASCADE`) y RLS por `storeId`. |

---

### 2.2 Columnas Faltantes en la BD antes de desplegar migraciones pendientes

| Modelo.Campo (`schema.prisma`) | Columna SQL | Uso en código (`archivo:línea`) | Acción aplicada |
|---|---|---|---|
| `Store.currency` | `stores.currency` (`TEXT NOT NULL DEFAULT 'PEN'`) | `server/chatbot/storeContext.ts:758`, `server/modules/store_settings/storeSettingsRepo.ts:4` | Creada vía `20261211000000:7-8`. |
| `StoreCustomer.memorySummary` | `store_customers."memorySummary"` (`TEXT`) | `server/modules/chatbot/chatbotRepo.ts:119, 169` | Creada vía `20261211000000:10-12`. |
| `StoreCustomer.memoryUpdatedAt` | `store_customers."memoryUpdatedAt"` (`TIMESTAMPTZ(6)`) | `server/modules/chatbot/chatbotRepo.ts:120, 170` | Creada vía `20261211000000:10-12`. |
| `ChatbotTemplate.shortcut` | `chatbot_templates.shortcut` (`TEXT`) | `schema.prisma` / migración `20261211000000:14-18` | Creada vía `20261211000000:15`. |
| `ChatbotTemplate.category` | `chatbot_templates.category` (`TEXT NOT NULL DEFAULT 'general'`) | `schema.prisma` / migración `20261211000000:14-18` | Creada vía `20261211000000:16`. |
| `ChatbotTemplate.isActive` | `chatbot_templates."isActive"` (`BOOLEAN NOT NULL DEFAULT true`) | `schema.prisma` / migración `20261211000000:14-18` | Creada vía `20261211000000:17`. |
| `ChatbotTemplate.sortOrder` | `chatbot_templates."sortOrder"` (`INTEGER NOT NULL DEFAULT 0`) | `schema.prisma` / migración `20261211000000:14-18` | Creada vía `20261211000000:18`. |

---

### 2.3 Índices Faltantes en la BD antes de desplegar `20261211000000`

Los siguientes 16 índices estaban declarados en `prisma/schema.prisma`, pero aún no existían en PostgreSQL hasta aplicar `20261211000000`:

- `chatbot_templates_storeId_isActive_sortOrder_idx` (`chatbot_templates`)
- `products_storeId_isAvailable_isArchived_idx`, `products_storeId_sortOrder_idx` (`products`)
- `product_variant_options_variantId_idx`, `product_variant_options_sku_idx`, `product_variant_options_barcode_idx` (`product_variant_options`)
- `balance_transactions_storeId_createdAt_idx` (`balance_transactions`)
- `orders_storeId_isTestOrder_createdAt_idx`, `orders_storeId_customerPhone_idx`, `orders_storeId_trackingCode_idx`, `orders_storeId_status_createdAt_idx` (`orders`)
- `feedbacks_userId_idx`, `feedbacks_createdAt_idx` (`feedbacks`)
- `news_isPublished_createdAt_idx` (`news`)
- `promotion_history_storeId_targetPromotionId_idx` (`promotion_history`)
- `campaigns_storeId_status_idx` (`campaigns`)

Todos quedaron creados y verificados en BD tras `npx prisma migrate deploy`.

---

### 2.4 Función SQL / RPC Desactualizada en BD (Corregida con `20261211000000`)

- `public.admin_delete_store(p_store_id text, p_hard_delete boolean, p_user_agent text)` en BD provenía de `20261208000000` y referenciaba la columna inexistente `"dayScheduleId"` en `shipping_pickup_time_slots` (en vez de `"pickupDayId"`) además de omitir las 5 tablas de Fase 4 (`ai_action_logs`, `chatbot_agent_config_versions`, `chatbot_agent_configs`, `stock_movements`, `product_price_history`).
- Al desplegar `20261211000000`, `public.admin_delete_store()` quedó reemplazada con `"pickupDayId"` y cobertura completa de limpieza.

---

### 2.5 Desajuste Crítico entre Código y Schema (`AiActionLog` — Corregido)

- **`server/agent/confirmationStore.ts`** (enmascarado ante `tsc` por `(prisma as any).aiActionLog`):
  - **Líneas 94-110 (`recordAiActionLog`)**: Enviaba `actorRole` y `moduleKey` (columnas inexistentes en `AiActionLog` / `ai_action_logs`) y `summary: null` (cuando `summary` es `String @default("")` no nullable), provocando fallos en `aiActionLog.create` y caída silenciosa al caché en memoria.
  - **Líneas 143, 145, 153 (`listAiActionLogsForStore`)** y **669, 671, 679 (`rollbackAiActionLog`)**: Leían `row.actorRole`, `row.moduleKey` y `row.rolledBackAt`, cuando el campo real es **`revertedAt`** y `channel` es `'panel'`.
  - **Línea 938 (`rollbackAiActionLog`)**: Actualizaba `{ status: 'rolled_back', rolledBackAt }` en vez de **`revertedAt`**.
- **Corrección aplicada en `server/agent/confirmationStore.ts`**:
  - Uso tipado directo de `prisma.aiActionLog.{create,findMany,findFirst,update}` manteniendo el guard `hasAiActionLogDelegate(prisma)` para compatibilidad con mocks de `scripts/eval_agent.ts`.
  - Mapeo explícito `revertedAt` <-> `AiActionLogRecord.rolledBackAt`, `channel: 'panel'`, `summary: record.summary ?? ''`, y derivación en lectura de `moduleKey` vía `moduleRegistry.listAllModules()` y `actorRole` vía `mode`.

---

### 2.6 Objetos en BD Fuera de `schema.prisma` (Documentados, Sin Borrar)

| Tipo | Objeto en BD | Razón y referencias (`archivo:línea`) |
|---|---|---|
| Vista SQL (`public`) | `public.public_stores` | Vista de solo lectura sobre `stores WHERE "deletedAt" IS NULL` sin datos sensibles, consultada vía Supabase en `src/services/storeService.ts:1273, 2242` y `scripts/test_full_connectivity.ts:87`. Prisma no modela vistas sin `previewFeatures = ["views"]`; se mantiene documentada sin alterar `schema.prisma`. |
| Enums legacy (`public`) | `CouponType`, `OrderFieldType`, `PaymentAdjustmentOption`, `PaymentAdjustmentUnit` | Conservados en `public` porque el respaldo histórico en schema `archivo_20261112` (`archivo_20261112.coupons`, `order_fields`, `store_payment_methods`) aún depende de ellos (`pg_depend`). `20261208000000:402-424` omite su borrado ante `dependent_objects_still_exist`. Ninguna tabla de `public` ni código los utiliza. |
| Schema externo (`auth`) | `auth.users` | Tabla interna de Supabase Auth consultada únicamente para verificación/confirmación/limpieza en `server/modules/auth/authRepo.ts:98, 172, 181, 391` y `server/modules/admin_saas/adminSaasRepo.ts:528, 561, 579`. |
| Schema archivo | `archivo_20261112.*` | Snapshot histórico de respaldo en BD (no usado por el runtime de la app). |
| Baseline inicial | `20261107000000_init`, `20261107090103_init` | Migraciones baseline vacías (`-- Applied`): las 16 tablas iniciales fueron creadas previo al historial de Prisma, aunque hoy coinciden 1:1 con `schema.prisma` y la BD real. |

---

## 3. Auditoría de Instancias de `PrismaClient` y SQL Crudo

### 3.1 Singleton de `PrismaClient`
- **Runtime de aplicación (`server.ts` y `server/**`)**: Existe **una única instancia** singleton en `server.ts:104` (`prisma = new PrismaClient()`), inyectada hacia los routers, servicios y repositorios. `server/**` y `src/**` tienen `0` instancias adicionales.
- **Scripts CLI independientes (`scripts/*.ts` y `prisma/seed.ts`)**: Instancian su propio cliente para ejecución puntual fuera del servidor HTTP (`prisma/seed.ts:3`, `scripts/audit_r2_and_orphans.ts:52`, `scripts/audit_private_media.ts:48`, `scripts/migrate_legacy_private_media.ts:90`, `scripts/seed_bytedav_full_test_data.ts:34`, `scripts/apply_audit_fixes.ts:5`, `scripts/apply_audit_cleanup.ts:6`, `scripts/fix_subscription_rpcs.ts:6`, `scripts/deploy_unified_pay_plan.ts:6`, `scripts/check_and_apply_register_store.ts:5`, `scripts/apply_product_archival_migration.ts:6`, `scripts/apply_news_store_notification.ts:6`, `scripts/update_welcome_bonus_to_15.ts:5`).

### 3.2 Reemplazos y SQL Crudo Conservado Intencionalmente

- **Reemplazado por Prisma ORM**:
  - `server/modules/catalog/catalogRepo.ts:680-690` (`createCategoryInRepo`): reemplazado `INSERT INTO "categories" ... ON CONFLICT ("storeId", "name") DO NOTHING` por `prisma.category.createMany({ data: [{ id: newId, storeId, name, sortOrder: 0 }], skipDuplicates: true })` (semántica idéntica aprovechando `@@unique([storeId, name])`).

- **SQL crudo conservado (comportamiento NO reproducible de forma idéntica con Prisma ORM)**:
  - `server/modules/store_settings/storeSettingsRepo.ts:406, 491`: hidratación completa de tienda en un único roundtrip SQL (`FULL_STORE_SUBQUERIES_SQL`) excluyendo `adminNotes` y usando expresiones PostgreSQL (`array[1]`, `CASE`, `to_char`); ya dispone de fallback Prisma explícito (`findFullStoreBySlugPrismaFallback` en línea 417).
  - `server/modules/plans_billing/plansBillingRepo.ts:14, 105-142`: invocación de RPCs PostgreSQL (`pay_plan_with_balance`, `admin_approve_recharge`, `admin_reject_recharge`, `admin_adjust_store_balance`) + `SET LOCAL app.allow_balance_update = 'true'` requerido por el trigger de protección de saldo en `stores`.
  - `server/modules/auth/authRepo.ts:54, 80, 171, 180, 224, 304, 389, 427`: precheck consolidado multi-tabla incluyendo `auth.users`, actualización de `auth.users.email_confirmed_at`, RPC `register_store` y CTE transaccional con `set_config('app.allow_balance_update', 'true', true)`.
  - `server/modules/catalog/catalogRepo.ts:44, 146, 206, 338-638`: batch upserts con `unnest(...::text[], ...)` y CTEs en bloque para productos/variantes/categorías e invocación de `public.sync_store_product_limits($1::text)` (evita N+1 en catálogos grandes).
  - `server/modules/shipping_payments/shippingPaymentsRepo.ts:18`: upsert masivo con `unnest` sobre `day_schedules` + `time_ranges`.
  - `server/modules/orders/ordersRepo.ts:8, 319`: secuencia numérica `MAX(CAST(...))` con expresión regular y borrado condicional atómico (`DELETE ... RETURNING`) en una sola sentencia.
  - `server/modules/reports/reportsRepo.ts:50`: `INSERT ... ON CONFLICT ("storeId", "sessionKey") WHERE "sessionKey" IS NOT NULL DO NOTHING` sobre índice único parcial (Prisma `upsert`/`createMany` no soporta predicado parcial `WHERE` en `ON CONFLICT`).
  - `server/modules/media_r2/mediaR2Repo.ts:177, 225`: consulta única `UNION ALL` + `unnest` entre 6 tablas (`stores`, `products`, `balance_transactions`, `chatbot_payment_requests`, `chatbot_messages`, `store_payment_configs`) para verificar uso de objetos R2.
  - `server/modules/admin_saas/adminSaasRepo.ts:229, 417-580, 631`: `SET LOCAL app.allow_balance_update = 'true'` y fallback transaccional de eliminación en cascada (incluyendo `auth.users`).
  - `server/chatbot/chatbotStoreRepo.ts:2549-2571`: fallback defensivo a `$queryRawUnsafe` en `getAgentConfigForStore` únicamente si el cliente inyectado en entorno aislado no expone el delegado `prisma.chatbotAgentConfig`.
  - `server/maintenanceAudit.ts:1081-2060`: auditoría dinámica y saneamiento masivo de huérfanos en `public` y `auth.users`.

---

## 4. Resultados de Verificación

Todos los checks ejecutados tras finalizar los cambios (sin errores ni pendientes):

| Comando | Resultado real observado |
|---|---|
| `npx prisma migrate deploy` | Aplicadas `20261210000000_chatbot_agent_config_persistence` y `20261211000000_fase4_normalization_rls_and_audit_tables` sin pérdida de datos. |
| `npx prisma migrate status` | `54 migrations found in prisma/migrations` — `Database schema is up to date!` |
| `npx prisma validate` | `The schema at prisma/schema.prisma is valid` (exit 0). |
| `npx prisma format` | `Formatted prisma/schema.prisma in 312ms` (exit 0). |
| `npx prisma generate` | `Generated Prisma Client (v6.4.1) to ./node_modules/@prisma/client in 2.22s` (exit 0). |
| `npm run lint` (`tsc --noEmit`) | Exit 0 (0 errores de tipos). |
| `npm run test:contracts` | `ALL 15 MODULE CONTRACTS & 39 TOOLS PASSED` (exit 0). |
| `npm run eval:agent` | `ALL 7 PLATFORM AI AGENT & SAFETY EVALS PASSED` (exit 0). |
