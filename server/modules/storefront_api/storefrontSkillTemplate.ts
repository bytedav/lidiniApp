export interface StorefrontSkillContext {
  baseUrl: string;
  storeSlug?: string | null;
  storeName?: string | null;
  currency?: string | null;
  publishableKey?: string | null;
}

export function buildStorefrontSdkSource(defaultBaseUrl = 'https://app.lidini.com'): string {
  return `// lib/lidiniClient.ts — SDK ligero para Storefronts Headless en Lidini
export interface LidiniClientOptions {
  baseUrl?: string;
  publishableKey: string;
  getTokens?: () => { accessToken?: string | null; refreshToken?: string | null } | null;
  setTokens?: (tokens: { accessToken: string; refreshToken: string } | null) => void;
}

export interface LidiniCustomerAddress {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  country: string;
  department: string;
  province: string;
  district: string;
  addressLine: string;
  reference: string;
  postalCode: string;
  isDefault: boolean;
}

export interface LidiniCreateOrderPayload {
  items: Array<{
    productId: string;
    quantity: number;
    variantOptionIds?: string[];
  }>;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  customerDocType?: string;
  customerDocNumber?: string;
  paymentMethod?: string;
  deliveryMethod?: string;
  shippingCarrier?: string;
  shippingAddress?: string;
  shippingDistrict?: string;
  shippingCity?: string;
  shippingRegion?: string;
  deliveryInstructions?: string;
  couponCode?: string;
  promotionId?: string;
  notes?: string;
}

export function createLidiniClient(opts: LidiniClientOptions) {
  const baseUrl = (opts.baseUrl || '${defaultBaseUrl}').replace(/\\/+$/, '');
  const publishableKey = opts.publishableKey;
  let memoryTokens: { accessToken?: string | null; refreshToken?: string | null } = {};

  const readTokens = () => (opts.getTokens ? opts.getTokens() : memoryTokens) || {};
  const writeTokens = (tokens: { accessToken: string; refreshToken: string } | null) => {
    memoryTokens = tokens || {};
    if (opts.setTokens) opts.setTokens(tokens);
  };

  async function request<T = any>(
    path: string,
    init: RequestInit & { auth?: boolean; retryOn401?: boolean } = {}
  ): Promise<T> {
    const { auth = false, retryOn401 = true, ...fetchInit } = init;
    const headers = new Headers(fetchInit.headers || {});
    headers.set('x-lidini-key', publishableKey);
    if (fetchInit.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (auth) {
      const { accessToken } = readTokens();
      if (accessToken) {
        headers.set('Authorization', \`Bearer \${accessToken}\`);
      }
    }

    const res = await fetch(\`\${baseUrl}/api/storefront/v1\${path}\`, {
      ...fetchInit,
      headers,
    });

    if (res.status === 401 && auth && retryOn401) {
      const { refreshToken } = readTokens();
      if (refreshToken) {
        const refreshed = await fetch(\`\${baseUrl}/api/storefront/v1/auth/refresh\`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-lidini-key': publishableKey,
          },
          body: JSON.stringify({ refreshToken }),
        });
        if (refreshed.ok) {
          const data = await refreshed.json();
          if (data?.accessToken && data?.refreshToken) {
            writeTokens({
              accessToken: data.accessToken,
              refreshToken: data.refreshToken,
            });
            return request<T>(path, { ...init, retryOn401: false });
          }
        }
        writeTokens(null);
      }
    }

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error || \`HTTP \${res.status}\`);
    }
    return json as T;
  }

  return {
    catalog: {
      getStore: () => request('/store'),
      listProducts: (params?: { category?: string; search?: string; featured?: boolean }) => {
        const qs = new URLSearchParams();
        if (params?.category) qs.set('category', params.category);
        if (params?.search) qs.set('search', params.search);
        if (params?.featured) qs.set('featured', 'true');
        const q = qs.toString();
        return request(\`/products\${q ? \`?\${q}\` : ''}\`);
      },
      getProduct: (id: string) => request(\`/products/\${encodeURIComponent(id)}\`),
    },
    auth: {
      sendOtp: (channel: 'whatsapp' | 'email', destination: string) =>
        request('/auth/otp/send', {
          method: 'POST',
          body: JSON.stringify({ channel, destination }),
        }),
      verifyOtp: async (
        channel: 'whatsapp' | 'email',
        destination: string,
        code: string,
        fullName?: string
      ) => {
        const data = await request('/auth/otp/verify', {
          method: 'POST',
          body: JSON.stringify({ channel, destination, code, fullName }),
        });
        if (data?.accessToken && data?.refreshToken) {
          writeTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
        }
        return data;
      },
      loginWithGoogleIdToken: async (idToken: string) => {
        const data = await request('/auth/google', {
          method: 'POST',
          body: JSON.stringify({ idToken }),
        });
        if (data?.accessToken && data?.refreshToken) {
          writeTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
        }
        return data;
      },
      exchangeOAuthCode: async (params: {
        code: string;
        codeVerifier: string;
        redirectUri: string;
      }) => {
        const data = await request('/oauth/token', {
          method: 'POST',
          body: JSON.stringify({
            grant_type: 'authorization_code',
            code: params.code,
            code_verifier: params.codeVerifier,
            client_id: publishableKey,
            redirect_uri: params.redirectUri,
          }),
        });
        if (data?.accessToken && data?.refreshToken) {
          writeTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
        }
        return data;
      },
      buildContinueWithLidiniUrl: async (redirectUri: string, state?: string) => {
        const bytes = new Uint8Array(32);
        crypto.getRandomValues(bytes);
        const toBase64Url = (buf: Uint8Array) =>
          btoa(String.fromCharCode(...buf)).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
        const codeVerifier = toBase64Url(bytes);
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
        const codeChallenge = toBase64Url(new Uint8Array(digest));
        const qs = new URLSearchParams({
          client_id: publishableKey,
          redirect_uri: redirectUri,
          response_type: 'code',
          code_challenge: codeChallenge,
          code_challenge_method: 'S256',
          ...(state ? { state } : {}),
        });
        return {
          authorizeUrl: \`\${baseUrl}/oauth/authorize?\${qs.toString()}\`,
          codeVerifier,
        };
      },
      logout: async () => {
        const { refreshToken } = readTokens();
        try {
          await request('/auth/logout', {
            method: 'POST',
            body: JSON.stringify({ refreshToken }),
          });
        } finally {
          writeTokens(null);
        }
      },
    },
    account: {
      getProfile: () => request('/me', { auth: true }),
      updateProfile: (patch: {
        fullName?: string;
        email?: string;
        phone?: string;
        docType?: string;
        docNumber?: string;
      }) =>
        request('/me', {
          method: 'PATCH',
          auth: true,
          body: JSON.stringify(patch),
        }),
      listAddresses: () => request<{ addresses: LidiniCustomerAddress[] }>('/me/addresses', { auth: true }),
      createAddress: (payload: Omit<LidiniCustomerAddress, 'id'>) =>
        request('/me/addresses', {
          method: 'POST',
          auth: true,
          body: JSON.stringify(payload),
        }),
      updateAddress: (id: string, payload: Partial<LidiniCustomerAddress>) =>
        request(\`/me/addresses/\${encodeURIComponent(id)}\`, {
          method: 'PATCH',
          auth: true,
          body: JSON.stringify(payload),
        }),
      deleteAddress: (id: string) =>
        request(\`/me/addresses/\${encodeURIComponent(id)}\`, {
          method: 'DELETE',
          auth: true,
        }),
      listMyOrders: (params?: { limit?: number; offset?: number }) => {
        const qs = new URLSearchParams();
        if (params?.limit) qs.set('limit', String(params.limit));
        if (params?.offset) qs.set('offset', String(params.offset));
        const q = qs.toString();
        return request(\`/my-orders\${q ? \`?\${q}\` : ''}\`, { auth: true });
      },
      getMyOrder: (orderId: string) =>
        request(\`/my-orders/\${encodeURIComponent(orderId)}\`, { auth: true }),
    },
    orders: {
      createOrder: (payload: LidiniCreateOrderPayload) =>
        request('/orders', {
          method: 'POST',
          auth: Boolean(readTokens().accessToken),
          body: JSON.stringify(payload),
        }),
    },
  };
}
`;
}

