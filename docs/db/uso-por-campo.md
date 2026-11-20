# Mapa de Uso en Código por Campo y Tabla (Fase 0.4 — Solo Lectura)

> Relevamiento estático sobre `prisma/schema.prisma`, `docs/db/objetos-sql.md`, `server/`, `src/` y `prisma/seed.ts`.
> Todas las rutas y líneas fueron verificadas contra el estado actual del repositorio.

---

## Parte I — Los 32 hallazgos de auditoría (uso actual en BD, SQL, Backend y Frontend)

### Grupo 1: Estados, planes, saldos y agregados duplicados

#### 1. `orders.status` vs `orders.workflowStage` vs `orders.paymentCondition`
- **Schema (`prisma/schema.prisma`)**: `Order.status` (L296), `Order.workflowStage` (L297), `Order.paymentCondition` (L298).
- **Objetos SQL (`docs/db/objetos-sql.md`)**:
  - `order_status_commits_stock` (L1600): evalúa `p_status IN ('Confirmado','Cobrado','Enviado','Entregado')`.
  - `orders_before_insert_stock` (L1678), `orders_after_status_stock` (L1612), `orders_before_delete_stock` (L1656): dependen de `NEW.status` / `OLD.status` (y `orders_before_delete_stock` omite `'Entregado'`).
  - `orders_sync_customer_stats` (L1705) y `recompute_store_customer_stats` (L2041): excluyen `status NOT IN ('Cancelado', 'Rechazado')`.
  - `create_order_atomic` / RPCs públicas de pedidos: leen/escriben `status`, `workflowStage`, `paymentCondition`.
- **Backend (`server/`)**:
  - `server/modules/orders/ordersService.ts`: mapea y sincroniza `status` ↔ `workflowStage` (`resolveOrderStatus`, L136–290, 950–1725); el tracking público (`L1700-1723`) solo expone `status`.
  - `server/modules/orders/ordersRepo.ts`: filtros y updates (`L1-250`).
  - `server/modules/orders/index.ts` (L170): resumen de herramienta IA lee `order.status`.
  - `server/modules/promotions/promotionsRepo.ts` (L183, 192, 205): filtra `status: { notIn: ['Cancelado', 'Rechazado'] }`.
  - `server/modules/caja/cajaService.ts` / `reportsService.ts`: excluyen pedidos test/cancelados/rechazados por `status`.
- **Frontend (`src/`)**:
  - `src/views/orders/orderHelpers.ts` (L1–350): deriva badges/etapas combinando `workflowStage`, `paymentCondition` y fallback a `status`.
  - `src/views/orders/PedidosModule.tsx` (L598, 877, 914, 2281, 2620, 2745) y `ManualOrderModal.tsx` (L291, 843–856): escriben ambos `workflowStage` + `paymentCondition` + `status`.
  - `src/views/CajaView.tsx` (L963–964): crea venta POS con `status: 'Entregado'`, `workflowStage: 'finalizado'`, `paymentCondition: 'completo'`.
  - `src/views/HomeView.tsx` (L85, 98) y `src/App.tsx` (L1738, 1832, 1982, 2209): cuentan pendientes por `workflowStage === 'en_validacion' || (!o.workflowStage && o.status === 'Pendiente')`.
  - `src/views/OrderTrackingView.tsx` (L52–58): línea de tiempo pública acoplada a los 5 estados legacy `Pendiente → Confirmado → Cobrado → Enviado → Entregado`.
  - `src/services/storeService.ts` (L2920 `updateOrderStatusInSupabase`): fallback directo a Supabase que escribe solo `status`, con riesgo de desincronizar `workflowStage`.

