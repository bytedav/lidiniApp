# Arquitectura Híbrida de Autenticación de Compradores, Storefront Headless y Ecosistema MCP + Skills (Lidini)

Documento de referencia y hoja de ruta técnica para retomar el diseño e implementación en cualquier sesión futura (humana o IA) sin perder contexto ni decisiones arquitectónicas.

---

## 1. Visión del Producto

Permitir que cualquier comerciante cree su tienda en línea externa con ayuda de una IA (Claude Code, Cursor, Lovable, v0, etc.) conectando únicamente un **MCP de Lidini + una Skill oficial (`SKILL.md`)**.

- La **web generada por la IA** actúa como **vitrina headless** (Next.js, React, Vite, etc., alojada donde el comercio prefiera o en su dominio).
- **Lidini** actúa como **motor backend multi-tenant** (catálogo, precios, stock, promociones, pagos, envíos, pedidos, CRM y autenticación de compradores).
- **Objetivo clave de este plan:** resolver la **autenticación única del comprador final** que entra a las tiendas externas creadas con IA para guardar su perfil, direcciones e historial de pedidos de forma segura, sencilla para la IA y sin mezclar datos privados entre tiendas.

---

## 2. Decisión Arquitectónica Aprobada: Opción 3 (Modelo Híbrido)

Se eligió el **Modelo Híbrido (estilo Shopify Customer Accounts + Shop)**:

1. **Identidad Única Global por debajo (`CustomerAccount`):**
   - Cada comprador final tiene **una sola cuenta global verificada** en Lidini (por teléfono WhatsApp, correo electrónico y/o Google ID).
   - Permite reutilizar nombre, teléfono/correo verificado y direcciones guardadas entre distintas tiendas de la plataforma.
2. **Puente y Aislamiento Estricto por Tienda (`StoreCustomer`):**
   - Cuando el comprador inicia sesión o realiza un pedido en una tienda específica (`storeId`), se vincula automáticamente a su registro `StoreCustomer` dentro de esa tienda (`customerAccountId`).
   - **Regla inquebrantable:** una tienda **nunca** puede consultar pedidos, etiquetas, notas ni actividad CRM que ese comprador tenga en otras tiendas. Todas las consultas de tienda filtran estrictamente por `storeId`.
3. **Login Flexible y Marca Blanca por fuera:**
   - **Nivel 1 (Headless OTP + Google):** la web generada por la IA pinta su propio formulario 100% marca blanca usando endpoints simples de OTP (WhatsApp y/o Email) o Google Sign-In.
   - **Nivel 2 (Capa OAuth 2.0 + PKCE opcional):** botón *"Continuar con Lidini"* sobre la misma tabla `CustomerAccount` para login en 1 clic entre tiendas y portal unificado de compras.

---

## 3. Punto de Partida Actual en el Repositorio (Verificado)

Antes de empezar a construir, estas piezas ya existen en el proyecto y deben reutilizarse:

| Capacidad | Estado actual en el repo | Ubicación real |
|---|---|---|
| **Identidad de vendedores/admins** | Completa (`User` + Supabase Auth + Google OAuth directo + `StoreMember`) | `prisma/schema.prisma`, `server/modules/auth/` |
| **Clientes por tienda (CRM)** | Existe `StoreCustomer` ligado a `storeId`, sin cuenta global de comprador ni login storefront | `prisma/schema.prisma` (`StoreCustomer`), `server/modules/crm/` |
| **API Keys de tienda** | Existe `StoreApiKey` con `prefix` (actualmente `sk_live_`) y `keyHash` SHA-256, aún sin diferenciación de `pk_live_` ni validación pública headless | `prisma/schema.prisma` (`StoreApiKey`), `server/modules/store_settings/`, `src/views/settings/BusinessConfigView.tsx` (tab `cuenta-api-keys`) |
| **Pedidos y tracking público** | Creación y consulta de pedidos por tienda ya modularizada | `server/modules/orders/` |
| **Dominios propios** | Resolución multi-tenant por host y verificación Cloudflare for SaaS | `server/modules/domains/` |
| **WhatsApp del sistema** | Instancia de sistema configurada vía Evolution Go | `server/config/env.ts` (`EVOLUTION_SYSTEM_INSTANCE`, `EVOLUTION_GO_URL`, `EVOLUTION_GO_API_KEY`) |
| **Google OAuth** | Credenciales y flujo OAuth directo ya configurados | `server/config/env.ts` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), `server/modules/auth/googleOAuthService.ts` |
| **MCP del proyecto** | Solo configuración local de `shadcn` MCP; aún no existe MCP propio de Lidini | `.mcp.json` |
| **Arquitectura de módulos** | Patrón obligatorio de 5 capas: `*Schemas.ts`, `*Repo.ts`, `*Service.ts`, `*Router.ts`, `index.ts` | `docs/ARQUITECTURA_MODULOS.md`, `server/modules/` |