export function buildStorefrontSkillMarkdown(ctx: StorefrontSkillContext): string {
  const baseUrl = (ctx.baseUrl || 'https://app.lidini.com').replace(/\/+$/, '');
  const storeSlug = ctx.storeSlug || 'mi-tienda';
  const storeName = ctx.storeName || storeSlug;
  const currency = ctx.currency || 'PEN';
  const pk = ctx.publishableKey || 'pk_live_REEMPLAZA_CON_TU_LLAVE_PUBLICA';
  const sdkCode = buildStorefrontSdkSource(baseUrl);

  return `---
name: lidini-headless-storefront
description: Guía oficial para construir un storefront headless (React, Next.js, Vite, Astro) conectado al backend multi-tenant de Lidini (${storeName}).
---

# Skill Oficial — Storefront Headless de Lidini (${storeName})

Esta guía define el contrato exacto para conectar una vitrina web externa a la tienda **${storeName}** (\`${storeSlug}\`, moneda \`${currency}\`) usando **Storefront API v1** y autenticación de compradores.

## 1. Reglas de Seguridad Obligatorias

1. **NUNCA uses \`sk_live_...\` ni credenciales de administrador en código frontend o navegador.**
   - En navegador (\`Vite\`, \`Next.js Client Components\`, \`React\`) usa **únicamente** la llave pública \`pk_live_...\` en el header \`x-lidini-key\`.
2. **Orígenes permitidos (CORS):**
   - Cada \`pk_live_...\` solo acepta peticiones desde los orígenes configurados en **Configuración → Claves API** (ej. \`http://localhost:3000\`, \`https://mitienda.com\`).
3. **Checkout 100% Server-Authoritative:**
   - **NUNCA** envíes ni confíes en totales o precios calculados en el cliente.
   - Al llamar a \`POST /api/storefront/v1/orders\`, envía únicamente \`items: [{ productId, quantity, variantOptionIds }]\` y \`couponCode\` opcional. Lidini calcula precios, variantes, mayoristas, promociones, envío e importe final directamente desde PostgreSQL.
4. **Aislamiento de sesión de comprador:**
   - El token \`accessToken\` devuelto por \`/auth/otp/verify\`, \`/auth/google\` o \`/oauth/token\` es un **Customer JWT** scoped exclusivamente al comprador dentro de esta tienda.
   - Usa \`POST /api/storefront/v1/auth/refresh\` automáticamente cuando recibas \`401\`.
5. **Privacidad de pedidos:**
   - Para mostrar historial en "Mis pedidos", llama siempre a \`GET /api/storefront/v1/my-orders\` con el \`Authorization: Bearer <accessToken>\` del comprador.

## 2. Variables de Entorno del Proyecto Web

\`\`\`env
# Vite / React
VITE_LIDINI_API_URL=${baseUrl}
VITE_LIDINI_PUBLISHABLE_KEY=${pk}

# Next.js
NEXT_PUBLIC_LIDINI_API_URL=${baseUrl}
NEXT_PUBLIC_LIDINI_PUBLISHABLE_KEY=${pk}
\`\`\`

## 3. Contratos de Endpoints (\`${baseUrl}/api/storefront/v1/*\`)

Todas las peticiones requieren header:
\`x-lidini-key: ${pk}\`

### Catálogo y Configuración Pública
- \`GET /api/storefront/v1/store\` → Datos públicos de tienda, moneda, horarios, zonas/métodos de envío y métodos de pago públicos.
- \`GET /api/storefront/v1/products?category=&search=&featured=\` → Lista productos disponibles, categorías, variantes, tramos mayoristas y promociones activas.
- \`GET /api/storefront/v1/products/:id\` → Detalle completo de un producto.

### Autenticación Headless del Comprador (Marca Blanca)
- \`POST /api/storefront/v1/auth/otp/send\`
  - Body: \`{ "channel": "whatsapp" | "email", "destination": "+51999888777" }\`
- \`POST /api/storefront/v1/auth/otp/verify\`
  - Body: \`{ "channel": "whatsapp" | "email", "destination": "+51999888777", "code": "123456", "fullName"?: "Nombre" }\`
  - Respuesta: \`{ "accessToken", "refreshToken", "expiresIn", "customer": { ... } }\`
- \`POST /api/storefront/v1/auth/google\`
  - Body: \`{ "idToken": "<Google Identity Services ID token>" }\`
- \`POST /api/storefront/v1/auth/refresh\`
  - Body: \`{ "refreshToken": "..." }\` (rotación segura de un solo uso)
- \`POST /api/storefront/v1/auth/logout\`
  - Body: \`{ "refreshToken": "..." }\`

### Botón Opcional "Continuar con Lidini" (OAuth 2.0 + PKCE)
1. Genera \`code_verifier\` y \`code_challenge = base64url(sha256(code_verifier))\` (\`S256\`).
2. Redirige al comprador a:
   \`${baseUrl}/oauth/authorize?client_id=${pk}&redirect_uri=<TU_CALLBACK_HTTPS>&response_type=code&code_challenge=<CHALLENGE>&code_challenge_method=S256&state=<RANDOM>\`
3. En tu callback, intercambia el \`code\`:
   \`POST /api/storefront/v1/oauth/token\` con \`{ "grant_type": "authorization_code", "code", "code_verifier", "client_id": "${pk}", "redirect_uri" }\`.

### Perfil, Direcciones y Pedidos (\`Authorization: Bearer <accessToken>\`)
- \`GET /api/storefront/v1/me\`
- \`PATCH /api/storefront/v1/me\`
- \`GET /api/storefront/v1/me/addresses\`
- \`POST /api/storefront/v1/me/addresses\`
- \`PATCH /api/storefront/v1/me/addresses/:id\`
- \`DELETE /api/storefront/v1/me/addresses/:id\`
- \`GET /api/storefront/v1/my-orders\`
- \`GET /api/storefront/v1/my-orders/:orderId\`
- \`POST /api/storefront/v1/orders\` *(funciona tanto autenticado con Bearer como en modo invitado)*

## 4. Mini-SDK Oficial (\`lib/lidiniClient.ts\`)

Copia este cliente tipado en tu proyecto para evitar errores con headers o rotación de tokens:

\`\`\`ts
${sdkCode}
\`\`\`
`;
}
