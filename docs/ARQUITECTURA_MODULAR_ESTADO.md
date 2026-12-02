# Estado de Avance y Continuidad — Arquitectura Modular LIDINI (Estilo Odoo 20.0)

> **Propósito de este documento:** Permitir que cualquier nueva sesión de IA retome inmediatamente tanto el estado del repositorio vivo (`Node.js / TypeScript / React / Prisma`) como la serie por fases de módulos arquitectónicos (`lidini/` + `addons/` + `lidini-bin`) sin repetir trabajo ni romper decisiones ya cerradas.

---

## 1. Decisiones de Arquitectura Cerradas (NO cambiar sin orden del usuario)

1. **Solo estructura de Odoo 20.0, NO Odoo real:**
   - Se adopta la arquitectura, organización de carpetas (`bytedav/odoo`), separación en núcleo mínimo + addons autocontenidos, seguridad declarativa, herencia sin modificar terceros, ORM batch y estrategia de escalamiento de Odoo 20.0.
   - El núcleo se llama **`lidini/`** (imports `from lidini import api, fields, models, tools, _`), el ejecutable **`lidini-bin`** y los módulos de negocio viven en **`addons/lidini_<modulo>/`**.
2. **Regla estricta de dominios:**
   - **Plataforma y API:** Raíz **`https://lidini.com`** (panel, auth/OIDC, admin, marketplace, tracking) y **`https://api.lidini.com`** (API, webhooks, MCP). Prohibido reintroducir subdominios legados de plataforma (`accounts.lidini.com`, `app.lidini.com`, `admin.lidini.com`, `web.lidini.com`, `orders.lidini.com`).
   - **Catálogos públicos de tienda (`LidiniStoreMarketplace` / `Mi Web`):** Cada tienda publica su catálogo en su **subdominio `https://<slug>.lidini.com`** y/o en **dominio propio (`custom_domain`)** conectado vía `lidini.storefront.domain` (`StoreDomain`), con SSR bootstrap y caché versionada (`catalog-fast`, `catalog-versioned`, `checkout-extras`).
3. **Escalamiento objetivo:**
   - Capacidad diseñada para **`10,000+` usuarios** con nodos stateless (`8 vCPUs / 32 GB RAM`, `workers = 17` en `debian/lidini.conf`), worker gevent/longpolling separado, cron worker dedicado, PgBouncer + PostgreSQL Primary/Read Replica, Redis para sesiones/bus/caché y Cloudflare R2/S3 para adjuntos fuera de BD.
4. **Entrega por fases:**
   - No avanzar al siguiente módulo sin confirmación explícita del usuario.
   - No sobrescribir ni borrar la app Node/TypeScript viva en `/app/applet` mientras se entregan diseños de módulos Python en chat, salvo que el usuario pida explícitamente escribir los archivos Python en disco.

---

## 2. Progreso de la Serie de Módulos (`addons/lidini_*`)

### 2.1 Completados (entregados con archivos completos + auditoría Sección 4)

