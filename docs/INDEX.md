# Índice Maestro de Documentación — LIDINI

> **Para agentes de IA:** Lee este índice y `docs/INVENTARIO_VIVO.md` antes de modificar código. Cuando termines una edición, ejecuta `npm run docs:sync` y valida con `npm run docs:check`.

## 1. Mapa de Documentos Disponibles

| Documento | Qué contiene | Cuándo leerlo y actualizarlo |
| :--- | :--- | :--- |
| `AGENTS.md` | Reglas globales para cualquier agente de IA en el repo | Al iniciar cualquier sesión. |
| `docs/ARQUITECTURA_MODULAR_ESTADO.md` | Estado de módulos completados/pendientes (serie Odoo-style `addons/` #1–#14) y continuidad entre sesiones | Al iniciar sesión o completar cada módulo/hito arquitectónico. |
| `skills/lidini-docs-sync/SKILL.md` | Protocolo paso a paso de lectura y sincronización de docs | En cualquier alta, edición o eliminación. |
| `docs/INVENTARIO_VIVO.md` | Snapshot autogenerado de módulos, modelos Prisma, vistas, servicios, dominios y env vars | **Autogenerado** con `npm run docs:sync`. |
| `docs/PLATAFORMA_MAPA.md` | Mapa de arquitectura + tabla viva de `moduleRegistry` y `tools` | Al tocar `server/modules/*`, `server/core/*` o `src/views/*`. |
| `docs/ARQUITECTURA_MODULOS.md` | Contrato `PlatformModule`, `EventBus`, `FeatureFlags` y guía para nuevos módulos | Al crear o modificar un módulo en `server/modules/`. |
| `docs/SYNC_PRISMA.md` | Flujo de migraciones y sincronización Prisma + Supabase | Al modificar `prisma/schema.prisma` o `prisma/migrations/`. |
| `docs/AUDITORIA_DB.md` y `docs/db/*` | Auditoría SQL, RLS, índices y uso por campo | Al añadir tablas, índices o políticas RLS. |
| `docs/SUBDOMAIN_OIDC_MIGRATION.md` | Arquitectura de hosts y OIDC/OAuth 2.1 (actualmente unificado en raíz `lidini.com` + `api.lidini.com`) | Al tocar `lib/hostConfig.ts`, `hostRouter.ts`, `server/modules/oidc/*` o `domains/*`. |
| `docs/CHATBOT_WORKER_SPLIT.md` | Separación de `worker-chatbot.ts` y colas/webhooks de WhatsApp | Al tocar `worker-chatbot.ts`, `server/chatbot/*` o `server/modules/chatbot/*`. |
| `docs/HEADLESS_CUSTOMER_AUTH_Y_MCP_ROADMAP.md` | Storefront API `v1`, PKCE de compradores y servidor MCP | Al tocar `server/modules/storefront_api/*` o `server/modules/mcp/*`. |
| `docs/MERCADOPAGO_HANDOFF.md` | Integración OAuth, webhooks y pagos online Mercado Pago | Al tocar `mercadoPago*` en `server/modules/shipping_payments/*`. |
| `docs/HISTORIAL_Y_HOJA_DE_RUTA.md` | Registro histórico de cambios y roadmap técnico | Al cerrar hitos relevantes o cambios arquitectónicos. |
| `MICROSERVICES_PLAN.md` | Estrategia de separación por servicios y escalamiento | Al modificar `docker-compose.microservices.yml` o `infra/`. |

## 2. Tabla Rápida: "Si modificas X → lee Y y actualiza Z"

| Área modificada | Leer antes | Ejecutar / Actualizar después |
| :--- | :--- | :--- |
| `server/modules/**` o `server/core/**` | `docs/ARQUITECTURA_MODULOS.md`, `docs/PLATAFORMA_MAPA.md` | `npm run docs:sync` (+ nota si cambia arquitectura) |
| `prisma/schema.prisma` | `docs/SYNC_PRISMA.md`, `docs/AUDITORIA_DB.md` | `npm run docs:sync` + actualizar `docs/db/*` si aplica |
| `src/views/**` o `src/services/**` | `docs/INVENTARIO_VIVO.md`, `docs/PLATAFORMA_MAPA.md` | `npm run docs:sync` |
| `lib/hostConfig.ts`, `hostRouter.ts`, `oidc/**` | `docs/SUBDOMAIN_OIDC_MIGRATION.md` | `npm run docs:sync` + actualizar `docs/SUBDOMAIN_OIDC_MIGRATION.md` |
| `.env.example` | `docs/INVENTARIO_VIVO.md` | `npm run docs:sync` |
| `worker-chatbot.ts`, `server/chatbot/**` | `docs/CHATBOT_WORKER_SPLIT.md` | `npm run docs:sync` + actualizar `docs/CHATBOT_WORKER_SPLIT.md` |