#### 2. `orders.pendingPaymentAmount` vs `orders.amount` y `orders.paidAmount`
- **Schema (`prisma/schema.prisma`)**: `Order.amount` (L294), `Order.pendingPaymentAmount` (L299), `Order.paidAmount` (L300).
- **Backend (`server/`)**: `server/modules/orders/ordersService.ts` (L136–280, 1403–1475) calcula y persiste los tres campos.
- **Frontend (`src/`)**:
  - `src/views/CajaView.tsx` (L965): fija `pendingPaymentAmount: 0`.
  - `src/views/orders/ManualOrderModal.tsx` (L296) y `src/views/orders/PedidosModule.tsx` (L598, 914): editan y muestran `pendingPaymentAmount`.
  - `src/services/storeService.ts` (L3070, 3126): mapea `pendingPaymentAmount` y `paidAmount`.

#### 3. `subscriptions.planName` (`PlanName`) vs `subscriptions.planConfigId` → `plans.planKey`
- **Schema (`prisma/schema.prisma`)**: `Subscription.planName` (L124), `Subscription.planConfigId` (L129), `PlanConfig.planKey` (L606), enum `PlanName` (L813–818).
- **Objetos SQL (`docs/db/objetos-sql.md`)**:
  - `pay_plan_with_balance` (L1756): recibe `p_plan_name`, escribe `subscriptions.planName` y `balance_transactions.planName`.
  - `register_store` (L2144): inserta `subscriptions` con `PLAN_GRATUITO` y `planConfigId = 'plan_gratuito'`.
  - `enforce_product_limit` / funciones de límites de plan en `objetos-sql.md`: consultan `subscriptions.planConfigId` / `plans.productLimit`.
- **Backend (`server/`)**:
  - `server/modules/plans_billing/plansBillingService.ts` y `plansBillingRepo.ts`: leen/resuelven tanto `planConfigId` como `planName`.
  - `server/modules/admin_saas/adminSaasRepo.ts` (L95, 158, 287, 297), `storesRoutes.ts` (L159–173), `adminSaasSchemas.ts` (L47–48) y `adminSaasService.ts` (L430–454, 564–595): aún filtran y derivan métricas SaaS desde `sub.planName` en lugar de `sub.planConfig.planKey`.
- **Frontend (`src/`)**: `src/views/PlansView.tsx` (L432) y `src/views/HomeView.tsx` (L247) ya priorizan `planConfigId`.

#### 4. `stores.balance` vs libro mayor `balance_transactions`
- **Schema (`prisma/schema.prisma`)**: `Store.balance` (L59), `BalanceTransaction.amount` (L268), `bonusAmount` (L269), `status` (L270).
- **Objetos SQL (`docs/db/objetos-sql.md`)**:
  - `prevent_direct_store_balance_update` (L1941): trigger `BEFORE UPDATE ON stores` que bloquea cambios directos a `balance` si no provienen de función `SECURITY DEFINER` / servicio.
  - `pay_plan_with_balance` (L1756), `approve_recharge_transaction`, `admin_add_balance`, `register_store` (L2144): modifican `stores.balance` e insertan en `balance_transactions` (ojo: `register_store` acredita `welcomeBonusPEN` directamente en `stores.balance` sin movimiento de bono inicial en `balance_transactions`, lo cual explica parte o todo el drift en cuentas antiguas).
- **Backend & Frontend**: `server/modules/plans_billing/plansBillingService.ts`, `plansBillingRepo.ts` (L153), `src/views/admin/AdminRecargas.tsx` (L1–200), `src/views/PlansView.tsx`.

#### 5. `store_customers.ordersCount`, `totalSpent`, `lastOrderAt` vs `orders`
- **Schema (`prisma/schema.prisma`)**: `StoreCustomer.ordersCount` (L380), `totalSpent` (L381), `lastOrderAt` (L382).
- **Objetos SQL (`docs/db/objetos-sql.md`)**: `orders_sync_customer_stats` (L1705) y `recompute_store_customer_stats` (L2041) mantienen sincronizados estos agregados excluyendo `isTestOrder = true` y `status IN ('Cancelado', 'Rechazado')`.
- **Backend (`server/`)**: `server/modules/crm/crmService.ts` (L267–356) recalcula redundantemente los mismos agregados en memoria trayendo todos los `orders` de la tienda en Node.js.
- **Frontend (`src/`)**: `src/views/ContactsView.tsx` (L1–250) consume estos totales para tabla y KPIs de contactos.