| # | Módulo | Dependencias | Modelos principales incluidos | Estado |
| :-: | :--- | :--- | :--- | :--- |
| **0** | Arquitectura base y árbol `bytedav/odoo` | — | Árbol completo (`lidini-bin`, `lidini/`, `addons/`, `debian/lidini.conf`, `setup/`, `skills/`), diagrama y orden topológico de 14 módulos | **Completado** |
| **1** | `addons/lidini_base/` | `[]` | `lidini.store`, `lidini.store.schedule`, `lidini.store.domain`, `res.users` (`_inherit`), configuraciones base multi-tenant y `debian/lidini.conf` *(Nota: generado antes del renombre `core/` → `lidini/`, ajustar `from core` → `from lidini` si se escribe a disco)* | **Completado** |
| **2** | `addons/lidini_crm/` | `lidini_base` | `lidini.customer`, `lidini.crm.segment`, `lidini.crm.custom.field`, `lidini.crm.custom.value`, `_inherit = "lidini.store"` + wizard merge, QWeb, OWL, i18n, tests | **Completado** |
| **3** | `addons/lidini_catalog/` | `lidini_base` | `lidini.product.category`, `lidini.product`, `lidini.product.variant`, `lidini.product.variant.option`, `lidini.product.wholesale.tier`, `lidini.product.media`, `_inherit = "lidini.store"` + wizard ajuste precios, QWeb, OWL, i18n, tests | **Completado** |
| **4** | `addons/lidini_promotions/` | `lidini_base`, `lidini_catalog`, `lidini_crm` | `lidini.promotion`, `lidini.promotion.product`, `lidini.promotion.history`, `_inherit = "lidini.store"`, `_inherit = "lidini.product"`, evaluador determinístico `evaluate_for_cart`, wizards simular/deshacer, cron expiración, OWL, tests | **Completado** |
| **5** | `addons/lidini_shipping_payments/` | `lidini_base` | `lidini.shipping.zone`, `lidini.shipping.delivery.type`, `lidini.shipping.schedule.promise`, `lidini.shipping.pickup.schedule`, `lidini.shipping.pickup.slot`, `lidini.payment.config`, `lidini.payment.manual.method`, `lidini.payment.mp.credential`, `lidini.payment.mp.oauth.state`, `lidini.payment.transaction`, `_inherit = "lidini.store"` + wizard enlace/reembolso, QWeb, OWL, webhook `api.lidini.com`, tests | **Completado** |
| **6** | `addons/lidini_orders/` | `lidini_base`, `lidini_catalog`, `lidini_crm`, `lidini_promotions`, `lidini_shipping_payments` | `lidini.order`, `lidini.order.line`, `lidini.order.history`, `_inherit = "lidini.store"`, `_inherit = "lidini.customer"`, `_inherit = "lidini.payment.transaction"`, reserva/descuento/reversión de stock en lote, evaluación determinística vía `evaluate_for_cart`, cotización de envío, tracking público `https://lidini.com/tracking/...`, wizards rechazo/cambio masivo, QWeb boleta/ticket, OWL tablero kanban, cron expiración, tests | **Completado** |
| **7** | `addons/lidini_pos/` | `lidini_base`, `lidini_orders` | `lidini.pos.config`, `lidini.pos.session`, `lidini.pos.cash.move`, `_inherit = "lidini.store"` (`caja_ask_name`, `caja_ask_email`, `caja_ask_note`), `_inherit = "lidini.order"` (`pos_session_id`), creación rápida en Caja POS vía `lidini.order`, arqueo por método de pago, wizard cierre/arqueo, ticket QWeb 80mm, OWL terminal táctil POS, tests | **Completado** |
| **8** | `addons/lidini_storefront/` | `lidini_base`, `lidini_orders` | `lidini.storefront.config`, `lidini.storefront.block`, `lidini.storefront.domain`, `lidini.storefront.visit`, `lidini.storefront.customer.account`, `lidini.storefront.customer.address`, `_inherit = "lidini.store"`, resolución por host (`https://<slug>.lidini.com` + dominios propios), SSR bootstrap + `catalog-fast` / `catalog-versioned` / `checkout-extras`, SEO/sitemap dinámico, checkout público server-authoritative vía `lidini.order`, OWL builder preview, tests | **Completado** |
| **9** | `addons/lidini_marketplace/` | `lidini_base`, `lidini_storefront` | `lidini.marketplace.category`, `lidini.marketplace.curation`, `lidini.marketplace.deal`, `lidini.marketplace.saved.item`, `lidini.marketplace.cart`, `lidini.marketplace.cart.line`, `_inherit = "lidini.store"`, rutas raíz `https://lidini.com/marketplace`, `/explore`, `/deals`, `/cart`, `/saved`, `/orders`, `/account`, `/m/<slug>` separadas del modo subdominio `<slug>.lidini.com`, checkout multi-tienda hacia `lidini.order`, wizard curación, QWeb, OWL explorador, tests | **Completado** |
| **10** | `addons/lidini_whatsapp_bot/` | `lidini_base`, `lidini_orders` | `lidini.bot.config`, `lidini.bot.pause.rule`, `lidini.bot.tag`, `lidini.bot.flow.node`, `lidini.bot.conversation`, `lidini.bot.message`, `_inherit = "lidini.store"`, `_inherit = "lidini.customer"` (`memory_summary`, `memory_updated_at`), `_inherit = "lidini.order"` (`conversation_id`), integración Evolution Go (`api.lidini.com/api/v1/whatsapp/webhook`), modos `IA`/`PERSONAL`, pausa/auto-reactivación por cron, flujo checkout hacia `lidini.order`, wizard envío manual, QWeb transcript, OWL inbox multicanal, tests | **Completado** |
| **11** | `addons/lidini_reports/` | `lidini_base`, `lidini_orders`, `lidini_storefront`, `lidini_whatsapp_bot` | `lidini.sales.report` (`_auto = False` SQL view para read-replica), `lidini.top.product.report` (`_auto = False`), `lidini.report.snapshot` (caché diaria cron), `_inherit = "lidini.store"`, KPIs ventas/ticket promedio/conversión/canales/bot, wizard exportación CSV/PDF, QWeb reporte ejecutivo, OWL dashboard analítico, tests | **Completado** |
| **12** | `addons/lidini_saas_billing/` | `lidini_base`, `lidini_shipping_payments` | `lidini.saas.plan`, `lidini.saas.subscription`, `lidini.saas.balance.tx`, `lidini.saas.billing.card`, `_inherit = "lidini.store"`, recargas Yape/transferencia sin duplicados (`operation_code`), pago atómico de planes con saldo, downgrade/cancelación y sincronización de límites (`product_limit`, `custom_domain_limit`), cron expiración/auto-renovación, wizards recarga y checkout de plan, recibo QWeb, OWL panel billing, tests | **Completado** |
| **13** | `addons/lidini_api_mcp/` | `lidini_base`, `lidini_orders`, `lidini_saas_billing` | `lidini.api.key` (`pk_live_` / `sk_live_` SHA-256 + gate Plan Premium), `lidini.oauth.client`, `lidini.oauth.code` (PKCE S256), `lidini.oauth.token` (rotación por familia), `lidini.oidc.signing.key` (RS256/JWKS), `lidini.ai.action.log`, `_inherit = "lidini.store"`, API Storefront v1 (`https://api.lidini.com/api/storefront/v1/*`), OIDC/OAuth 2.1 (`https://lidini.com` / `https://api.lidini.com`), servidor MCP Streamable HTTP (`POST /api/mcp`), wizard creación llave, QWeb contrato OpenAPI/MCP, OWL inspector, cron limpieza tokens, tests | **Completado** |
| **14** | `addons/lidini_admin/` | `lidini_base`, `lidini_saas_billing`, `lidini_whatsapp_bot`, `lidini_reports` | `lidini.saas.setting`, `lidini.business.category`, `lidini.news.item`, `lidini.feedback`, `lidini.admin.audit.log` (inmutable), `_inherit = "lidini.store"` (moderación, notas internas y monitor bot), portal `https://lidini.com/admin`, wizard moderación y ajuste de saldo auditado, reporte QWeb auditoría/cumplimiento, OWL console Super Admin, cron mantenimiento diario, tests | **Completado** |

