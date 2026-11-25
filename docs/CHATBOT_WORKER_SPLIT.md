# Separación del Chatbot (Webhook de WhatsApp + `aiEngine`) en un proceso Worker independiente

Este documento detalla lo que ya quedó listo en la base horizontal (`server/core/distributedStore.ts`, `REDIS_URL`, PgBouncer) y qué piezas quedan por extraer para ejecutar el runtime de WhatsApp / IA en un servicio separado del API principal del panel (`server.ts`).

---

## 1. Arquitectura objetivo

```
Panel Web (SPA) ──HTTP/SSE──▶ [ API Web N instancias ] ◀──Redis Pub/Sub──▶ [ Chatbot Worker(s) ]
                                        │                                           ▲
                                        ▼                                           │
                              PostgreSQL (PgBouncer) ◀────────────────────── Evolution Go Webhook
```

- **Proceso API (`server.ts`)**: Sirve la SPA, endpoints CRUD del panel (`/api/store/*`, `/api/products*`, `/api/orders*`), autenticación y conexiones SSE (`/api/chatbot/events`).
- **Proceso Worker (`worker-chatbot.ts`)**: Recibe `POST /api/chatbot/webhook` y `/api/chatbot/webhook/:storeId` (o consume jobs de una cola Redis), ejecuta `aiEngine`, `aiProvider`, `evolutionClient`, los timers de debounce/retención y el monitor de salud (`startChatbotHealthMonitor`).

---

## 2. Lo que ya está preparado

1. **Capa distribuida en `server/core/distributedStore.ts`**:
   - `distributedPubSub` con Redis (`REDIS_URL`): los eventos SSE (`chatbotRealtime.ts` canal `lidini:sse:events`) y las invalidaciones de caché (`storeSettingsService.ts` canal `lidini:store-cache:invalidate`) ya se replican entre múltiples procesos.
   - `createDistributedCache` y `createDistributedRateLimiter`: soportan estado compartido en Redis.
2. **Aislamiento de pool PostgreSQL**:
   - `normalizeDatabaseUrlForPool` en `server.ts` asegura `connection_limit` y `pool_timeout` sobre PgBouncer.

---

## 3. Qué falta para completar la separación

### A. Externalizar estado en memoria de `server/modules/chatbot/chatbotRuntime.ts`
Actualmente existen mapas y timers locales que solo viven dentro del proceso Node actual:
- **`pendingDebounceTimers` / colas de mensajes entrantes**: reemplazar `setTimeout` local por una cola persistente en Redis (**BullMQ** o **Redis Streams** con `delay` por `conversationId`). Si un worker se reinicia o hay 2 réplicas recibiendo ráfagas del mismo cliente, la cola garantiza acumulación y ejecución única sin perder mensajes ni responder duplicado.
- **Deduplicación de webhooks (`MEDIA_DEDUP_WINDOW_MS`, `STICKER_DEDUP_WINDOW_MS`, `FALLBACK_MEDIA_DEDUP_WINDOW_MS`) y cooldowns (`RETENTION_TRIGGER_COOLDOWN_MS`, `QR_RENEW_COOLDOWN_MS`)**: migrar de `Map` en memoria a `createDistributedCache` o `SET key 1 PX ttl NX` en Redis para evitar doble procesamiento cuando Evolution reintenta webhooks.
- **`typingConversationIds`**: almacenar el estado transitorio `typing:<conversationId>` en Redis con TTL corto (~15 s) para que cualquier instancia API pueda responder `GET /api/chatbot/status` con indicadores precisos.
- **`rateLimit` por usuario (`MAX_MESSAGES_PER_MINUTE`)**: cambiar contadores en memoria por `createDistributedRateLimiter`.
- **Contexto de tienda (`server/chatbot/storeContext.ts`) y configuración de agente (`getCachedAgentConfigFast`)**: suscribirse a `lidini:store-cache:invalidate` (ya emitido desde `storeSettingsService.ts`) dentro del Worker para limpiar sus cachés locales al instante cuando el dueño guarda ajustes o productos en el API principal.

### B. Cola de trabajos y HTTP del webhook
1. Crear `worker-chatbot.ts` con un servidor HTTP mínimo exclusivamente para:
   - `POST /api/chatbot/webhook` y `/api/chatbot/webhook/:storeId` (límite `30mb`).
   - `GET /healthz` para readiness/liveness del orquestador.
2. En el webhook handler (`server/modules/chatbot/webhookHandler.ts`), responder `200 OK` inmediatamente tras validar firma/instancia y encolar el payload en BullMQ (`chatbot:incoming`), evitando timeouts de Evolution Go cuando `aiEngine` o la descarga de media tarda varios segundos.
3. Si el panel (`API`) necesita cancelar debounces o desconectar SSE al desactivar `sellerActive` (`chatbotModule`), emitir un comando vía `distributedPubSub` (ej. canal `lidini:chatbot:control`) en lugar de llamar directamente a `cancelAllChatbotDebounceForStore` en el mismo proceso.

### C. Tareas programadas / Singleton Workers
- **`startChatbotHealthMonitor` (`server/modules/chatbot/chatbotRuntime.ts`)**, **`startMercadoPagoTokenRefreshMonitor`** y **campañas/recordatorios de retención**: deben correr **en una sola réplica** o protegidos con un lock distribuido en Redis (`SET lock:chatbot-health <instanceId> NX PX 55000`) para no disparar alertas o refreshes duplicados al escalar a N workers.
- En el proceso `server.ts` (API), agregar una variable de entorno `ENABLE_CHATBOT_WORKER=true|false`: cuando sea `false`, el API sigue montando `/api/chatbot/events` (SSE) y las rutas CRUD de inbox/config, pero **no** monta el webhook ni inicia `startChatbotHealthMonitor`.

### D. Notificaciones de pedidos hacia WhatsApp (`notifyOrderStatusChangeToWhatsapp`)
- Hoy `ordersRouter.ts` y `createMercadoPagoWebhookHandler` invocan directamente `chatbotModule.notifyOrderStatusChangeToWhatsapp(orderId, newStatus)` en memoria.
- Al separar procesos, sustituir esa llamada directa por la publicación de un job/evento en Redis (`chatbot:outbound-order-status`) consumido por el Worker.

### E. Base de datos, secretos y despliegue
1. **Particionado de conexiones PgBouncer**: asignar por ejemplo `DB_CONNECTION_LIMIT=8` para cada instancia API y `DB_CONNECTION_LIMIT=6` para el Worker para no saturar `max_client_conn` de Supabase.
2. **Variables obligatorias compartidas en ambos servicios**: `DATABASE_URL`, `REDIS_URL`, `EVOLUTION_GO_URL`, `EVOLUTION_GO_API_KEY`, `EVOLUTION_GO_WEBHOOK_SECRET`, `AI_PROVIDER` / `AI_API_KEY` / `AI_MODEL`, `R2_*`, `PRIVATE_MEDIA_SECRET`.
3. **Build separado en `package.json`**: agregar `"build:worker": "esbuild worker-chatbot.ts --bundle --platform=node --format=esm --packages=external --outfile=dist-server/worker-chatbot.mjs"`.
