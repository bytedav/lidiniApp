# Auditoría Integral de Base de Datos y Código — Lidini (Fase 0)

> **Estado**: Fase 0 completada (100% solo lectura). Ningún archivo de aplicación ni objeto de base de datos ha sido modificado.
> **Artefactos generados**:
> - `docs/db/objetos-sql.md` — Extracción completa de funciones/RPCs (46), triggers (28), políticas RLS (77), vistas (1) y estado RLS de las 63 tablas de `public`.
> - `docs/db/uso-por-campo.md` — Mapa `archivo:línea` de los 32 hallazgos, objetos con drift y configuraciones UI-only.
> - `docs/db/auditoria.md` — Este informe consolidado.

---

## 1. Drift entre Supabase real y `prisma/schema.prisma`

La comparación mediante `npx prisma db pull --print` y `npx prisma migrate status` revela que existen **58 archivos en `prisma/migrations/`**, de los cuales **55 están aplicados** y **3 están pendientes**:

1. `20261213000000_cleanup_shalom_templates_channels_comments`
2. `20261213000000_drop_shalom_templates_non_whatsapp_channels` *(⚠️ timestamp duplicado y SQL superpuesto/contradictorio con la anterior)*
3. `20261214000000_drop_meta_ads_attribution`

### Riesgo crítico de migraciones pendientes
Las dos migraciones `20261213000000_*` comparten exactamente el mismo prefijo temporal, intentan ambas eliminar las tablas `chatbot_templates` y `store_shipping_integrations`, eliminar campañas `shalom_tracking`, recrear `ChatbotChannel` y `ShippingDeliveryTemplate`, **pero se contradicen en el `DEFAULT` de `shipping_delivery_types.template`**:
- `20261213000000_cleanup_*` deja `DEFAULT 'personalizado'`.
- `20261213000000_drop_*` deja `DEFAULT 'motorizado'` y falla en el segundo `ALTER TYPE` si la primera ya corrió (`"ChatbotChannel_old"` / `"ShippingDeliveryTemplate"` ya alterado).

**No se debe ejecutar `prisma migrate deploy`** sin antes unificar/depurar estas migraciones y confirmar si los datos vivos aún presentes deben conservarse o archivarse.

### Diferencias exactas BD viva vs `prisma/schema.prisma`

| Tipo | Objeto en Supabase real | Filas en BD | Estado en `schema.prisma` |
|---|---|---|---|
| Tabla ausente | `public.chatbot_templates` | **5** | Eliminada del schema |
| Tabla ausente | `public.store_shipping_integrations` | **1** | Eliminada del schema |
| Columnas ausentes | `chatbot_conversations.adSource`, `.adTitle` | **1** fila con dato | Eliminadas del schema |
| Enum distinto | `ChatbotChannel` (`whatsapp`, `instagram`, `messenger`, `tiktok`, `telegram`, `webchat`) | 1 conv, 3 clientes, 15 `chatbot_channel_configs` no-whatsapp | Solo `whatsapp` |
| Enum distinto | `ShippingDeliveryTemplate` incluye `shalom` | 0 `shipping_delivery_types`; **5 `campaigns`** con `triggerKey='shalom_tracking'` | Sin `shalom` |
| Enum con orden distinto | `AdminAuditAction` | 61 `admin_audit_logs` | Mismos valores en distinto orden |
| Enums legacy huérfanos | `CouponType`, `OrderFieldType`, `PaymentAdjustmentOption`, `PaymentAdjustmentUnit` | Retenidos por tablas del esquema `archivo_20261112` | Ausentes |
| Regla `onDelete` | `Campaign.segment`, `Campaign.template`, `CampaignRecipient.customer` | FK sin `ON DELETE SET NULL` explícito en BD (`NO ACTION` implícito vs `SetNull` en Prisma) | `onDelete: SetNull` |
| Tipo columna | `StoreCustomer.memoryUpdatedAt` | `timestamptz(6)` | `DateTime?` sin `@db.Timestamptz(6)` |
| Constraints extra | `users_role_check`, índice funcional `users_email_lower_idx` | Activos en BD | No modelados en Prisma |