---

## 4. Hoja de Ruta por Fases (Checklist de Implementación)

### Fase 1 — Esquema de Base de Datos (Prisma + SQL + RLS)
- [ ] **Modelo `CustomerAccount` (`customer_accounts`):**
  - `id`, `phone` (E.164 único nullable), `phoneVerifiedAt`, `emailNormalized` (único nullable), `emailVerifiedAt`, `googleSub` (único nullable), `fullName`, `avatarUrl`, `createdAt`, `updatedAt`.
- [ ] **Modelo `CustomerAddress` (`customer_addresses`):**
  - Direcciones guardadas vinculadas a `customerAccountId` (`label`, `recipientName`, `phone`, `country`, `department`, `province`, `district`, `addressLine`, `reference`, `postalCode`, `isDefault`).
- [ ] **Modelo `CustomerOtpChallenge` (`customer_otp_challenges`):**
  - `id`, `storeId` (contexto de solicitud), `channel` (`whatsapp` | `email`), `destination`, `codeHash` (SHA-256 con salt/secreto), `attempts`, `maxAttempts` (ej. 5), `expiresAt` (TTL 5–10 min), `consumedAt`, `ipHash`, `createdAt`.
- [ ] **Modelo `CustomerSession` (`customer_sessions`):**
  - Refresh tokens rotables (`tokenHash`, `customerAccountId`, `storeId`, `expiresAt`, `revokedAt`, `userAgent`, `ipHash`).
- [ ] **Actualizar `StoreCustomer`:**
  - Agregar `customerAccountId String?` con relación a `CustomerAccount` e índice único parcial/compuesto `(storeId, customerAccountId)` cuando no es nulo, para enlazar un comprador global a cada tienda sin duplicar contactos.
- [ ] **Actualizar `StoreApiKey`:**
  - Agregar `keyType` (`'secret' | 'publishable'`, prefijos `sk_live_` y `pk_live_`) y `allowedOrigins String[]` (orígenes CORS permitidos para `pk_live_`).
  - Nota: la `pk_live_` sí puede guardarse legible o recuperable para copiarla al frontend del comercio, mientras la `sk_live_` sigue almacenando solo `keyHash` SHA-256.
- [ ] **Seguridad BD:**
  - Activar **RLS** en todas las tablas nuevas (`REVOKE ALL` para `anon`/`authenticated`; acceso solo desde backend Prisma) siguiendo `prisma/tests/rls_security_test.sql` y `tenant_isolation_test.sql`.
  - Actualizar borrado permanente de tienda (`adminSaasRepo.ts`) si existen registros vinculados por `storeId` (`CustomerOtpChallenge`, `CustomerSession`, etc.) sin borrar cuentas globales `CustomerAccount` usadas en otras tiendas.

### Fase 2 — Llaves Públicas (`pk_live_`) y Gestión en el Panel
- [ ] Extender **Configuración → Claves API** (`src/views/settings/BusinessConfigView.tsx` y `server/modules/store_settings/`) para distinguir:
  - **Llave Pública de Storefront (`pk_live_...`):** uso seguro en navegador / frontend de webs generadas por IA, asociada a una lista de **Orígenes Permitidos** (`https://mitienda.com`, `http://localhost:3000`, etc.).
  - **Llave Secreta (`sk_live_...`):** uso exclusivo en servidor / backend / MCP de administración.
