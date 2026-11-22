# LIDINI - Plataforma de Catálogos Online y Pedidos por WhatsApp

Plataforma SaaS para creación y gestión de catálogos virtuales comerciales con pedidos automatizados a WhatsApp, recargas de saldo (Yape, Plin, Transferencias), planes de suscripción y panel administrativo.

## Tecnologías

- **Frontend:** React 19, TypeScript, Tailwind CSS, Vite.
- **Backend / Database:** Supabase (PostgreSQL, Auth, Storage, RLS, RPCs transaccionales).
- **ORM:** Prisma Client.
- **Iconografía:** `react-icons/io5`.

## Variables de Entorno

Configura las siguientes variables en tu archivo `.env` (guíate de `.env.example`):

```bash
# Conexión directa y con pooling a la base de datos PostgreSQL de Supabase
DATABASE_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres"

# Credenciales de Supabase
VITE_SUPABASE_URL="https://[project-ref].supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."

# URL de la tienda pública (links enviados por el bot) y URL pública de este backend para webhooks de Evolution Go
PUBLIC_APP_URL="https://lidini.com"
WEBHOOK_BASE_URL="https://admin.tu-dominio.com"
```

### Configuración del proveedor de IA del Chatbot (opcional)

El intérprete NLU, el copiloto, el relleno de Mi Web y el análisis multimedia (imágenes, stickers, videos y notas de voz) son independientes del proveedor. Si no configuras `AI_PROVIDER`, `AI_API_KEY` y `AI_MODEL`, el bot funciona en modo determinístico sin usar llamadas externas.

Variables disponibles:
- `AI_PROVIDER`: `openai-compatible`, `anthropic` o `gemini`.
- `AI_API_KEY`: clave secreta del proveedor elegido (si `AI_PROVIDER=gemini`, también acepta `GEMINI_API_KEY` o `GOOGLE_API_KEY` como compatibilidad opcional).
- `AI_MODEL`: identificador exacto del modelo publicado en la documentación oficial de tu proveedor.
- `AI_BASE_URL` *(opcional)*: URL base personalizada (útil para endpoints compatibles con OpenAI; por defecto usa `https://api.openai.com/v1`, `https://api.anthropic.com` o `https://generativelanguage.googleapis.com`).
- `AI_TIMEOUT_MS` *(opcional, por defecto `25000`)*: timeout HTTP en milisegundos.
- `AI_TEMPERATURE` *(opcional, por defecto `0`)*: temperatura del modelo.
- `AI_MAX_RETRIES` *(opcional, por defecto `2`)*: reintentos ante fallos transitorios.

Variables opcionales para multimedia (visión y audio):
- `AI_MEDIA_MODEL` *(opcional)*: modelo específico para describir imágenes, stickers o videos; si se omite, usa `AI_MODEL`. También admite `AI_MEDIA_PROVIDER`, `AI_MEDIA_API_KEY` y `AI_MEDIA_BASE_URL`.
- `AI_AUDIO_MODEL` *(opcional)*: modelo específico para transcribir audios de WhatsApp (por ejemplo, un modelo de transcripción en `/audio/transcriptions` o un modelo multimodal con `input_audio`); si se omite, usa `AI_MODEL`. También admite `AI_AUDIO_PROVIDER`, `AI_AUDIO_API_KEY` y `AI_AUDIO_BASE_URL`.
- `AI_FALLBACK_PROVIDER`, `AI_FALLBACK_API_KEY`, `AI_FALLBACK_MODEL`, `AI_FALLBACK_BASE_URL` *(opcionales)*: proveedor de respaldo ante errores o modalidades no soportadas.

Soporte multimedia por proveedor (límite máximo de 15 MB por archivo; si una modalidad no está soportada o falla, degrada de forma segura sin interrumpir el flujo):
- `openai-compatible`: imágenes/stickers vía `image_url` en base64; audios vía `/audio/transcriptions` o `chat/completions` (`input_audio`) según el `AI_BASE_URL` y modelo.
- `anthropic`: imágenes/stickers vía bloques `image` en base64; audio no soportado (degrada a mensaje ilegible sin error).
- `gemini`: imágenes, stickers, videos y audio vía `inlineData` usando `AI_MODEL` / `AI_MEDIA_MODEL` / `AI_AUDIO_MODEL`.

Las instrucciones de análisis para imágenes, stickers, audios y el token de silencio son configurables por tienda desde la configuración del Agente AI (`mediaInstructions`).

Ejemplos por proveedor (reemplaza `<modelo-oficial>` por un ID de modelo vigente de la documentación oficial del proveedor):

```bash
# 1) OpenAI o servidor compatible (OpenRouter, Groq, vLLM, Ollama, etc.)
AI_PROVIDER="openai-compatible"
AI_BASE_URL="https://api.openai.com/v1"
AI_API_KEY="sk-..."
AI_MODEL="<modelo-oficial>"
# Opcional si usas un modelo distinto para transcribir audios:
AI_AUDIO_MODEL="<modelo-audio-oficial>"

# 2) Anthropic Messages API
AI_PROVIDER="anthropic"
AI_API_KEY="sk-ant-..."
AI_MODEL="<modelo-oficial>"

# 3) Google Gemini REST API
AI_PROVIDER="gemini"
AI_API_KEY="AIza..."
AI_MODEL="<modelo-oficial>"
```