Adicionalmente, existe en BD viva la tabla `chatbot_payment_requests` (**2 filas**) que sí está en `schema.prisma`, pero carece por completo de rutas API y vistas UI propias.

---

## 2. Objetos SQL fuera de Prisma (`docs/db/objetos-sql.md`)

Todas las **63 tablas** de `public` tienen RLS habilitado (`relrowsecurity = true`) y existen **77 políticas RLS**, **1 vista** (`public.public_stores`), **28 triggers** y **46 funciones/RPCs**. Puntos críticos detectados:

1. **Triggers de stock acoplados a `orders.status` (y un bug al borrar pedidos)**:
   - `order_status_commits_stock` (`objetos-sql.md:1600`), `orders_before_insert_stock` (`1678`), `orders_after_status_stock` (`1612`) y `orders_before_delete_stock` (`1656`) dependen del enum legacy `orders.status`.
   - **Bug activo en `orders_before_delete_stock` (L1656)**: al eliminar un pedido, solo devuelve stock si `OLD.status::text IN ('Confirmado', 'Cobrado', 'Enviado')`, **omitiendo `'Entregado'`** a pesar de que existe la columna booleana `OLD."stockCommitted"` diseñada precisamente como fuente de verdad de si el pedido descontó stock.
2. **Triggers de agregados de cliente (`store_customers`)**:
   - `orders_sync_customer_stats` (`1705`) y `recompute_store_customer_stats` (`2041`) ya filtran `isTestOrder = false AND status NOT IN ('Cancelado', 'Rechazado')`. Son consistentes con la BD.
3. **Sincronización bidireccional de contacto**:
   - `sync_chatbot_conv_to_customer` (`2337`) y `sync_store_customer_to_convs` (`2377`) sincronizan nombre, email, país, idioma, baja (`unsubscribed` ↔ `optInStatus='de_baja'`) y permiso entre `chatbot_conversations` y `store_customers`, usando `pg_trigger_depth() > 1` para evitar bucles.
4. **RPCs de registro, recargas y planes escribiendo formatos legacy**:
   - `register_store` (`2144`): inserta `Subscription` con `PlanName = 'PLAN_GRATUITO'` + `planConfigId = 'plan_gratuito'` y acredita `SaasSetting.welcomeBonusPEN` en `stores.balance` **sin registrar movimiento equivalente en `balance_transactions`**.
   - `pay_plan_with_balance` (`1756`), `approve_recharge_transaction` y `admin_add_balance`: escriben `PlanName` enum y graban `approvedAt` como `NOW()::text` (formato Postgres de 29 caracteres `'2026-11-12 16:09:44.932273+00'`), distinto al ISO-8601 de 24 caracteres usado por el backend.
5. **Protecciones de seguridad**:
   - `prevent_direct_store_balance_update` (`1941`), `prevent_user_privilege_escalation` (`1975`), `protect_store_admin_fields` (`1997`), `protect_user_auth_fields` (`2021`) y `admin_delete_store` (`427`). Cualquier refactorización de columnas en `stores`, `users` o `subscriptions` requiere actualizar estos triggers/RPCs en la misma fase.

---

## 3. Diagnóstico de datos (consultas A–O) y veredicto de los 32 hallazgos

### 3.1 Resultados verificados de las consultas A–O