- [ ] Mostrar estado de configuración de orígenes permitidos y snippet rápido de conexión.

### Fase 3 — Nuevo Módulo Backend `storefront_api` (`/api/storefront/v1/*`)
Crear módulo siguiendo el contrato de 5 capas en `server/modules/storefront_api/` y registrarlo en `server/modules/index.ts` (y eximir sus rutas públicas del middleware de sesión de dashboard en `authService.ts`, usando su propio middleware de `Publishable Key` + `Customer JWT`).

- [ ] **Middleware de Storefront (`requirePublishableKey` + CORS dinámico):**
  - Lee header `x-lidini-key: pk_live_...`.
  - Resuelve la tienda activa (`storeId`, verifica que no esté suspendida ni archivada).
  - Valida `Origin` contra `allowedOrigins` configurados en esa llave (en desarrollo local permitir `localhost` si está habilitado en la llave).
- [ ] **Endpoints Públicos de Catálogo y Tienda:**
  - `GET /api/storefront/v1/store` (nombre, moneda, métodos de pago públicos, métodos/zonas de envío, horarios).
  - `GET /api/storefront/v1/products` y `GET /api/storefront/v1/products/:id` (categorías, variantes, promociones activas, stock disponible sin exponer costos ni métricas internas).
- [ ] **Endpoints Headless de Autenticación del Comprador:**
  - `POST /api/storefront/v1/auth/otp/send` (`channel: 'whatsapp' | 'email'`, `destination`, `turnstileToken?`) — con rate-limiting estricto por IP y destino.
  - `POST /api/storefront/v1/auth/otp/verify` — valida código, hace *upsert* de `CustomerAccount`, enlaza/crea `StoreCustomer` en ese `storeId`, y devuelve `accessToken` (**Customer JWT** corto, ej. 15–60 min) + `refreshToken` (o cookie HttpOnly según flujo).
  - `POST /api/storefront/v1/auth/google` — intercambia ID token / OAuth callback de Google hacia `CustomerAccount` + `StoreCustomer`.
  - `POST /api/storefront/v1/auth/refresh` y `POST /api/storefront/v1/auth/logout`.
- [ ] **Endpoints Autenticados del Comprador (`requireCustomerAuth`):**
  - `GET /api/storefront/v1/me` y `PATCH /api/storefront/v1/me` (perfil global + datos en esta tienda).
  - `GET / POST / PATCH / DELETE /api/storefront/v1/me/addresses` (direcciones guardadas reutilizables).
  - `GET /api/storefront/v1/my-orders` y `GET /api/storefront/v1/my-orders/:orderId` (historial y estado en tiempo real **filtrado estrictamente por `storeId` y `customerId`**).
  - `POST /api/storefront/v1/orders` (checkout autenticado o invitado vinculado a `StoreCustomer` + cálculo de precios, promociones y totales **100% en servidor** reutilizando `ordersService`).

### Fase 4 — Capa SSO "Continuar con Lidini" (OAuth 2.0 + PKCE)
- [ ] Pantalla central de login/consentimiento en Lidini (ej. `/oauth/authorize` mostrando el nombre y logo de la tienda solicitante).
- [ ] Flujo estándar **OAuth 2.0 Authorization Code + PKCE** (sin client secret en el frontend) usando la misma tabla `CustomerAccount` y emitiendo el mismo **Customer JWT** scoped al `storeId` de la tienda.
- [ ] Portal unificado opcional para el comprador (ej. "Mis compras en tiendas Lidini") respetando siempre la privacidad de cada tienda.