#### 6. Duplicidad `chatbot_conversations` vs `store_customers` (`customerName`, `contactEmail`, `contactCountry`, `contactLanguage`, `unsubscribed`, `contactPermission`)
- **Schema (`prisma/schema.prisma`)**: `ChatbotConversation` (L948, 956–961) vs `StoreCustomer` (L364, 368, 372–375).
- **Objetos SQL (`docs/db/objetos-sql.md`)**: `sync_chatbot_conv_to_customer` (L2337) y `sync_store_customer_to_convs` (L2377) hacen sincronización bidireccional con guarda `pg_trigger_depth() > 1`.
- **Backend (`server/`)**: `server/modules/chatbot/inboxRoutes.ts` (L297–324) escribe en `chatbot_conversations` y dispara el trigger hacia `store_customers`; `server/modules/crm/crmService.ts` escribe en `store_customers`.
- **Frontend (`src/`)**: `src/views/ChatbotView.tsx` e inbox leen la ficha de conversación.

#### 7. `stores.email` vs `users.email` (y relación 1:1 `stores.userId` → `users.id`)
- **Schema (`prisma/schema.prisma`)**: `User.email` (L14), `Store.userId` (L33, `@@index([userId])`), `Store.email` (L41).
- **Objetos SQL (`docs/db/objetos-sql.md`)**: trigger `sync_auth_users_to_public_users` y `sync_store_email_on_account_email_change` mantienen `users.email` y `stores.email` alineados con `auth.users.email`.
- **Backend & Frontend**: `TuNegocioView.tsx`, `MiWebView.tsx`, `storeSettingsService.ts` editan `stores.email` como correo público de contacto de tienda.

#### 8. `Order.customerName`, `customerPhone`, `customerEmail`, `customerDocType`, `customerDocNumber` vs `Order.customerId` → `StoreCustomer`
- **Schema (`prisma/schema.prisma`)**: `Order` (L304–309).
- **Backend (`server/`)**: `server/modules/orders/ordersService.ts` (L136–280, 1403–1475) y `server/modules/chatbot/chatbotAiOrchestrator.ts` (L618) guardan snapshot en `Order` + enlazan `customerId`.
- **Frontend (`src/`)**: `src/views/orders/PedidosModule.tsx` y `ManualOrderModal.tsx` muestran/editan el snapshot del pedido.

#### 9. `Order.promotionName` vs `Order.promotionId` → `Promotion.name`
- **Schema (`prisma/schema.prisma`)**: `Order.promotionId` (L327), `Order.promotionName` (L328).
- **Backend (`server/`)**: `server/modules/orders/ordersService.ts` y `promotionsService.ts` guardan snapshot `promotionName` al crear pedido.

#### 10. `OrderItem.name`, `price`, `imageUrl` vs `productId` → `Product`
- **Schema (`prisma/schema.prisma`)**: `OrderItem` (L519–523).
- **Uso**: snapshot contable intencional por variaciones históricas de precio/nombre en `products`.

#### 11. `Order.shippingCarrier` vs `Order.deliveryMethod`
- **Schema (`prisma/schema.prisma`)**: `Order.deliveryMethod` (L311), `Order.shippingCarrier` (L312).
- **Backend & Frontend**: `ordersService.ts`, `PedidosModule.tsx`, `OrderTrackingView.tsx` usan `deliveryMethod` para la modalidad elegida (`Delivery`, `Retiro`, etc.) y `shippingCarrier` para el nombre de agencia/transportista cuando aplica.

