# Mapa de Plataforma y Módulos — LIDINI

> Fuente de referencia viva utilizada tanto por ingeniería como por el asistente interno (`server/agent/platformHelp.ts`) y validada automáticamente con `npm run docs:map -- --check`.

---

## 1. Visión General

Lidini es una plataforma SaaS multi-tenant sobre **Express 5 + Fastify 5 + React 19 + Vite 8 + PostgreSQL/Prisma** (`78` modelos en `prisma/schema.prisma`). El backend registra **16 módulos de dominio** en `server/core/registry.ts` (`registerAllPlatformModules` en `server/modules/index.ts`), conectados entre sí mediante `domainEventBus` y actualizaciones SSE en tiempo real.

---

## 2. Guía Funcional por Módulo

### Módulo 1: Autenticación, Sesión y Control de Acceso (`auth`)
Gestiona inicio de sesión, verificación SSR de cookies y JWT (Supabase Auth + JWKS), registro atómico de cuenta/tienda, invitaciones de miembros con roles (`Propietario`, `Admin`, `Usuario`), onboarding del usuario y cambio entre negocios accesibles.

### Módulo 2: Catálogo y Variantes (`catalog`)
Administra productos, categorías, precios, precios anteriores/mayoristas, stock, variantes y opciones, disponibilidad, archivado automático por límite de plan y códigos SKU/barras. Emite `product.price_changed` y `product.stock_changed`.

### Módulo 3: Promociones y Descuentos (`promotions`)
Administra promociones (porcentaje, monto fijo, 2x1, combo, envío gratis, regalo), cupones promocionales, alcances por producto o categoría, vigencia, límites de uso e historial reversible. Emite `promotion.activated`.

### Módulo 4: Pedidos y Flujo Comercial (`orders`)
Centraliza pedidos del storefront web, WhatsApp IA, Caja POS y pedidos manuales: creación, seguimiento público por código (`/api/orders/track/:orderId`), edición de ítems/envío/pagos, historial auditable y transiciones de estado (`Por confirmar`, `Confirmado`, `En preparación`, `Listo`, `Enviado`, `Entregado`, `Cancelado`, `Rechazado`). Emite `order.created`, `order.status_changed` y `contact.updated`.

### Módulo 5: Caja / Punto de Venta (POS) (`caja`)
Permite registrar ventas presenciales rápidas en mostrador, configurar los campos requeridos del formulario de caja (nombre, correo, observación), gestionar clientes rápidos y consultar resúmenes de cierre/ventas en caja.

### Módulo 6: CRM, Contactos y Segmentos (`crm`)
Administra la cartera de clientes/contactos (`StoreCustomer`), etiquetas, campos personalizados, segmentos dinámicos por reglas, estado de opt-in/baja, historial de eventos e importación CSV. Emite `contact.updated`.

### Módulo 7: Mi Web / Storefront (`mi_web`)
Controla la tienda web pública, la publicación del constructor visual por bloques, tema/apariencia, visibilidad de categorías en web y contexto del storefront. Sujeto al toggle `showMiWebModule`.

### Módulo 8: Envíos, Horarios y Métodos de Pago (`shipping_payments`)
Administra horarios semanales de atención, zonas de cobertura, tipos de entrega (motorizado, Olva, Shalom, recojo en tienda), montos mínimos de pedido, métodos de pago manuales con QR e integración OAuth/Orders con Mercado Pago. Emite `order.status_changed` al conciliar pagos.

### Módulo 9: Reportes, Métricas y Visitas (`reports`)
Registra visitas únicas al storefront (`/api/visits`) y genera reportes agregados de ventas, pedidos válidos, ticket promedio, canales, métodos de pago, tasa de conversión y productos más vendidos.

### Módulo 10: Planes, Suscripciones y Saldo (`plans_billing`)
Gestiona el catálogo público de planes (`gratuito`, `inicial`, `comercial`, `premium`), suscripción activa de cada tienda, billetera en Soles (PEN), solicitudes de recarga (Yape/Plin/Transferencia), pago de planes con saldo y sincronización de límites de productos.

