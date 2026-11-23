# Mercado Pago — Handoff Técnico y Estado de Implementación (Lidini / Perú)

Documento de traspaso con el estado exacto de la integración multi-tienda de Mercado Pago (Checkout Pro + **API de Orders `/v1/orders`**, moneda `PEN`) para que cualquier ingeniero o sesión pueda continuar de inmediato desde el punto actual.

---

## 1. Estado Actual por Fases y Bloques

- **Fases 1 y 2 — OAuth por tienda**: ✅ **COMPLETADO**
  - Cada tienda conecta su propia cuenta de Mercado Pago (permisos: lectura, escritura y acceso offline, sin PKCE).
  - Tokens cifrados con AES-256-GCM en `public.store_mercadopago_credentials`.
  - No se usa Public Key en cliente; toda operación hacia Mercado Pago ocurre en servidor vía `getStoreAccessToken`.
- **Fase 3 — Cobro con API de Orders (`POST https://api.mercadopago.com/v1/orders`)**:
  - **Bloque 1 (Tabla `order_online_payments` + RLS + Migración + Borrado permanente)**: ✅ **COMPLETADO Y APLICADO EN BD**
  - **Bloque 2 (Endpoint autenticado para crear link de pago `/v1/orders`)**: ✅ **COMPLETADO Y VERIFICADO**
  - **Bloque 3 (Webhook `POST /api/webhooks/mercadopago` + firma HMAC + conciliación de pedido)**: ✅ **COMPLETADO Y VERIFICADO**
  - **Bloque 4 (Tool del Agente IA `payments_send_order_payment_link` con `confirmationStore`)**: ✅ **COMPLETADO Y VERIFICADO**
  - **Bloque 5 (Job diario `refreshExpiringTokens` + monitor en arranque con lock multi-instancia)**: ✅ **COMPLETADO Y VERIFICADO**
  - **Bloque 6 (Frontend UI en Métodos de pago y Detalle del pedido + Checklist de pruebas manuales)**: ⏳ **PENDIENTE** (ver Sección 6).

---

## 2. Arquitectura, Decisiones y Contratos Críticos

1. **API utilizada**: **Orders API v1** (`POST https://api.mercadopago.com/v1/orders` y `GET https://api.mercadopago.com/v1/orders/{id}`), **NO** Checkout Preferences (`/checkout/preferences`).
   - Cuerpo de creación: `type: "online"`, `processing_mode: "manual"`, `total_amount` (string decimal exacto igual a suma de `unit_price * quantity`), `items`, `payer`, moneda implícita por cuenta `MPE` (`PEN`), `back_urls`, `notification_url`, header `X-Idempotency-Key` (UUID persistido en BD).
   - El monto se calcula exclusivamente desde el pedido en Postgres, nunca desde el request del cliente.
2. **`external_reference` compacto**:
   - La Orders API restringe `external_reference` a máximo 64 caracteres `[a-zA-Z0-9_-]`.
   - Se codifica de forma reversible como `u1_<22-char base64url storeId>_<22-char base64url orderId>` (48 chars) mediante `encodeMpExternalReference` y `decodeMpExternalReference` en `server/modules/shipping_payments/mercadoPagoOrdersService.ts`.
3. **Comisión de plataforma**:
   - **No implementada**; controlada detrás de `MP_PLATFORM_FEE_PERCENT` (valor por defecto/actual `0`, no enviar comisión hasta confirmar soporte Marketplace/OAuth Perú en Orders v1).
4. **Base de datos y RLS**:
   - Tablas: `store_mercadopago_credentials`, `mercadopago_oauth_states`, `order_online_payments`.
   - Ambas tablas sensibles tienen **RLS activado** sin políticas públicas y `REVOKE ALL ON TABLE ... FROM PUBLIC, anon, authenticated` (solo accesibles desde backend con rol privilegiado de Postgres/Prisma).
   - En `adminSaasRepo.ts` (`deleteStorePermanently`), la limpieza explícita de `order_online_payments` y `store_mercadopago_credentials` ya está integrada.