#### 12. `Store.hasBusinessHours` vs `DaySchedule` / `TimeRange`
- **Schema (`prisma/schema.prisma`)**: `Store.hasBusinessHours` (L45), `DaySchedule` (L139–149), `TimeRange` (L152–161).
- **Backend & Frontend**: `storeSettingsService.ts` (L288–399), `MiWebView.tsx`, `TuNegocioView.tsx` / `SettingsView.tsx` activan/desactivan horarios con `hasBusinessHours`.

---

### Grupo 2: Redundancias de catálogo, pagos, envíos y multi-canal

#### 13. `Product.productType` (`String?`) vs `Product.isAvailable` + `hasStock` + `manageStock` + `isArchived` + `previousPrice`
- **Schema (`prisma/schema.prisma`)**: `Product` (L188–196).
- **Backend (`server/`)**: `server/modules/catalog/catalogService.ts` sincroniza y valida los flags.
- **Frontend (`src/`)**:
  - `src/types.ts` (L54, 79, 81, 83).
  - `src/views/ProductsView.tsx` (L1473–1476, 1699–1795, 1895–2004, 3385–3778, 4601–4708): mezcla `productType` (`Disponible:`, `Promocional:`, `A consultar:`, `Oculto:`, `Sin stock:`) con `manageStock`, `hasStock` y `isAvailable` en carga masiva CSV y tabla rápida.
  - `src/views/AddProductDrawer.tsx` (L88, 183–187, 417–557, 1204–1228, 1675–1692): calcula `hasStock` y `manageStock` con lógica condicional cruzada.
  - `src/views/MiWebView.tsx` (L372): filtra `!p.isArchived && p.productType !== 'Oculto:'`.
  - `src/views/CajaView.tsx` (L148–162, 1110, 1464): descarta `Oculto:`, `Sin stock:`, `A consultar:`; distingue producto (`manageStock`) de variante (`opt.hasStock`).
  - `src/App.tsx` (L1459–1487): actualiza `hasStock` en estado local tras venta.

#### 14. `ProductVariantOption.hasStock` vs `stockQuantity`
- **Schema (`prisma/schema.prisma`)**: `ProductVariantOption.hasStock` (L247), `stockQuantity` (L248).
- **Frontend & Backend**: `src/views/CajaView.tsx` (L159–162) y `AddProductDrawer.tsx` (L506, 1675–1692) interpretan `hasStock=false` o `stockQuantity=null` como ilimitado.

#### 15. `ShippingDeliveryType`: columnas de envío + retiro en la misma tabla
- **Schema (`prisma/schema.prisma`)**: `ShippingDeliveryType` (L1186–1225).
- **Backend & Frontend**: `server/modules/shipping_payments/shippingPaymentsService.ts`, `src/views/settings/EnviosYPlazosView.tsx` (L1–260, 1682–1754).

#### 16. `ShippingZone.regions` (`String[]`) vs `Order.shippingRegion` / `shippingCity` / `shippingDistrict`
- **Schema (`prisma/schema.prisma`)**: `ShippingZone.regions` (L1174), `Order` (L318–320).
- **Backend & Frontend**: `shippingPaymentsService.ts`, `EnviosYPlazosView.tsx`, `ordersService.ts`.

#### 17. `StorePaymentConfig.mercadoPagoConnected` / `mercadoPagoAccountLabel` (integración mock)
- **Schema (`prisma/schema.prisma`)**: `StorePaymentConfig` (L1269–1287).
- **Backend (`server/`)**: `server/modules/shipping_payments/shippingPaymentsService.ts` (L251+) solo lee/guarda el booleano y label.
- **Frontend (`src/`)**: `src/views/settings/MetodosDePagoView.tsx` (L248–281) simula la conexión OAuth con un timeout de 650ms y guarda `mercadoPagoAccountLabel` + `mercadoPagoConnectedAt`.