### Módulo 11: Chatbot, Inbox y Vendedor IA (`chatbot`)
Gestiona la conexión WhatsApp vía Evolution Go, inbox en tiempo real por SSE, flujos conversacionales visuales (`AgentFlow*`), FAQs/plantillas, recordatorios, reglas de pausa automática, etiquetas de conversación e intérprete IA multi-proveedor. Sujeto al toggle `sellerActive`. Emite `agent.config_changed`, `order.created` y `contact.updated`.

### Módulo 12: Portal Admin SaaS y Auditoría (`admin_saas`)
Panel SuperAdmin (`/admin`) para métricas globales de plataforma, administración de tiendas (suspensión, notas, saldo), aprobación/rechazo de recargas, edición de planes y rubros, publicación de novedades, revisión de feedbacks, bitácora de auditoría (`AdminAuditLog`) y limpieza de R2/huérfanos.

### Módulo 13: Almacenamiento R2 y Medios Privados (`media_r2`)
Gestiona subida y borrado de imágenes públicas en Cloudflare R2 (con respaldo local `/uploads/`) y almacenamiento cifrado AES-256-GCM para comprobantes y multimedia privada del chatbot.

### Módulo 14: Configuración de Tienda, Rubros y Storefront (`store_settings`)
Administra datos generales del negocio, redes sociales, colores, modo oscuro/moneda, catálogo de rubros comerciales y carga optimizada pública/privada de la tienda.

### Módulo 15: Storefront Headless API v1 y Customer Auth (`storefront_api`)
Expone `/api/storefront/v1/*` para vitrinas externas conectadas con llaves públicas `pk_live_*`, incluyendo catálogo, checkout validado en servidor, autenticación aislada de compradores (OTP WhatsApp/Email, Google Sign-In, OAuth 2.0 + PKCE) y consulta de pedidos/direcciones del cliente.

### Módulo 16: Servidor MCP Remoto para IA Builders (`mcp`)
Expone `/api/mcp` (JSON-RPC 2.0) autenticado con OAuth 2.1 (PKCE + Dynamic Client Registration) o llaves `sk_live_*` para que asistentes de desarrollo externos inspeccionen la tienda, catálogo, contratos API y administren llaves `pk_live_*`.

---

## 3. Infraestructura Transversal Complementaria

- **Dominios Propios (`server/modules/domains/`)**: subdominios y dominios personalizados vía Cloudflare for SaaS, resolución de host entrante y verificación DNS/SSL.
- **Notificaciones Push (`server/push/`)**: gestión de suscripciones Web Push y envío automático de alertas VAPID al recibir pedidos.
- **Copiloto IA Administrativo (`server/agent/`)**: orquestador de tools del dueño/admin con guardias contra prompt injection, confirmación obligatoria en mutaciones críticas y rollback auditable.

---

<!-- AUTO_GENERATED_MODULE_MAP_START -->
## 5. Registro Vivo Generado desde `moduleRegistry`

> Generado automáticamente por `scripts/generate_platform_map.ts` (**16 módulos**, **41 tools**, **41/41 con schema Zod**, **18 mutantes**, **17 con confirmación obligatoria**). No editar manualmente entre los marcadores.

