# Base de Datos y Esquema Prisma (`prisma/schema.prisma`)

La base de datos utiliza **PostgreSQL** (Supabase) gestionada con **Prisma ORM** (`prisma/schema.prisma`), sin historial de migraciones legacy: el esquema se sincroniza directamente mediante `npx prisma db push` y se inicializa con `npx prisma db seed`.

---

## 1. Arquitectura Multi-Tenant

La entidad raíz de aislamiento es **`Store`** (`stores`). Prácticamente todos los modelos operativos pertenecen a un tenant mediante `storeId` con relaciones `onDelete: Cascade`:

- **Globales de plataforma:** `User`, `PlanConfig` (`plans`), `BusinessCategory`, `SaasSetting`, `NewsItem`, `AdminAuditLog`, `PushVapidConfig`, `Feedback`.
- **Núcleo de tienda y equipo:** `Store`, `StoreMember`, `StoreInvite`, `StoreDomain`, `StoreApiKey`, `UserOnboardingProfile`, `PushSubscription`.
- **Catálogo e inventario:** `Category`, `Product`, `ProductVariant`, `ProductVariantOption`, `ProductWholesaleTier`, `ProductPriceHistory`, `StockMovement`.
- **Promociones:** `Promotion`, `PromotionProduct`, `PromotionCategory`, `PromotionHistory`.
- **Pedidos y pagos:** `Order`, `OrderItem`, `OrderHistory`, `OrderOnlinePayment`, `StorePaymentConfig`, `StoreManualPaymentMethod`, `StoreMercadoPagoCredential`, `MercadoPagoOAuthState`.
- **Envíos y horarios:** `DaySchedule`, `TimeRange`, `ShippingZone`, `ShippingDeliveryType`, `ShippingPickupDaySchedule`, `ShippingPickupTimeSlot`, `ShippingSchedulePromise`, `StoreShippingIntegration`.
- **Planes, suscripciones y saldo:** `Subscription`, `BalanceTransaction`, `StoreBillingCard`.
- **CRM y campañas:** `StoreCustomer`, `StoreCustomerEvent`, `StoreCustomerTag`, `ContactCustomField`, `StoreCustomerFieldValue`, `ContactSegment`, `ContactSegmentGroup`, `ContactSegmentCondition`, `Campaign`, `CampaignRecipient`, `CampaignTemplate`, `CampaignTemplateVariable`, `CampaignTemplateButton`, `CampaignCustomColumn`.
- **Chatbot, flujos y agente IA:** `ChatbotConfig`, `ChatbotChannelConfig`, `ChatbotAgentConfig`, `ChatbotAgentConfigVersion`, `ChatbotConversation`, `ChatbotMessage`, `ChatbotTag`, `ChatbotConversationTag`, `ChatbotPauseRule`, `ChatbotTemplate`, `ChatbotPaymentRequest`, `AgentFlowNode`, `AgentFlowEdge`, `AgentFlowDataSlot`, `AgentFlowAutoRule`, `AgentFlowMediaItem`, `AgentCheckoutVariation`, `AgentCheckoutVariationDelivery`, `AgentCopilotSession`, `AgentCopilotMessage`, `AiActionLog`, `StoreMayaNumber`.
- **Storefront Headless y OAuth MCP:** `CustomerAccount`, `CustomerAddress`, `CustomerSession`, `CustomerOtpChallenge`, `CustomerOAuthCode`, `McpOAuthClient`, `McpOAuthAuthorizationCode`, `McpOAuthToken`, `StoreVisit`, `StoreIntegration`.

En total, `prisma/schema.prisma` define **78 modelos** y **35 enums**.

---

## 2. Seed Oficial (`prisma/seed.ts`)

El seed actual es idempotente (`upsert`) y carga **únicamente los 4 planes oficiales** en `plans` (sin usuarios, tiendas ni datos de prueba):

| ID | `planKey` | Nombre | Límite productos | Límite tiendas | Dominios propios | Mensual (PEN) |
| --- | --- | --- | --- | --- | --- | --- |
| `plan_gratuito` | `gratuito` | `PLAN GRATUITO` | 10 | 1 | 0 | S/ 0 |
| `plan_inicial` | `inicial` | `PLAN INICIAL` | 50 | 1 | 0 | S/ 15 |
| `plan_comercial` | `comercial` | `PLAN COMERCIAL` | 100 | 3 | 1 | S/ 29 |
| `plan_premium` | `premium` | `PLAN PREMIUM` | Ilimitado | Ilimitado | 3 | S/ 49 |

---

## 3. Comandos Habituales de Prisma

```bash
# Sincronizar cambios de prisma/schema.prisma con la BD de desarrollo
npx prisma db push

# Regenerar el cliente TypeScript tras cambiar schema.prisma
npx prisma generate

# Ejecutar el seed de planes base
npx prisma db seed

# Resetear por completo la BD de desarrollo y recargar planes (DESTRUCTIVO)
npx prisma db push --force-reset && npx prisma db seed

# Comparar esquema local vs BD sin aplicar cambios
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
```

---

## 4. Utilidades SQL en `prisma/`

- `prisma/promote_superadmin.sql`: plantilla SQL para asignar rol `superadmin` a una cuenta existente.
- `prisma/tests/rls_security_test.sql` y `prisma/tests/tenant_isolation_test.sql`: suites SQL de verificación de aislamiento multi-tenant y políticas RLS cuando se desplieguen en Supabase.