#### 18. `StorePaymentConfig` vs `StoreManualPaymentMethod` (`storeId` + `paymentConfigId` redundante)
- **Schema (`prisma/schema.prisma`)**: `StoreManualPaymentMethod` (L1290–1307) tiene ambos `storeId` (L1292) y `paymentConfigId` (L1293).
- **Backend**: `server/modules/shipping_payments/shippingPaymentsService.ts` y `shippingPaymentsRepo.ts`.

#### 19. `ChatbotConfig.isEnabled` + `sellerActive` + `planStatus` vs `ChatbotChannelConfig.isEnabled`
- **Schema (`prisma/schema.prisma`)**: `ChatbotConfig` (L830–835) y `ChatbotChannelConfig` (L855–867).
- **Backend (`server/`)**: `server/chatbot/chatbotRouter.ts`, `server/modules/chatbot/channelRoutes.ts` (L1–250).
- **Frontend (`src/`)**: `src/views/ChatbotView.tsx` (L928), `src/views/chatbot/WhatsAppChannelView.tsx` (L1–250).

#### 20. `ChatbotTag` + `ChatbotConversationTag` + `StoreCustomerTag`
- **Schema (`prisma/schema.prisma`)**: `ChatbotTag` (L886–900), `ChatbotConversationTag` (L903–915), `StoreCustomerTag` (L403–415).
- **Backend & Frontend**: `server/modules/chatbot/inboxRoutes.ts`, `server/modules/crm/crmService.ts`, `ContactsView.tsx`, `InboxFiltersBar.tsx`.

---

### Grupo 3: Modelado débil, tipos incorrectos, JSONs sin tipar y llaves blandas

#### 21. Fechas guardadas como `String` (`TEXT`) en vez de `DateTime` (`Timestamptz`)
- **Schema (`prisma/schema.prisma`)**:
  - `Subscription.planExpiryDate` (`String?`, L126) — 5/5 filas en `NULL` en BD viva.
  - `BalanceTransaction.approvedAt` (`String?`, L275) — mezcla ISO de 24 chars (6 filas) y `NOW()::text` de 29 chars (2 filas) escrito por RPCs (`approve_recharge_transaction`, `admin_add_balance`).
  - `Promotion.startDate` / `endDate` (`String?`, L1010–1011) — formato `YYYY-MM-DD` (10 chars).
  - `Store.lastPublishedAt` (`String`, L76) — mezcla texto humano español (`"19 nov, 01"`, `"18 nov, 08"`, 13 chars, 2 filas), `""` (2 filas) e ISO 24 chars (1 fila).
  - `StorePaymentConfig.mercadoPagoConnectedAt` (`String?`, L1275) — ISO 24 chars (2 filas) o `NULL` (3 filas).
  - `ChatbotAgentConfig.publishedAt` (`String?`, L1478) — texto humano español (`"18 nov, 16"`, 13 chars, 1 fila).
- **Uso en código**:
  - `src/views/settings/SellerPageHeader.tsx` (L22, 49, 153, 253), `SellerAgentSubViews.tsx` (L154, 219, 579, 617, 1926), `SellerRecordatoriosView.tsx` (L212, 562), `SellerOverviewView.tsx` (L175), `MetodosDePagoView.tsx` (L28, 214, 264, 276, 390), `EnviosYPlazosView.tsx` (L40, 1682, 1754), `TuNegocioView.tsx` (L33, 82, 107), `SettingsView.tsx` (L138, 221, 342–351, 561–957), `MiWebView.tsx` (L656), `App.tsx` (L2596).

#### 22. Campos numéricos/medidas guardados como `String`
- **Schema (`prisma/schema.prisma`)**:
  - `Product.weight`, `depth`, `height`, `width` (L197–200).
  - `ShippingDeliveryType.fixedCost`, `minCost`, `maxCost`, `freeShippingFrom`, `partialPaymentMin`, `pickupReadyValue` (L1193–1212).
