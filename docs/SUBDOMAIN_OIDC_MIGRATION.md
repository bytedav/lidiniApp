# Arquitectura de Hosts y Proveedor OIDC / OAuth 2.1 (`lidiniApp`)

> **Estado actual (actualizado):** Se consolidaron los subdominios de plataforma (`accounts.*`, `app.*`, `admin.*`, `web.*`, `orders.*`) en el **dominio raíz (`https://lidini.com`)**, manteniendo únicamente **`https://api.lidini.com`** para APIs públicas, webhooks y MCP (ver `lib/hostConfig.ts` y `server/middleware/hostRouter.ts`).

Este documento conserva la referencia histórica de la separación OIDC / OAuth 2.1 dentro del repositorio único (Express + Vite React SPA), adaptada al dominio raíz (`OAUTH_ISSUER=https://lidini.com`).

---

## 1. Mapa de subdominios

| Subdominio (Prod) | Desarrollo local (`localhost:3000`) | Responsabilidad |
|---|---|---|
| `accounts.lidini.com` | `accounts.localhost:3000` | Proveedor único de identidad (OIDC / OAuth 2.1), login, registro, recuperación, verificación de email, `/authorize`, `/oauth/authorize` (también para clientes storefront `pk_live_`), `/consent`, `/settings` (MFA TOTP, sesiones activas, apps conectadas), `/.well-known/openid-configuration`, `/oauth/end_session`, callback Google OAuth. |
| `app.lidini.com` | `app.localhost:3000` | Panel de dueños y staff. Cliente OAuth 2.1 de primera parte (`lidini-app`, sin pantalla de consentimiento) con cookie local host-only (`lidini_app_session`). Bloquea con `HTTP 404` rutas externas de IdP, OAuth, MCP, webhooks y Storefront API. |
| `admin.lidini.com` | `admin.localhost:3000` | Panel Super Admin. Cliente OAuth 2.1 de primera parte (`lidini-admin`), cookie host-only (`lidini_admin_session`), validación en servidor de rol `super_admin`, MFA TOTP obligatorio y reautenticación reciente (`<= 15 min`). |
| `api.lidini.com` | `api.localhost:3000` | Servidor MCP (`/mcp` -> `/api/mcp`), `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/oauth/token`, `/oauth/userinfo`, `/oauth/jwks`, `/oauth/register` (DCR RFC 7591), `/oauth/revoke`, API storefront (`/api/storefront/v1/*`) y webhooks. |

> **Nota sobre storefronts**: Los subdominios de tiendas (`*.lidini.com`) y dominios personalizados (`store_domains`) siguen resolviéndose normalmente con aislamiento total respecto a rutas de `/admin`, `/dashboard`, `/api/idp/*` y `/api/oauth/*`. El flujo OAuth PKCE de compradores (`pk_live_`) se aloja exclusivamente en `accounts.lidini.com/oauth/authorize` (canje de código en `api.lidini.com/api/storefront/v1/oauth/token`).

---

## 2. Árbol de carpetas clave (reorganización modular)

```text
├── lib/
│   ├── hostConfig.ts                 # Parser de Host (ignora puerto y www.), Env URLs y clientes 1P
│   └── reserved.ts                   # Subdominios reservados (incluye "accounts")
├── prisma/
│   ├── schema.prisma                 # AccountRole, MFA en User y modelos OIDC/OAuth 2.1
│   └── migrations/
│       └── 20261202000000_oidc_idp_subdomain_split/
│           └── migration.sql         # Tablas OIDC + seed de lidini-app y lidini-admin
├── server/
│   ├── config/env.ts                 # Carga de OAUTH_ISSUER, ACCOUNTS_URL, APP_URL, ADMIN_URL, API_URL
│   ├── core/hotPublicFastify.ts      # Defer de accounts.*, admin.* y app.* al middleware Express
│   ├── middleware/
│   │   └── hostRouter.ts             # Reescritura por Host, aislamiento 404 y headers HSTS/CSP/XFO
│   └── modules/
│       ├── auth/
│       │   ├── authService.ts        # Verificación host-only + super_admin + MFA + 15m reauth + audit log
│       │   └── googleOAuthService.ts # Flujo Google OAuth directo con soporte purpose="idp_oidc"
│       ├── mcp/
│       │   ├── mcpRouter.ts          # /.well-known/oauth-protected-resource, authorization-server y 401
│       │   └── mcpService.ts         # Verificación dual RS256 OIDC + tokens MCP legados
│       └── oidc/
│           ├── index.ts
│           ├── oidcCrypto.ts         # PKCE S256, TOTP RFC 6238, RS256 JWT/JWK, cifrado AES-GCM / HMAC
│           ├── oidcRepo.ts           # Persistencia Prisma + fallback en memoria para pruebas sin DB
│           ├── oidcService.ts        # Emisión/rotación de tokens, consentimientos, discovery y cookies
│           └── oidcRouter.ts         # /api/idp/*, /api/oauth/*, /oauth/end_session, /api/auth/oidc/*
├── src/
│   ├── lib/hostGroup.ts              # Resolución cliente de grupo (accounts | app | admin | preview)
│   └── groups/
│       ├── accounts/                 # Grupo UI de accounts.lidini.com
│       │   ├── AccountsGroupRoot.tsx
│       │   ├── AccountsLayout.tsx    # Branding verificable anti-phishing
│       │   ├── SignInPage.tsx        # Password + TOTP MFA + Google OAuth
│       │   ├── RegisterPage.tsx
│       │   ├── ForgotPasswordPage.tsx
│       │   ├── ResetPasswordPage.tsx
│       │   ├── VerifyEmailPage.tsx
│       │   ├── AuthorizePage.tsx     # /authorize: login, setup MFA inline, reauth y consentimiento
│       │   ├── ConsentView.tsx
│       │   └── AccountSettingsPage.tsx
│       ├── app/
│       │   └── AppOidcGate.tsx       # Redirección OIDC automática en app.lidini.com
│       └── admin/
│           └── AdminGroupRoot.tsx    # Shell aislado para admin.lidini.com (super_admin + MFA)
└── docs/
    └── SUBDOMAIN_OIDC_MIGRATION.md
```

