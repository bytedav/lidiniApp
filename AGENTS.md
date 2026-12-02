# Instrucciones para Agentes de IA — LIDINI

Este repositorio mantiene documentación viva sincronizada automáticamente con el código. **Todo agente de IA debe leer los documentos relevantes antes de editar y sincronizar la documentación después de cualquier cambio.**

## 1. Lectura obligatoria antes de editar

1. Lee primero `docs/INDEX.md`, `docs/INVENTARIO_VIVO.md` y `docs/ARQUITECTURA_MODULAR_ESTADO.md` para conocer los módulos completados/pendientes, modelos Prisma, vistas, rutas y variables de entorno vigentes.
2. Lee el documento específico según el área que vas a tocar (ver tabla de mapeo en `docs/INDEX.md`):
   - Módulos backend / `server/core` / tools IA → `docs/ARQUITECTURA_MODULOS.md` y `docs/PLATAFORMA_MAPA.md`
   - Base de datos / `prisma/schema.prisma` / migraciones → `docs/SYNC_PRISMA.md`, `docs/AUDITORIA_DB.md` y `docs/db/auditoria.md`
   - Dominios / OIDC / Auth / `lib/hostConfig.ts` → `docs/SUBDOMAIN_OIDC_MIGRATION.md`
   - Chatbot / `worker-chatbot.ts` → `docs/CHATBOT_WORKER_SPLIT.md`
   - Mercado Pago → `docs/MERCADOPAGO_HANDOFF.md`
   - Storefront API / MCP → `docs/HEADLESS_CUSTOMER_AUTH_Y_MCP_ROADMAP.md`
3. Revisa también la skill `skills/lidini-docs-sync/SKILL.md` para el protocolo completo de mantenimiento documental.

## 2. Reglas de arquitectura vigentes

- **Dominios:** Toda la aplicación web, auth/OIDC, dashboard, admin, storefronts y tracking corren en el **dominio raíz (`https://lidini.com`)**; únicamente se usa el subdominio **`https://api.lidini.com`** para endpoints técnicos/API. No reintroducir `accounts.lidini.com`, `app.lidini.com`, `admin.lidini.com`, `web.lidini.com` ni `orders.lidini.com`.
- **Módulos:** Cada dominio funcional vive en `server/modules/<modulo>/` registrado en `server/modules/index.ts` mediante `PlatformModule`.
- **Seguridad:** No exponer secretos en código ni en `.env.example` (solo nombres de variables nuevas).

## 3. Sincronización obligatoria después de agregar, editar o eliminar algo

Siempre que agregues, edites o elimines módulos, tools, modelos Prisma, rutas, vistas, servicios o variables de entorno:

1. Ejecuta:
   ```bash
   npm run docs:sync
   ```
2. Si cambiaste decisiones arquitectónicas, flujos, contratos de API, reglas de dominios o esquema de BD, actualiza también el `.md` correspondiente en `docs/` (consultando `docs/INDEX.md`).
3. Antes de finalizar tu tarea, verifica que código, tipos y documentación estén alineados:
   ```bash
   npm run docs:check && npm run lint
   ```