| # | Key | Nombre | Versión | Plan | Feature Flag | Tools | Emite Eventos | Suscrito a Eventos |
|---|---|---|---|---|---|---|---|---|
| 1 | `auth` | Autenticación, Sesión y Control de Acceso | `1.0.0` | Todos (`gratuito`+) | — | `auth_get_store_access_summary` | — | — |
| 2 | `catalog` | Catálogo y Variantes | `1.0.0` | Todos (`gratuito`+) | — | `catalog_list_products`<br/>`catalog_update_prices_percent` *(confirm)*<br/>`catalog_set_product_status_or_stock` *(confirm)* | `product.price_changed`<br/>`product.stock_changed` | — |
| 3 | `promotions` | Promociones y Descuentos | `1.0.0` | Todos (`gratuito`+) | — | `promotions_list`<br/>`promotions_create_or_update` *(confirm)*<br/>`promotions_toggle_status` *(confirm)* | `promotion.activated` | — |
| 4 | `orders` | Pedidos y Flujo Comercial | `1.0.0` | Todos (`gratuito`+) | — | `orders_list`<br/>`orders_get_detail`<br/>`orders_update_status` *(confirm)* | `order.created`<br/>`order.status_changed`<br/>`contact.updated` | — |
| 5 | `caja` | Caja / Punto de Venta (POS) | `1.0.0` | Todos (`gratuito`+) | — | `caja_get_settings`<br/>`caja_update_settings` *(confirm)*<br/>`caja_sales_summary` | — | — |
| 6 | `crm` | CRM, Contactos y Segmentos | `1.0.0` | Todos (`gratuito`+) | — | `crm_search_contacts`<br/>`crm_update_contact` *(confirm)*<br/>`crm_list_segments_and_tags` | `contact.updated` | — |
| 7 | `mi_web` | Mi Web / Storefront | `1.0.0` | Todos (`gratuito`+) | `showMiWebModule` | `mi_web_get_status`<br/>`mi_web_update_settings` *(confirm)*<br/>`mi_web_toggle_category_visibility` *(confirm)* | — | — |
| 8 | `shipping_payments` | Envíos, Horarios y Métodos de Pago | `1.0.0` | Todos (`gratuito`+) | — | `shipping_payments_get_summary`<br/>`shipping_toggle_zone` *(confirm)*<br/>`payments_toggle_manual_method` *(confirm)*<br/>`shipping_update_min_order` *(confirm)*<br/>`payments_send_order_payment_link` *(confirm)* | `order.status_changed` | — |
| 9 | `reports` | Reportes, Métricas y Visitas | `1.0.0` | Todos (`gratuito`+) | — | `reports_sales_and_visits_summary`<br/>`reports_top_selling_products` | — | — |
| 10 | `plans_billing` | Planes, Suscripciones y Saldo | `1.0.0` | Todos (`gratuito`+) | — | `billing_get_plan_and_balance`<br/>`billing_sync_product_limits` *(confirm)* | — | — |
| 11 | `chatbot` | Chatbot, Inbox y Vendedor IA | `1.0.0` | Todos (`gratuito`+) | `sellerActive` | `chatbot_get_status`<br/>`chatbot_toggle_seller_or_bot` *(confirm)*<br/>`chatbot_set_conversation_mode` *(confirm)*<br/>`chatbot_list_tags` | `agent.config_changed`<br/>`order.created`<br/>`contact.updated` | `agent.config_changed`<br/>`product.price_changed`<br/>`product.stock_changed`<br/>`promotion.activated`<br/>`contact.updated`<br/>`order.status_changed` |
| 12 | `admin_saas` | Portal Admin SaaS y Auditoría | `1.0.0` | Todos (`gratuito`+) | — | `admin_saas_get_metrics`<br/>`admin_saas_list_pending_recharges` | — | — |
| 13 | `media_r2` | Almacenamiento R2 y Medios Privados | `1.0.0` | Todos (`gratuito`+) | — | `media_r2_status` | — | — |
| 14 | `store_settings` | Configuración de Tienda, Rubros y Storefront | `1.0.0` | Todos (`gratuito`+) | — | `store_settings_get_summary`<br/>`store_settings_update_profile` *(confirm)* | — | `product.price_changed`<br/>`product.stock_changed`<br/>`promotion.activated`<br/>`agent.config_changed`<br/>`order.status_changed` |
| 15 | `storefront_api` | Storefront Headless API v1 y Customer Auth | `1.0.0` | Todos (`gratuito`+) | — | — | — | — |
| 16 | `mcp` | Servidor MCP Remoto para IA Builders | `1.0.0` | Todos (`gratuito`+) | — | `lidini_get_store_overview`<br/>`lidini_list_products_and_categories`<br/>`lidini_get_or_create_publishable_key` *(mut)*<br/>`lidini_get_api_contracts` | — | — |

<!-- AUTO_GENERATED_MODULE_MAP_END -->
