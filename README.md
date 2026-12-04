# LIDINI — Plataforma SaaS de Tiendas Online, POS, WhatsApp IA y Storefront Headless

Plataforma multi-tenant para crear y operar negocios digitales: catálogo web, punto de venta (Caja POS), gestión de pedidos, CRM y segmentación, promociones, pagos con Mercado Pago y métodos manuales, dominios propios, vendedor IA por WhatsApp (Evolution Go), API pública headless (`/api/storefront/v1`) y servidor MCP (`/api/mcp`).

---

## Stack Tecnológico

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, TanStack Query, React Table / Virtual, `@xyflow/react`, Recharts, Lucide Icons, PWA (`vite-plugin-pwa`).
- **Backend:** Node.js 22, Express 5 + Fastify 5 (`hotPublicFastifyRouter` para rutas públicas de alta frecuencia), Zod, SSE en tiempo real, Web Push VAPID.
- **Base de Datos y ORM:** PostgreSQL (Supabase) + Prisma ORM (`@prisma/client` 6.4.1, **78 modelos** y **35 enums** en `prisma/schema.prisma`).
- **Almacenamiento y Caché:** Cloudflare R2 (`@aws-sdk/client-s3`) con cifrado AES-256-GCM para archivos privados; caché L1 (`lru-cache`) + pub/sub y rate limiting distribuido opcional con Redis (`ioredis`).
- **IA y Mensajería:** Motor multi-proveedor (`gemini`, `openai`, `openai-compatible`, `anthropic`) para vendedor WhatsApp (Evolution Go) y Copiloto administrativo (`/api/agent`).

---

## Requisitos Previos

- Node.js 22+ y `npm`
- Base de datos PostgreSQL (o Supabase) configurada en `.env` (guíate de `.env.example`)

---

## Puesta en Marcha Local

```bash
# 1. Instalar dependencias (incluye `prisma generate` vía postinstall)
npm install

# 2. Sincronizar esquema Prisma con la BD y cargar los 4 planes base
npx prisma db push
npx prisma generate
npx prisma db seed

# 3. Iniciar servidor unificado (API + Vite SPA) en http://0.0.0.0:3000
npm run dev
```

---

## Scripts Principales (`package.json`)

| Script | Descripción |
| --- | --- |
| `npm run dev` | Inicia `server.ts` con `tsx` en el puerto `3000` (API + Vite middleware) |
| `npm run build` | Ejecuta `prisma generate`, `vite build` y empaqueta `dist-server/server.mjs` |
| `npm start` | Ejecuta el build de producción (`NODE_ENV=production node dist-server/server.mjs`) |
| `npm run lint` | Verificación de tipos TypeScript (`tsc --noEmit`) |
| `npm run check:env` | Valida variables de entorno con `server/config/env.ts` |
| `npm run seed` | Ejecuta `prisma/seed.ts` (planes base `gratuito`, `inicial`, `comercial`, `premium`) |
| `npm run test:contracts` | Verifica los 16 contratos modulares y sus 41 herramientas |
| `npm run eval:agent` | Ejecuta las 7 evaluaciones de seguridad y herramientas del Copiloto IA |
| `npm run docs:map` | Sincroniza la tabla viva de módulos en `docs/PLATAFORMA_MAPA.md` |

---

## Variables de Entorno Clave

Consulta la lista completa en `.env.example` y la validación en `server/config/env.ts`:

- **Base de datos y Auth:** `DATABASE_URL`, `DIRECT_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
- **URLs públicas:** `APP_URL`, `PUBLIC_APP_URL`, `PUBLIC_ORDERS_URL`, `WEBHOOK_BASE_URL`
- **IA (Chatbot y Copiloto):** `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`, `GEMINI_API_KEY` *(opcional: `AI_MEDIA_*`, `AI_AUDIO_*`, `AI_FALLBACK_*`)*
- **WhatsApp (Evolution Go):** `EVOLUTION_GO_URL`, `EVOLUTION_GO_API_KEY`, `EVOLUTION_GO_WEBHOOK_SECRET`, `EVOLUTION_SYSTEM_INSTANCE`
- **Pagos (Mercado Pago):** `MP_CLIENT_ID`, `MP_CLIENT_SECRET`, `MP_WEBHOOK_SECRET`, `MP_REDIRECT_URI`, `MP_TOKEN_ENCRYPTION_SECRET`
- **Almacenamiento y Medios Privados:** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PRIVATE_BUCKET_NAME`, `R2_PUBLIC_URL`, `PRIVATE_MEDIA_SECRET`
- **Dominios propios, Push y Headless:** `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CUSTOMER_JWT_SECRET`, `MCP_OAUTH_SECRET`

---

## Documentación Técnica

- [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) — Arquitectura del servidor, módulos, frontend SPA, tiempo real e integraciones.
- [`docs/BASE_DE_DATOS.md`](docs/BASE_DE_DATOS.md) — Esquema Prisma (`78` modelos / `35` enums), diseño multi-tenant, planes base y operación con Prisma.
- [`docs/PLATAFORMA_MAPA.md`](docs/PLATAFORMA_MAPA.md) — Mapa vivo de los 16 módulos de plataforma, herramientas del agente y eventos de dominio (usado por `server/agent/platformHelp.ts` y `npm run docs:map`).