5. **Seguridad del Webhook (`POST /api/webhooks/mercadopago`)**:
   - Montado en `server.ts` **antes** del `express.json({ limit: '50mb' })` global, con parser propio `express.json({ limit: '1mb' })`.
   - Exento del middleware global de sesión en `server/modules/auth/authService.ts` (`createApiAuthContextMiddleware`, excepción `p === '/webhooks/mercadopago'`).
   - Verifica firma HMAC-SHA256 en header `x-signature` (`ts=...,v1=...`) con `MP_WEBHOOK_SECRET` + `x-request-id` + `data.id` (probando `data.id` exacto y `data.id.toLowerCase()` porque MP puede normalizar IDs alfanuméricos a minúsculas al firmar). Firma inválida/ausente responde `401` sin efectos.
   - Nunca confía en el payload del webhook para aprobar pagos: consulta `GET /v1/orders/{id}` usando `getStoreAccessToken` de la tienda identificada por `external_reference` + BD, valida coincidencia de `external_reference`, moneda `PEN` y monto antes de actualizar `order_online_payments` y `orders` dentro de `prisma.$transaction` con `SELECT ... FOR UPDATE`.
   - Respeta `StorePaymentConfig.paymentTiming` (`al_confirmar`, `antes_enviar`, `contraentrega`) y emite evento `order.status_changed` + notificación WhatsApp cuando corresponde.
6. **Agente IA (`payments_send_order_payment_link`)**:
   - Registrado en `shippingPaymentsModule` con permisos `['payments:write', 'orders:read', 'chatbot:write']`, `isMutating: true`, `requiresConfirmation: true`.
   - Bloqueado para el bot de ventas al público en `server/agent/promptGuard.ts`; reservado solo al dueño/admin autenticado pasando obligatoriamente por `confirmationStore.ts` (incluso si se intenta pasar `dryRun: true` — endurecido en `server/agent/toolBridge.ts`).
7. **Job diario de renovación de tokens (`refreshExpiringTokens`)**:
   - Ventana proactiva de **14 días** (`MP_PROACTIVE_REFRESH_LEEWAY_MS`, acorde a tokens MP de ~6 meses).
   - Protección multi-instancia compatible con Supabase PgBouncer Transaction Pooler: además de single-flight en memoria (`dailyRefreshInFlight` e `inFlightRefreshByStore`), realiza reclamo atómico por fila con `prisma.storeMercadoPagoCredential.updateMany` (cooldown de 12h en `lastRefreshedAt` y lease de 2 min en `updatedAt`).
   - Ejecución programada al arrancar el servidor (`startMercadoPagoTokenRefreshMonitor` en `server.ts`) cada 24 horas con jitter inicial de 30–60 s.

---

## 3. Mapa de Archivos Relevantes

### Base de datos y scripts
- `prisma/schema.prisma`: modelos `StoreMercadoPagoCredential`, `MercadoPagoOAuthState`, `OrderOnlinePayment` y enum `OnlinePaymentStatus`.
- `prisma/migrations/20261123000000_mercadopago_oauth/migration.sql` + `scripts/apply_mercadopago_oauth_migration.ts` (ya aplicada en BD).
- `prisma/migrations/20261124000000_order_online_payments/migration.sql` + `scripts/apply_order_online_payments_migration.ts` (ya aplicada en BD).
- `prisma/tests/rls_security_test.sql` y `prisma/tests/tenant_isolation_test.sql` (incluyen `order_online_payments`).
- `scripts/test_module_contracts.ts`: cubre contratos de módulo, permisos, `promptGuard` y flujo `confirmationStore` de `payments_send_order_payment_link`.