| Consulta | Resultado real en Supabase (filas / anomalías) |
|---|---|
| **A. Estado de pedido (`orders`: 40 filas)** | **14 combinaciones** distintas de `(status, workflowStage, paymentCondition)`: 21 `Entregado/finalizado/completo`, 4 `Cancelado/cancelado/pendiente`, 2 `Confirmado/en_preparacion/pendiente`, 2 `Rechazado/rechazado/pendiente`, 2 `Entregado/finalizado/contra_entrega` y 9 combinaciones únicas. Además, **11 de 40 pedidos** tienen `pendingPaymentAmount IS DISTINCT FROM (amount - COALESCE(paidAmount, 0))`. |
| **B. Planes (`subscriptions`: 5 filas)** | Las 5 tiendas tienen `PLAN_GRATUITO` / `planConfigId = 'plan_gratuito'` / `planKey = 'gratuito'`, `planIsActive = true`, `isCancelled = false`, `planExpiryDate = NULL`. |
| **C. Saldo vs libro mayor (`stores`: 5, `balance_transactions`: 12)** | Los débitos (`pago_plan`, `ajuste_admin`) guardan `amount` negativo (`-15`, `-49`, `-20`); las recargas guardan `amount` positivo + `bonusAmount`. **1 de 5 tiendas presenta desfase**: `lidini` (`d0637eb8-...`) tiene `stores.balance = 185.50` vs suma del ledger `61.00` (**diferencia `+124.50`**). |
| **D. Clientes duplicados / sin teléfono (`store_customers`: 19)** | **0 duplicados** por teléfono normalizado; **2 registros** con `phone = ''`. |
| **E. Agregados cliente vs pedidos reales** | **0 discrepancias reales** frente a la regla de los triggers (`isTestOrder = false AND status NOT IN ('Cancelado','Rechazado')`). Los 3 aparentes desajustes (`seed_cust_valeria`, `b44e8132...`, `96eb21f3...`) correspondían a pedidos `Cancelado`/`Rechazado`. |
| **F. Conversación vs cliente (`chatbot_conversations`: 12)** | `sin_cliente: 0`, `email_dif: 0`, `baja_dif: 0`, **`name_dif: 2`**. |
| **G. `users` vs `auth.users` y `stores`** | **5 usuarios** en `auth.users` empatan **1-a-1** con **5 usuarios** en `public.users` (`auth_id = public_user_id`, 0 correos distintos, 0 tiendas huérfanas, 0 usuarios con >1 tienda, 0 `stores.email` distinto). |
| **H. SKU / barcode duplicados** | **0 duplicados** en `products` ni en `product_variant_options`. |
| **I. Fugas cross-tenant (11 cruces)** | **0 fugas** en todas las relaciones cruzadas verificadas (`products↔categories`, `orders↔customers`, `order_items↔products`, tags, campañas, promociones, pagos). |
| **J. Consistencia stock/flags (`products`: 139)** | `manage_null: 0`, `flags_incoherentes: 0`, `manage_true_qty_null: 0`. Distribución de `productType`: `Disponible:` 126, `Promocional:` 8, `A consultar:` 3, `Oculto:` 1, `Sin stock:` 1. |
| **K. Fechas como `TEXT`** | `balance_transactions.approvedAt`: mezcla ISO len=24 (6 filas) y `NOW()::text` len=29 (2 filas); `stores.lastPublishedAt`: mezcla `"19 nov, 01"` / `"18 nov, 08"` len=13 (2), `""` (2) e ISO len=24 (1); `chatbot_agent_configs.publishedAt`: `"18 nov, 16"` len=13 (1); `promotions.startDate`/`endDate`: `YYYY-MM-DD`; `store_payment_configs.mercadoPagoConnectedAt`: ISO len=24 (2) o NULL (3). |
| **L. Flags chatbot (`chatbot_configs`: 3, `chatbot_channel_configs`: 20)** | Las 3 tiendas con `chatbot_configs` están en `isEnabled=true, sellerActive=true, planStatus='active'`. `chatbot_channel_configs` tiene 20 filas (5 por cada canal: `whatsapp`, `instagram`, `tiktok`, `messenger`, todas `isEnabled=true`). |
| **M. Campañas (`campaigns`: 7, `campaign_recipients`: 4)** | **0 discrepancias** entre `recipientCount` y el conteo real de destinatarios. |
| **N. Cuadre montos `orders` vs `order_items`** | **2 desajustes reales**: pedido `467373` (`amount = 45` vs suma de ítems `85`) y `seed_ord_preparacion` / `#880102` (`amount = 418` vs suma de ítems `398` con `shippingCost = 0`). |
| **O. Huérfanos lógicos** | **0 huérfanos** en `stock_movements` y `product_price_history`. **2 filas** en `promotion_history` apuntando a `promo_1794974698833_mgfo` eliminada (comportamiento esperado para soporte de "Deshacer"). |