---

## 3. Migración SQL y tablas nuevas

Archivo: `prisma/migrations/20261202000000_oidc_idp_subdomain_split/migration.sql`

- **`users`**: agrega `account_role` (`owner` | `staff` | `customer` | `super_admin`), `mfa_enabled`, `mfa_secret_encrypted`, `mfa_verified_at` y `email_verified_at`.
- **`oauth_clients`**: `client_id`, `client_secret_hash`, `redirect_uris`, `post_logout_redirect_uris`, `name`, `logo_url`, `first_party`, `allowed_scopes`, `is_active`. Incluye seed idempotente de **`lidini-app`** y **`lidini-admin`**.
- **`idp_sessions`**: sesiones del IdP en `accounts.lidini.com` (`token_hash`, `amr`, `auth_time`, `mfa_verified_at`, `expires_at`, `revoked_at`).
- **`oauth_authorization_codes`**: códigos de un solo uso con expiración de 60 s, PKCE `code_challenge` (`S256`), `nonce`, `state`, `scope`, `resource`, `consumed_at`.
- **`oauth_tokens`**: tokens OAuth 2.1 (`access_token_hash`, `refresh_token_hash` con rotación por familia, `revoked_at`).
- **`oauth_consents`**: consentimientos otorgados por usuario y cliente (`store_id`, `scopes`, `revoked_at`).
- **`oidc_signing_keys`**: claves RSA (`RS256`) para firma de `id_token` y `access_token` JWT publicados en `/oauth/jwks`.
- **`oauth_audit_logs`**: auditoría inmutable para emisión/revocación de tokens, registro dinámico de clientes, inicios de sesión y mutaciones de `admin.lidini.com`.

Ejecutar en producción antes de desplegar el tráfico:
```bash
npx prisma migrate deploy
```

---

## 4. Configuración DNS, Hosting, Variables de Entorno y Google Cloud Console

### A. Registros DNS (`lidini.com`)
Configura 4 registros `CNAME` apuntando al hostname asignado por tu proveedor (Vercel, Cloud Run Load Balancer o Cloudflare Proxy):

| Tipo | Nombre / Host | Valor / Destino | Proxy / TLS |
|---|---|---|---|
| `CNAME` | `accounts` | `<tu-destino-hosting>` (ej. `cname.vercel-dns.com` o LB) | TLS estricto (HTTPS) |
| `CNAME` | `app` | `<tu-destino-hosting>` | TLS estricto (HTTPS) |
| `CNAME` | `admin` | `<tu-destino-hosting>` | TLS estricto (HTTPS) |
| `CNAME` | `api` | `<tu-destino-hosting>` | TLS estricto (HTTPS) |