- **Backend & Frontend**: `catalogService.ts`, `AddProductDrawer.tsx`, `shippingPaymentsService.ts`, `EnviosYPlazosView.tsx`.

#### 23. `Order.currency` y `Store.currency` como `String` libre + desconexión UI/Backend
- **Schema (`prisma/schema.prisma`)**: `Store.currency` (L77), `Order.currency` (L295).
- **Backend (`server/`)**:
  - `server/modules/reports/reportsService.ts` (L171), `reportsRepo.ts` (L78, 90), `shippingPaymentsService.ts` (L326), `plansBillingRepo.ts` (L153), `chatbotAiOrchestrator.ts` (L618, 725): leen `store.currency` o `order.currency`.
  - `server/modules/store_settings/storeSettingsService.ts` (L288–399): **no mapea ni actualiza `stores.currency`**.
  - `server/modules/orders/ordersService.ts` (L828, 1403) y `cajaService.ts` (L172): default `'PEN'`.
- **Frontend (`src/`)**:
  - `src/views/settings/BusinessConfigView.tsx` (L390–391) y `workspaceConfigService.ts` (L187, 688): guardan `currency: 'PEN - Sol Peruano'` solo en `localStorage`.
  - `src/services/storeService.ts` (L931+): no mapea `store.currency` al leer `StoreSettings`.
  - `src/views/CajaView.tsx` (L961) y `src/views/orders/ManualOrderModal.tsx` (L291): hardcodean `currency: 'PEN'`.

#### 24. `Store.category` (`String`) vs `BusinessCategory` (`business_categories`)
- **Schema (`prisma/schema.prisma`)**: `Store.category` (L37), `BusinessCategory` (L629–638).
- **Backend & Frontend**: `src/views/SignupView.tsx` (L45), `src/services/storeService.ts` (L3867), `server/modules/admin_saas/adminSaasRepo.ts` (L706–754), `server/modules/mi_web/miWebRepo.ts` (L109). No existe FK (`businessCategoryId`) entre `stores` y `business_categories`.

#### 25. `Store.webBuilderDraft` / `webBuilderPublished` y `ChatbotAgentConfig.draftJson` / `publishedJson` (`Json`)
- **Schema (`prisma/schema.prisma`)**: `Store.webBuilderDraft` (L78), `webBuilderPublished` (L79); `ChatbotAgentConfig.draftJson` (L1476), `publishedJson` (L1477), `ChatbotAgentConfigVersion.snapshotJson` (L1490).
- **Backend & Frontend**: `MiWebView.tsx` (L189–656), `server/modules/mi_web/miWebService.ts`, `server/modules/chatbot/agentConfigRoutes.ts`, `ExtraChannelsAndCatalogView.tsx` (L177, 191–204: guarda base64 `dataUrl` dentro de `draftJson` y URLs ficticias `https://cdn.lidini.com/...`).

#### 26. `Promotion`: `type`/`scope` `String` sin enum + incompatibilidad con evaluador real
- **Schema (`prisma/schema.prisma`)**: `Promotion.type` (L998), `discountMode` (L999), `scope` (L1006), `tagFilterMode` (L1007).
- **Backend (`server/`)**:
  - `server/modules/promotions/promotionsService.ts` (L221, 240): `evaluatePromotionForOrder` evalúa `promo.type === '2x1'` y `'regalo'`, valores que **no coinciden** con los tipos guardados por la UI (`'por_cantidad'`, `'regalo_compra'`, `'pack'`).
  - `server/modules/promotions/promotionsRepo.ts` (L12–64, 240–346): normaliza `PromotionProduct` y `PromotionCategory`.
- **Frontend (`src/`)**: `src/views/PromotionsView.tsx` (L114–120) crea `'descuento' | 'por_cantidad' | 'regalo_compra' | 'pack' | 'envio_gratis'`.