### 3.2 Veredicto resumido de los 32 hallazgos

- **Confirmados con anomalía/bug activo en datos o código (14)**:
  - **#1** Dualidad `status` / `workflowStage` / `paymentCondition` + bug `orders_before_delete_stock` + fallback parcial `updateOrderStatusInSupabase` + tracking público legacy.
  - **#2** `pendingPaymentAmount` inconsistente con `amount - paidAmount` en **11/40 pedidos**.
  - **#3** `PlanName` redundante aún usado en `adminSaasService`/`Repo` y RPC `pay_plan_with_balance` / `register_store`.
  - **#4** Desfase contable de **+S/ 124.50** en `stores.balance` vs `balance_transactions` de `lidini` + bono de bienvenida sin asiento en libro mayor.
  - **#5** `crmService.ts:267-356` recalcula en Node.js agregados que los triggers SQL ya mantienen al 100%.
  - **#6** `customerName` desfasado en **2/12 conversaciones** pese a triggers bidireccionales.
  - **#13 y #14** Complejidad innecesaria entre `productType`, `isAvailable`, `hasStock`, `manageStock` y `isArchived` en formularios/CSV/POS.
  - **#17** `mercadoPagoConnected` es simulación mock (sin tokens reales OAuth).
  - **#21** 6 campos de fecha en `TEXT` con mezcla de formatos (`ISO`, `NOW()::text`, español `"19 nov, 01"`).
  - **#23** `Store.currency` desconectado entre UI, backend y POS.
  - **#25** `ChatbotAgentConfig.draftJson` incrustando base64 y URLs ficticias desde la UI.
  - **#26** `Promotion.type` en UI (`por_cantidad`, `regalo_compra`, `pack`) incompatible con evaluador backend (`2x1`, `regalo`).
  - **#28** Índices sin `UNIQUE` en `sku`/`barcode` y `store_customers.phone` con 2 registros vacíos (`''`).
- **Confirmados estructuralmente / limpios en datos actuales (18)**:
  - **#7** (`stores.email` ↔ `users.email`), **#8** (snapshot cliente en `Order`), **#9** (`promotionName` snapshot), **#10** (`OrderItem` snapshot contable), **#11** (`deliveryMethod` vs `shippingCarrier`), **#12** (`hasBusinessHours`), **#15** (`ShippingDeliveryType` unificada), **#16** (`regions String[]`), **#18** (`StoreManualPaymentMethod.paymentConfigId` redundante), **#19** (flags múltiples de chatbot/canales), **#20** (etiquetas compartidas), **#22** (medidas/costos envío en `String`), **#24** (`Store.category` string sin FK a `BusinessCategory`, hoy 5/5 coinciden por nombre), **#27** (llaves blandas en bitácoras), **#29** (`showCampaignsModule`/`showMiWebModule` dentro de `ChatbotConfig`), **#30** (`disabledReason` string mágico), **#31** (`SaasSetting`/`PlanConfig` con fallbacks hardcodeados), **#32** (`NewsItem.targetAudience` acoplado a enum estático).

---

## 4. Comparativa integral: BD Supabase ↔ Interfaz Nueva ↔ Lógica Backend

El cruce entre el esquema real, las vistas React nuevas y los servicios de `server/` expone **8 desajustes funcionales críticos**:

1. **`Store.currency` desconectado en los tres frentes**:
   - `BusinessConfigView.tsx:388-399` permite cambiar la moneda, pero guarda `'PEN - Sol Peruano'` únicamente en `localStorage` (`workspaceConfigService.ts:688`).
   - `storeSettingsService.ts:288-399` y `storeService.ts:931` ignoran `stores.currency`.
   - `reportsService.ts:171` lee `stores.currency`, mientras `CajaView.tsx:961` y `ManualOrderModal.tsx:291` hardcodean `'PEN'`.