### B. Variables de entorno obligatorias en producción
```env
OAUTH_ISSUER="https://accounts.lidini.com"
ACCOUNTS_URL="https://accounts.lidini.com"
NEXT_PUBLIC_APP_URL="https://app.lidini.com"
APP_URL="https://app.lidini.com"
ADMIN_URL="https://admin.lidini.com"
API_URL="https://api.lidini.com"
WEBHOOK_BASE_URL="https://api.lidini.com"
OIDC_ENCRYPTION_SECRET="<secreto-aleatorio-de-64-caracteres>"
ALLOWED_CORS_ORIGINS="https://app.lidini.com,https://admin.lidini.com,https://accounts.lidini.com"
```
> **Importante**: `OAUTH_ISSUER` debe fijarse como `https://accounts.lidini.com` desde el inicio y no modificarse posteriormente para no invalidar tokens ni discovery de clientes MCP/OIDC.

### C. Cambios en Google Cloud Console (OAuth 2.0 Client)
En **APIs & Services -> Credentials -> OAuth 2.0 Client IDs**:
1. **Authorized JavaScript origins**:
   - `https://accounts.lidini.com`
   - `http://accounts.localhost:3000` (solo desarrollo)
2. **Authorized redirect URIs**:
   - `https://accounts.lidini.com/api/auth/google/callback`
   - `http://accounts.localhost:3000/api/auth/google/callback` (solo desarrollo)
3. En **Supabase Dashboard -> Authentication -> URL Configuration**:
   - `Site URL`: `https://accounts.lidini.com`
   - `Redirect URLs`: añadir `https://accounts.lidini.com/reset-password`, `https://accounts.lidini.com/verify-email` y `https://accounts.lidini.com/auth/callback`.

---

## 5. Checklist de pruebas manuales (QA)

1. **Aislamiento cruzado por subdominio (HTTP 404)**
   - `GET https://app.lidini.com/admin` -> debe responder `404`.
   - `GET https://app.lidini.com/signin` -> debe responder `404`.
   - `GET https://admin.lidini.com/dashboard` -> debe responder `404`.
   - `GET https://accounts.lidini.com/dashboard` -> debe responder `404`.
   - `GET https://api.lidini.com/signin` -> debe responder `404`.
2. **Flujo OIDC de primera parte en `app.lidini.com`**
   - Abrir `app.lidini.com` sin cookie -> redirección automática a `accounts.lidini.com/authorize?client_id=lidini-app&...&code_challenge_method=S256`.
   - Iniciar sesión -> emisión de código (sin pantalla de consentimiento) -> callback en `app.lidini.com/api/auth/oidc/callback` -> creación de cookie host-only `lidini_app_session` (`HttpOnly`, `Secure`, `SameSite=Lax`, sin `Domain`).
3. **Flujo OIDC Super Admin + MFA en `admin.lidini.com`**
   - Intentar entrar con usuario `owner` -> bloqueado con `HTTP 403`.
   - Entrar con usuario `super_admin` sin MFA -> solicita enrolamiento QR TOTP obligatorio en `/authorize`.
   - Entrar con `super_admin` + MFA -> valida `auth_time <= 15m` y crea cookie `lidini_admin_session`.
   - Esperar >15 min (o probar token viejo) -> acciones mutantes responden `401 { reauthRequired: true }`.
4. **Cierre de sesión único (`end_session`)**
   - Cerrar sesión en `app.lidini.com` -> limpia `lidini_app_session` y redirige a `accounts.lidini.com/oauth/end_session` revocando la sesión IdP.
5. **MCP y clientes de terceros en `api.lidini.com`**
   - `GET https://accounts.lidini.com/.well-known/openid-configuration` -> `issuer === "https://accounts.lidini.com"`.
   - `GET https://api.lidini.com/.well-known/oauth-protected-resource` -> `authorization_servers: ["https://accounts.lidini.com"]`.
   - `POST https://api.lidini.com/mcp` sin token -> `401` con `WWW-Authenticate: Bearer ..., resource_metadata="https://api.lidini.com/.well-known/oauth-protected-resource"`.
   - `POST https://api.lidini.com/oauth/register` (DCR) -> registra cliente -> `/authorize` en `accounts.lidini.com` muestra pantalla de consentimiento con nombre, logo y selector de tienda -> intercambio PKCE en `/oauth/token` + rotación en `refresh_token`.
6. **Aislamiento estricto sin redirecciones heredadas en `app.lidini.com`**
   - `GET https://app.lidini.com/oauth/authorize` -> responde `404`.
   - `POST https://app.lidini.com/api/mcp` -> responde `404`.
   - `GET https://app.lidini.com/api/storefront/v1/products` -> responde `404`.
7. **Headers de seguridad**
   - Verificar `X-Frame-Options: DENY`, `Strict-Transport-Security` (bajo HTTPS) y `Content-Security-Policy: ... frame-ancestors 'none'` en respuestas de `accounts.lidini.com` y `admin.lidini.com`.