### 2.2 Pendientes (en orden topológico estricto)

> **Serie completa (`#0`–`#14`):** Todos los módulos arquitectónicos planificados han sido entregados con código completo y auditoría Sección 4 aprobada. Cualquier extensión futura (p. ej. materialización en disco de `lidini/` + `addons/`) partirá de este mapa verificado.

---

## 3. Reglas Obligatorias de Auditoría para Cada Nuevo Módulo (Sección 4)

Al generar cada módulo `#6`–`#14`, verificar y entregar al final la tabla de auditoría:
1. `__manifest__.py`: orden estricto de `data` (`security/*.xml` → `data/` → `views/` → `wizard/` → `report/` → `security/ir.model.access.csv` al final); `depends` solo con lo usado.
2. **Python:** 4 grupos de imports (`stdlib` → terceros → `lidini` → relativos); `_name` dotted y singular; orden interno estricto (attrs privados → `_default_*` → campos → `_sql_constraints` → `_compute_*` → `_constrains`/`_onchange_*` → CRUD `@api.model_create_multi` → `action_*` **nunca `toggle`** → helpers); `_order` termina siempre en `id`; batch en `create`/`_read_group`, cero ORM dentro de loops, cero `f-strings` en `_()`, cero `cr.commit()`.
3. **Seguridad y XML:** cada modelo y `TransientModel` nuevo debe tener entrada en `ir.model.access.csv`; campos sensibles (`tokens`, `secrets`, snapshots internos) protegidos con `groups`; vistas `<modelo>_view_<tipo>` con `<list>` (no `<tree>`) y `xpath` por `name` estable.
4. **OWL y Tests:** sin RPC en loops, sin monkey-patch de widgets core; incluir `TransactionCase` (con `setUpClass`) + `HttpCase` (`@tagged("post_install", "-at_install")`).

---

## 4. Estado del Workspace Vivo (`/app/applet` — Node.js / TypeScript / React / Prisma)

- **Servidor de desarrollo:** Arreglado en `server.ts` para usar `DEFAULT_APP_PORT || 3000` en desarrollo o cuando `PORT === NGINX_PORT` (evitando colisión con puerto `8080`).
- **TypeScript / Build:** `tsconfig.json` excluye los sub-repos independientes `LidiniStoreMarketplace-main` y `lidiniOrders-main`. `npm run lint` y `npm run build` pasan en verde.
- **Dominios:** Limpieza completada en `lib/hostConfig.ts`, `oidc/*`, `domains/*`, `chatbotRuntime.ts`, `storefrontApi*`, `.env.example`, `.env` y sub-repos para usar solo `https://lidini.com` y `https://api.lidini.com`.
- **Sincronización automática de docs:**
  - `AGENTS.md`, `skills/lidini-docs-sync/SKILL.md`, `docs/INDEX.md`, `docs/INVENTARIO_VIVO.md` y `scripts/sync_docs.ts`.
  - Si modificas archivos del workspace Node/React/Prisma, ejecuta siempre `npm run docs:sync && npm run docs:check && npm run lint`.