2. **Módulos y configuraciones de la nueva UI sin tablas en BD (`localStorage`-only)**:
   - `workspaceConfigService.ts:917-925` excluye `'business'`, `'integrations'`, `'metrics'` y `'simulator'` de `BACKEND_SYNC_SECTIONS`.
   - Por ello, las pestañas 2–7 de `BusinessConfigView.tsx` (equipo/miembros, invitaciones, módulos mayoristas/asesores, números Maya, alertas por email, tarjetas de cobro, API keys), `IntegrationsView.tsx` (`claude_mcp`, `chatgpt_mcp`, `shopify`, `woocommerce`) y los paneles custom de `ReportsView.tsx` **se pierden al cambiar de navegador o dispositivo**.
3. **Desajuste de enum `paymentTiming` en el motor IA (`aiEngine.ts`)**:
   - BD (`OnlinePaymentTiming`), `shippingPaymentsService.ts:251` y `MetodosDePagoView.tsx` usan `'al_confirmar' | 'antes_enviar' | 'contraentrega'`.
   - `server/chatbot/aiEngine.ts:1845-1848` evalúa `'antes_de_enviar'` y `'al_recibir'`, dejando esas ramas inactivas en tiempo de ejecución.
4. **Desajuste de `Promotion.type` entre creación en UI y descuento en pedidos**:
   - `PromotionsView.tsx:114-120` persiste `'descuento' | 'por_cantidad' | 'regalo_compra' | 'pack' | 'envio_gratis'`.
   - `promotionsService.ts:221, 240` evalúa `promo.type === '2x1'` y `'regalo'`; en consecuencia, `por_cantidad`, `regalo_compra` y `pack` no aplican su regla al calcular un pedido real.
5. **Subida de catálogo PDF/imágenes y conexión Mercado Pago simuladas en UI**:
   - `ExtraChannelsAndCatalogView.tsx:177, 191-204` inventa URLs `https://cdn.lidini.com/...` e incrusta base64 `dataUrl` dentro de `ChatbotAgentConfig.draftJson` en lugar de usar `/api/r2/upload`.
   - `MetodosDePagoView.tsx:248-281` simula OAuth de Mercado Pago con un modal de 650 ms y persiste solo `mercadoPagoAccountLabel`.
6. **Tracking público y fallback cliente acoplados a `Order.status`**:
   - `OrderTrackingView.tsx:52-58` y `ordersService.ts:1700-1723` solo muestran los 5 estados legacy (`Pendiente → Confirmado → Cobrado → Enviado → Entregado`) e ignoran `workflowStage` y `paymentCondition`.
   - `storeService.ts:2920` (`updateOrderStatusInSupabase`) actualiza solo `status`, creando riesgo de desincronización con `workflowStage`.
7. **Canales sociales y Shalom a medio retirar**:
   - `schema.prisma` y las migraciones `20261213*` eliminan `instagram`, `messenger`, `tiktok`, `telegram`, `webchat` y `shalom`.
   - Sin embargo, la UI sigue mostrándolos en `InboxFiltersBar.tsx:495-523`, `IntegrationsView.tsx:69-137` y `MiWebView.tsx:270, 2279-2425`, y la BD viva todavía contiene 15 `chatbot_channel_configs` no-WhatsApp, 5 campañas `shalom_tracking`, 5 `chatbot_templates`, 1 `store_shipping_integrations` y 1 conversación con `adSource`/`adTitle`.
8. **Recálculo redundante en `crmService.ts`**:
   - `crmService.ts:267-356` descarga todos los pedidos de la tienda para recalcular en memoria `ordersCount`, `totalSpent` y `lastOrderAt` que los triggers de Postgres ya mantienen exactos.

---

## 5. Propuestas por defecto para decisiones `⚠️` (pendiente de confirmación)

Antes de iniciar la **Fase 1** y crear migraciones, por favor confirma o ajusta las siguientes **7 decisiones de negocio (`⚠️`)** más los **2 puntos críticos de alcance/drift**:

| # | Decisión `⚠️` | Opciones encontradas | Opción recomendada por defecto |
|---|---|---|---|
| **D1** | **Fuente única de verdad del flujo de pedido** (Hallazgo #1) | Mantener `status` vs consolidar en `workflowStage` + `paymentCondition` derivando `status` para vistas/triggers legacy | **Consolidar en `workflowStage` + `paymentCondition`** como fuente de verdad, actualizar `orders_after_status_stock` / `orders_before_delete_stock` para depender de `workflowStage` + `stockCommitted` (corrigiendo el bug de `'Entregado'`), y deprecar `status` gradualmente. |
| **D2** | **Desfase de saldo en `lidini` (+S/ 124.50) y bono de bienvenida** (Hallazgo #4) | Ajustar `stores.balance` al ledger (`61.00`) vs insertar asiento de regularización en `balance_transactions` (ej. bono inicial / ajuste histórico) para conservar `185.50` | **Insertar asiento histórico de regularización** (`ajuste_admin` o `bono_bienvenida` completado) para no alterar el saldo visible actual de `lidini` sin tu orden expresa, y modificar `register_store` para que todo bono inicial genere su fila en `balance_transactions`. |
| **D3** | **Pedidos `467373` y `#880102` con `amount ≠ sum(items)`** (Consulta N) | Corregir `orders.amount` vs dejar registro histórico con nota/campo de ajuste | **No reescribir historial contable** (`467373` y `880102`) sin confirmación; agregar validación en backend (`ordersService.ts`) para impedir desajustes futuros. |
| **D4** | **Migraciones pendientes `20261213*` y `20261214*` + datos vivos** (Drift) | Aplicar limpieza definitiva (eliminar `chatbot_templates`, `store_shipping_integrations`, `shalom_tracking`, `adSource`/`adTitle`, canales no-WhatsApp) vs conservar alguna de estas tablas/canales para la UI actual | **Consolidar las dos `20261213000000_*` en una sola migración limpia** (con `DEFAULT 'motorizado'` o `'personalizado'` según definas), respaldar antes esas 5+1+5+1 filas, y retirar de `InboxFiltersBar` / `IntegrationsView` / `MiWebView` los canales que ya no existan en BD (o revertir el schema si decides mantener multi-canal). |
| **D5** | **Modelo de inventario de `Product` y `ProductVariantOption`** (Hallazgos #13–14) | Mantener `productType` + `isAvailable` + `hasStock` + `manageStock` vs simplificar | **Derivar `hasStock` en lectura (`manageStock ? stockQuantity > 0 : true`)**, reemplazar `productType` texto libre por enum limpio (`disponible`, `promocional`, `a_consultar`, `oculto`) + `isArchived`, y unificar el control de variantes con `manageStock` + `stockQuantity`. |
| **D6** | **Persistencia de configuraciones UI-only (`localStorage`)** (Comparativa §4.2) | Dejarlas locales en navegador vs crear tablas/campos en BD (`StoreTeamMember`, `StoreIntegration`, preferencias/alertas) | **Persistir en BD en una fase dedicada** al menos miembros/roles, módulos mayoristas/asesores, números Maya, alertas por email e integraciones reales; dejar preferencias visuales efímeras en `localStorage`. |
| **D7** | **Alcance de la Fase 4 (ítems 29–32 y `chatbot_payment_requests`)** | Incluir en este plan vs postergar | **Incluir**: mover `showCampaignsModule`/`showMiWebModule` fuera de `ChatbotConfig` (hacia `Store` o config de tienda), reemplazar `disabledReason` string mágico por enum `StoreSuspensionReason` / estado explícito, vincular `Store.businessCategoryId` a `BusinessCategory`, migrar `NewsItem.targetAudience` fuera de enum fijo y definir si `chatbot_payment_requests` se mantiene o se elimina. |

---

## Requisitos previos para habilitar la Fase 1

Antes de escribir o ejecutar la primera migración:
1. Confirmar tus respuestas a las decisiones **D1–D7** (en especial **D4**: ¿se mantiene solo WhatsApp o multi-canal? ¿se borran `chatbot_templates` y `store_shipping_integrations` tras backup?).
2. Confirmar el entorno de trabajo no productivo (**branch de Supabase o base de datos staging/local**) y confirmar que existe **backup reciente de producción**.