#### 27. Llaves blandas sin FK real (`StockMovement.variantOptionId` / `orderId`, `ProductPriceHistory.variantOptionId`, `PromotionHistory.targetPromotionId`, `AiActionLog.userId` / `conversationId`)
- **Schema (`prisma/schema.prisma`)**:
  - `PromotionHistory.targetPromotionId` (L1064, sin FK — necesario si se desea preservar historial tras `DELETE` de promoción, hoy hay 2 filas de historial tras borrado).
  - `ProductPriceHistory.variantOptionId` (L1506, sin FK).
  - `StockMovement.variantOptionId` (L1528) y `orderId` (L1529, sin FK).
  - `AiActionLog.userId` (L1551) y `conversationId` (L1554, sin FK).

#### 28. Índices de unicidad faltantes (`SKU` / `barcode` por tienda; `store_customers.phone` normalizado)
- **Schema (`prisma/schema.prisma`)**:
  - `Product`: `@@index([storeId, barcode])` (L219), `@@index([storeId, sku])` (L220) — no son `UNIQUE`.
  - `ProductVariantOption`: `@@index([sku])` (L257), `@@index([barcode])` (L258).
  - `StoreCustomer`: `@@index([storeId, phone])` (L396) — permite duplicados o teléfonos vacíos (`phone = ''`, 2 filas en BD viva).

---

### Grupo 4: Fases previas y arquitectura (ítems 29–32)

#### 29. Flags de UI dentro de `ChatbotConfig` (`showCampaignsModule`, `showMiWebModule`)
- **Schema (`prisma/schema.prisma`)**: `ChatbotConfig.showCampaignsModule` (L845), `showMiWebModule` (L846).
- **Frontend (`src/`)**: `src/App.tsx` (L204–205, 433–434, 485–486), `src/components/Header.tsx` (L465–500, 1075–1607, 2689–4453), `src/routing/dashboardRoutes.ts` (L892–895).

#### 30. `Store.isDisabled` / `disabledReason` / `deletedAt` (baja lógica vs suspensión admin vs pausa de dueño)
- **Schema (`prisma/schema.prisma`)**: `Store.isDisabled` (L65), `deletedAt` (L69), `disabledReason` (L70).
- **Backend (`server/`)**:
  - `server/modules/admin_saas/adminSaasRepo.ts` (L82, 90–91, 109, 135–138, 152–153, 309–317, 348–350, 811).
  - `server/modules/admin_saas/index.ts` (L172–173) y `adminSaasService.ts` (L369–404, 592–609): diferencian pausa del dueño de suspensión admin inspeccionando el string `disabledReason !== 'pausada por el dueño'`.

#### 31. `SaasSetting` y `PlanConfig`: límites y bonos en JSON/columnas sueltas + hardcoded fallbacks
- **Schema (`prisma/schema.prisma`)**: `PlanConfig` (L604–626), `SaasSetting` (L641–660).
- **Objetos SQL (`docs/db/objetos-sql.md`)**: `register_store` (L2144) lee `welcomeBonusPEN` de `saas_settings`.
- **Backend (`server/`)**: `server/modules/admin_saas/adminSaasService.ts` (L90, 122, 195).

#### 32. `NewsItem.targetAudience` (`NewsTargetAudience`) vs planes dinámicos (`PlanConfig`) y `storeId`
- **Schema (`prisma/schema.prisma`)**: `NewsItem.targetAudience` (L591), `NewsItem.storeId` (L593), enum `NewsTargetAudience` (`todos | inicial | comercial | premium`, L688–693).
- **Backend & Frontend**: `server/modules/admin_saas/adminSaasService.ts` (L279–338), `adminSaasRepo.ts` (L678), `src/services/adminService.ts` (L96, 1068–1193).

---

## Parte II — Objetos en Supabase con drift frente a `schema.prisma` y migraciones pendientes