### Backend (`server/`)
- `server.ts`: montaje temprano de `POST /api/webhooks/mercadopago` (`limit: '1mb'`), montaje de `createShippingPaymentsRouter` y arranque de `startMercadoPagoTokenRefreshMonitor`.
- `server/modules/auth/authService.ts`: exención de auth para `/webhooks/mercadopago`.
- `server/modules/admin_saas/adminSaasRepo.ts`: borrado permanente incluye `orderOnlinePayment` y credenciales MP.
- `server/modules/shipping_payments/mercadoPagoCrypto.ts`: cifrado AES-256-GCM y estados OAuth.
- `server/modules/shipping_payments/mercadoPagoService.ts`: OAuth start/callback/disconnect/status, `getStoreAccessToken`, `refreshExpiringTokens`, `startMercadoPagoTokenRefreshMonitor`.
- `server/modules/shipping_payments/mercadoPagoOrdersService.ts`: `createMercadoPagoOrderPaymentLink`, `encodeMpExternalReference`, `decodeMpExternalReference`.
- `server/modules/shipping_payments/mercadoPagoWebhookService.ts`: `verifyMercadoPagoWebhookSignature`, `processMercadoPagoOrderWebhook`, `createMercadoPagoWebhookHandler`.
- `server/modules/shipping_payments/mercadoPagoAgentToolService.ts`: `sendOrderPaymentLinkViaChatbotForAgent`.
- `server/modules/shipping_payments/shippingPaymentsRepo.ts`: consultas de pedido para link y agente (`findOrderForOnlinePaymentLink`, `findOrderForAgentPaymentLink`).
- `server/modules/shipping_payments/shippingPaymentsSchemas.ts`: esquemas Zod de endpoints y tool del agente.
- `server/modules/shipping_payments/shippingPaymentsRouter.ts`: rutas REST `/api/payments/mercadopago/*`.
- `server/modules/shipping_payments/index.ts`: exports del módulo y definición de `shippingPaymentsModule`.
- `server/agent/confirmationStore.ts`, `server/agent/toolBridge.ts`, `server/agent/promptGuard.ts`, `server/agent/agentService.ts`: registro, guardas y preview de confirmación para `payments_send_order_payment_link`.

### Endpoints implementados
- `GET  /api/payments/mercadopago/status?storeSlug=...` (autenticado dueño/admin)
- `POST /api/payments/mercadopago/oauth/start` (autenticado dueño/admin)
- `GET  /api/payments/mercadopago/oauth/callback` (callback OAuth público validado por state firmado)
- `POST /api/payments/mercadopago/disconnect` (autenticado dueño/admin)
- `POST /api/payments/mercadopago/payment-link` (autenticado dueño/admin; body: `{ orderId, storeSlug? }`)
- `POST /api/webhooks/mercadopago` (público firmado con `x-signature`)

---

## 4. Variables de Entorno Necesarias (solo nombres, nunca commitear valores)

- `MP_CLIENT_ID`: ID de la aplicación en Mercado Pago Developers.
- `MP_CLIENT_SECRET`: Client Secret OAuth de la aplicación MP.
- `MP_TOKEN_ENCRYPTION_KEY`: Clave maestra (64 hex chars / base64 32 bytes o secreto largo) para AES-256-GCM de tokens MP en BD.
- `MP_WEBHOOK_SECRET`: **"Firma secreta"** generada al guardar la URL del webhook en el panel de Mercado Pago.
- `MP_PLATFORM_FEE_PERCENT`: Mantener en `0` (comisión desactivada).
- `WEBHOOK_BASE_URL` / `APP_URL`: URL HTTPS base pública de **este servidor backend/admin** (usada para `notification_url` y callback OAuth).
- `PUBLIC_APP_URL`: URL HTTPS del storefront público donde el cliente ve el seguimiento de su pedido (`back_urls` de retorno tras pagar).

---

## 5. Configuración en el Panel de Mercado Pago (Webhooks)