### Fase 5 — Ecosistema para IA: MCP Server + `SKILL.md` + Mini-SDK
- [ ] **MCP Server de Lidini (remoto HTTP/SSE o paquete CLI `npx @lidini/mcp`):**
  - Autenticado con la cuenta/token del comercio o `sk_live_`.
  - Tools sugeridas:
    - `lidini_get_store_overview`: moneda, métodos de pago, envíos y dominios.
    - `lidini_list_products_and_categories`: estructura real de catálogo, variantes y precios para que la IA diseñe con datos reales.
    - `lidini_get_or_create_publishable_key`: obtiene o crea la `pk_live_` y agrega orígenes (`localhost`, dominio de Vercel, etc.).
    - `lidini_get_api_contracts`: devuelve endpoints y tipos TypeScript actualizados de `/api/storefront/v1/*`.
- [ ] **Skill Oficial para Tiendas (`SKILL.md`):**
  - Guía lista para copiar o descargar desde el panel de Lidini (**Integraciones / Claves API**).
  - Incluye: variables de entorno (`VITE_LIDINI_PUBLISHABLE_KEY` / `NEXT_PUBLIC_LIDINI_PUBLISHABLE_KEY`), cliente fetch/SDK ligero, flujo exacto de login OTP + Google, manejo de carrito, creación de pedido y vista "Mis pedidos".
  - Reglas explícitas para la IA del usuario (nunca usar `sk_live_` en frontend, nunca confiar en precios enviados desde el cliente, persistir sesión correctamente).
- [ ] **Mini-SDK ligero (opcional recomendado: `@lidini/storefront-sdk` o archivo template en la Skill):**
  - Wrapper tipado (`lidini.auth.*`, `lidini.catalog.*`, `lidini.orders.*`) para evitar que cada IA reinvente refresh de tokens o manejo de errores.

---

## 5. Reglas de Seguridad No Negociables

1. **Aislamiento de tokens:** el **Customer JWT** debe firmarse con `aud: 'lidini-storefront-customer'` y secreto/claim separado; los middlewares del dashboard (`requireAuth`, `requireStore`, `requireAdmin`) deben rechazarlo siempre.
2. **Aislamiento de llaves:** `pk_live_` solo accede a `/api/storefront/v1/*` públicos/comprador; nunca a rutas `/api/orders`, `/api/products/*` de escritura ni `/api/store/settings`.
3. **Protección anti-abuso en OTP:**
   - Rate limit por IP, por destino y por `storeId` antes de enviar WhatsApp/Email.
   - Hash del OTP en BD + máximo 5 intentos + expiración de 5–10 minutos + invalidación tras uso.
   - Protección Turnstile/Captcha recomendada en producción.
4. **Checkout Server-Authoritative:** al crear pedidos en `/api/storefront/v1/orders`, los precios unitarios, descuentos de promociones y totales se calculan en servidor desde PostgreSQL, jamás confiando en el total enviado por el cliente.
5. **Privacidad cross-store:** al consultar `GET /my-orders`, filtrar siempre por `storeId = req.storefrontStore.id` AND `customerId = req.storefrontCustomer.id`. Un comercio nunca debe poder descubrir en qué otras tiendas compra un usuario.

---

## 6. Decisiones por Confirmar al Retomar en la Siguiente Sesión

Antes de escribir código de la Fase 1 y Fase 3, confirmar con el usuario:

1. **Canales de OTP para compradores en el lanzamiento inicial:**
   - ¿Solo **WhatsApp** (aprovechando Evolution Go ya integrado), solo **Email**, o **ambos**?
   - Si se incluye **Email OTP**, definir proveedor transaccional (Resend, Postmark, SMTP o Supabase Email) y variables de entorno correspondientes.
2. **Almacenamiento de sesión en webs externas (dominios distintos a `lidini.com`):**
   - Bearer token (`Authorization: Bearer <customerJwt>`) + refresh rotation en cliente (ideal para CORS multi-dominio simple en Vercel/Netlify/local), frente a cookies cross-site. *(Recomendado empezar con Bearer Customer JWT + Refresh Token endpoint).*
3. **Entrega del MCP:**
   - ¿MCP remoto alojado dentro de Lidini (`/api/mcp` con token del comercio) o paquete npm `npx` conectado a la API de Lidini?