| Objeto en BD Supabase viva | Filas en BD | Estado en `schema.prisma` | Migraciones pendientes involucradas | Referencias en `src/` y `server/` |
|---|---|---|---|---|
| Tabla `chatbot_templates` | **5** | Ausente | `20261213000000_cleanup_*` (L5) y `20261213000000_drop_*` (L5) hacen `DROP TABLE` | **0 referencias** en `src/`, `server/`, `prisma/seed.ts` |
| Tabla `store_shipping_integrations` | **1** | Ausente | `20261213000000_cleanup_*` (L4) y `20261213000000_drop_*` (L6) hacen `DROP TABLE` | **0 referencias** en `src/`, `server/`, `prisma/seed.ts` |
| Columnas `chatbot_conversations.adSource` / `adTitle` | **1** fila con dato | Ausentes | `20261214000000_drop_meta_ads_attribution` (L4–6) hace `DROP COLUMN` | **0 referencias** en `src/`, `server/`, `prisma/seed.ts` |
| Enum `ChatbotChannel` (`instagram`, `messenger`, `tiktok`, `telegram`, `webchat`) | 1 conv, 3 clientes, 15 `chatbot_channel_configs` | Solo `whatsapp` | `20261213000000_*` convierten todo a `whatsapp` | **Aún activos en UI**: `src/views/chatbot/InboxFiltersBar.tsx` (L495–523), `src/views/IntegrationsView.tsx` (L69–137), `src/views/MiWebView.tsx` (L270, 709–713, 2279–2425) |
| Enum `ShippingDeliveryTemplate` (`shalom`) | 0 `shipping_delivery_types`; **5 `campaigns`** con `triggerKey='shalom_tracking'` | Sin `shalom` | `20261213000000_*` eliminan campañas `shalom_tracking` y recrean enum (con default contradictorio: `'personalizado'` vs `'motorizado'`) | **0 referencias** a `shalom` en `src/`, `server/`, `prisma/seed.ts` |
| Tabla `chatbot_payment_requests` | **2** | Presente (L918–939) | N/A | **0 rutas API y 0 vistas UI propias**; solo limpieza en cascada en `server/modules/admin_saas/adminSaasRepo.ts` (L329, 386, 424, 516, 550) |
| Enums legacy (`CouponType`, `OrderFieldType`, `PaymentAdjustmentOption`, `PaymentAdjustmentUnit`) + esquema `archivo_20261112` | Tablas archivadas | Ausentes | Historial `20261112` / `20261208` | **0 referencias** en código aplicativo |

---

## Parte III — Configuraciones de la nueva interfaz aún sin tabla en BD (`localStorage`)

- **`src/services/workspaceConfigService.ts` (L917–925)**: excluye `'business'`, `'integrations'`, `'metrics'` y `'simulator'` de `BACKEND_SYNC_SECTIONS`.
- **`src/views/settings/BusinessConfigView.tsx` (L1–420)**:
  - Tab 1 (`currency`): escribe en `localStorage`, nunca llama a `storeSettingsService` ni actualiza `stores.currency`.
  - Tabs 2–7 (`members`, `pendingInvites`, `modules` mayoristas/asesores, `mayaNumbers`, alertas email, `billingCards`, `apiKeys`): persistencia exclusiva en navegador.
- **`src/views/IntegrationsView.tsx` (L1–250)**: estados de conexión para `claude_mcp`, `chatgpt_mcp`, `shopify`, `woocommerce` y canales sociales guardados solo en `localStorage`.
- **`src/views/ReportsView.tsx` (L1–250)**: paneles personalizados de métricas (`metrics`) guardados solo en `localStorage`.
- **`src/views/chatbot/ExtraChannelsAndCatalogView.tsx` (L177, 191–204)**: simula URLs CDN (`https://cdn.lidini.com/...`) para PDFs e incrusta imágenes base64 en `ChatbotAgentConfig.draftJson` en lugar de usar `/api/r2/upload`.