- **URL de producción en Webhooks**:
  Debe apuntar al **dominio donde corre este servidor Express (administración / backend API)** + `/api/webhooks/mercadopago`, por ejemplo:
  `https://<DOMINIO-DEL-BACKEND-ADMIN>/api/webhooks/mercadopago`
  *(Nota: el dominio de tiendas públicas solo serviría si hace reverse-proxy de `/api/*` hacia este servidor; de lo contrario devolvería 404. Los webhooks siempre deben llegar directo al backend que expone `/api/webhooks/mercadopago`).*
- **Eventos a marcar**:
  - En **"Otros eventos"**: marcar **`Order (Mercado Pago)`** *(obligatorio; la Orders API `/v1/orders` notifica por el tópico `order`)*.
  - En **"Eventos recomendados para integraciones con Checkout Pro"**:
    - `Pagos (legacy)` y `Pedidos comerciales` **no son necesarios** para `/v1/orders`.
    - `Vinculación de aplicaciones` *(opcional; actualmente el webhook responde `200 ignored: unsupported_topic` — ver mejora opcional abajo).*
- Al guardar, copiar la **"Firma secreta"** en `MP_WEBHOOK_SECRET`.

---

## 6. Qué Falta por Hacer (Siguiente Bloque)

### A. Bloque 6 — UI en Frontend y Checklist de Pruebas Manuales (Obligatorio)
Archivos frontend principales detectados:
- `src/views/settings/MetodosDePagoView.tsx` (gestión de métodos de pago y conexión OAuth de Mercado Pago).
- `src/views/orders/OrderDetailModal.tsx` (detalle completo del pedido donde opera el vendedor).
- `src/views/orders/PedidosModule.tsx` y `src/types.ts` / `src/services/storeService.ts` (o servicio cliente equivalente).
- Revisar también serialización de pedidos en `server/modules/orders/ordersRepo.ts` y `ordersService.ts`: incluir el último registro / historial resumido de `order_online_payments` (SOLO campos seguros: `id`, `mpOrderId`, `checkoutUrl`, `status`, `statusDetail`, `amount`, `paidAt`, `updatedAt`; **NUNCA** `idempotencyKey`, tokens ni datos internos) para que el detalle del pedido muestre el estado actualizado al abrirse o refrescarse tras un webhook.

Requisitos funcionales del Bloque 6:
1. En **Detalle del pedido** (`OrderDetailModal.tsx`) y en **Métodos de pago** (`MetodosDePagoView.tsx`):
   - Botón **"Generar link de pago"** que invoque `POST /api/payments/mercadopago/payment-link` con `{ orderId, storeSlug }` (y en `MetodosDePagoView.tsx` ofrecer acción/selector rápido de pedido pendiente o acceso coherente si aplica a esa vista, además de verificar estado MP conectado).
   - Mostrar estado visual del pago online (`pending`, `approved`, `rejected`, `expired`, `refunded`, `cancelled`) y fecha de cobro si aplica.
   - Botón para **copiar link** al portapapeles y opción rápida para **enviar/compartir por WhatsApp** al cliente.
   - Manejo claro de errores (si MP no está conectado, pedido ya pagado o token expirado que requiere reconexión).
2. Verificación final antes de entregar:
   - `npx prisma generate`
   - `npm run lint` (`tsc --noEmit`)
   - `npm run test:contracts`
   - Compilación completa del applet / `npm run build`
   - Reinicio del servidor si hubo cambios en backend.
3. Entregar al usuario **checklist completo de pruebas manuales end-to-end** (OAuth, generación de link, pago sandbox/real, llegada de webhook con firma, confirmación por agente IA, copiado y envío desde UI).

### B. Mejora Opcional Pendiente de Confirmación
- Soportar el tópico `Vinculación de aplicaciones` (`mp-connect` / `application.deauthorized`) en `mercadoPagoWebhookService.ts` para marcar automáticamente la credencial de la tienda como `revoked` si un vendedor desvincula la app directamente desde su cuenta de Mercado Pago (sin esperar al siguiente refresh o intento de cobro).