## Ejecución Local

1. Instalar dependencias:
   ```bash
   npm install
   ```

2. Iniciar servidor de desarrollo en puerto 3000:
   ```bash
   npm run dev
   ```

3. Compilar para producción:
   ```bash
   npm run build
   ```

4. Verificación de tipos:
   ```bash
   npx tsc --noEmit
   ```

## Modelo de datos multi-tenant

- **Por empresa (tenant):** `stores` es la raíz; `products`, `categories`, `orders`, `order_fields`, `store_payment_methods`, `coupons`, `day_schedules`, `balance_transactions`, `subscriptions`, `feedbacks` y sus tablas hijas filtran por `storeId`. El aislamiento lo garantiza **RLS** (`owns_store()` / `is_public_store()`), no el frontend.
- **Globales:** `plans` y `news` son visibles para todas las empresas; solo un administrador las modifica, y únicamente mediante RPC (`admin_update_plan`, `admin_save_news`, `admin_delete_news`).
- El saldo, las suscripciones y la auditoría solo se escriben desde RPC `SECURITY DEFINER`.

## Redirecciones de los correos de Supabase Auth

Cada correo vuelve a una ruta propia que procesa `src/services/authRedirect.ts`:

| Correo | Ruta | Qué hace la web |
| --- | --- | --- |
| Confirmar registro | `/auth/confirm` | Crea la tienda con los datos guardados en el registro y abre la bienvenida |
| Recuperar contraseña | `/auth/recovery` | Pide la nueva contraseña y entra al panel |
| Invitación | `/auth/invite` | Pide crear contraseña y entra al panel |
| Cambio de correo | `/auth/email-change` | Confirma el cambio y muestra un aviso |
| Magic link | cualquiera | Inicia sesión |

Enlaces vencidos, ya usados o abiertos en otro navegador muestran un aviso claro en el login.

**Configuración en Supabase → Authentication → URL Configuration:**

- *Site URL:* la URL pública de la web (p. ej. `https://tu-dominio.com`).
- *Redirect URLs:* `https://tu-dominio.com/**` y `http://localhost:3000/**`.
- Para invitaciones masivas define `APP_URL` en el entorno antes de ejecutar `scripts/invite_legacy_users.ts`.

## Actualización en vivo (sin recargar la página)

El hook `src/hooks/useLiveSync.ts` combina Realtime de Supabase (con *debounce* para agrupar ráfagas) y un polling de respaldo (8 s si Realtime no conecta, 30 s como seguridad si conecta). También re-sincroniza al volver a la pestaña, recuperar el foco, volver la red o reconectar el canal.

- **Panel de la tienda (`App.tsx`):** saldo, movimientos, productos (y variantes), categorías, pedidos, configuración, medios de pago, horarios, cupones, campos del pedido y plan.
- **Panel admin:** tiendas, recargas, métricas, planes, novedades, feedbacks y auditoría; al cerrar un modal se recupera lo ocurrido mientras estaba abierto.
- **Novedades y modal de planes (`HomeView.tsx`):** lo que publica el admin aparece al instante.
- Requiere aplicar la migración `20261108060000_realtime_full_coverage` (`npx prisma migrate deploy`).

## Migraciones y Base de Datos (Prisma + Supabase)

| Comando | Qué hace |
| --- | --- |
| `npx prisma generate` | Genera el cliente de Prisma |
| `npx prisma db pull` | Trae el esquema existente de Supabase a `schema.prisma` |
| `npx prisma db push` | Sincroniza el schema con la BD sin migraciones (prototipos) |
| `npx prisma migrate dev --name <nombre>` | Crea y aplica una migración en desarrollo |
| `npx prisma migrate deploy` | Aplica migraciones pendientes en producción |
| `npx prisma migrate status` | Estado de las migraciones |
| `npx prisma migrate reset` | Resetea la BD y reaplica migraciones (**borra datos**) |
| `npx prisma migrate resolve --applied <nombre>` | Marca una migración como aplicada (baseline) |
| `npx prisma studio` | Interfaz visual de datos |
| `npx prisma format` / `npx prisma validate` | Formatea / valida el schema |
| `npx prisma db seed` | Ejecuta el seed |

Los mismos comandos están disponibles como `npm run prisma:<comando>`.

Orden recomendado en una base existente:

```bash
npx prisma migrate status
npx prisma migrate deploy      # aplica 20261108000000_tenant_rls_and_missing_rpcs
npx prisma db seed             # planes y datos base
```

- **Promover usuario a SuperAdmin:** ejecutar `prisma/promote_superadmin.sql` indicando el correo.
- **Pruebas de seguridad:** ejecutar `prisma/tests/rls_security_test.sql` y `prisma/tests/tenant_isolation_test.sql` en el SQL Editor.
- **Migración de usuarios legados:** `SUPABASE_SERVICE_ROLE_KEY="..." npx tsx scripts/invite_legacy_users.ts`.
- `scripts/apply_audit_fixes.ts` quedó reemplazado por las migraciones; no es necesario ejecutarlo.
