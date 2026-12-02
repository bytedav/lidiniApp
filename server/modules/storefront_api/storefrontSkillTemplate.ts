export interface StorefrontSkillContext {
  baseUrl: string;
  storeSlug?: string | null;
  storeName?: string | null;
  currency?: string | null;
  publishableKey?: string | null;
  includeSdk?: boolean;
}

export function buildStorefrontSdkSource(defaultBaseUrl = 'https://app.lidini.com'): string {
  return `// lib/lidiniClient.ts — SDK para Storefronts Headless en Lidini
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
  customerName?: string;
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
  billingType?: string;
  billingCountry?: string;
  billingName?: string;
  billingDocType?: string;
  billingDocNumber?: string;
  couponCode?: string;
  promotionId?: string;
  notes?: string;
  additionalFieldValues?: Record<string, unknown>;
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
      sendOtp: (channel: 'whatsapp' | 'email', destination: string, turnstileToken?: string) =>
        request('/auth/otp/send', {
          method: 'POST',
          body: JSON.stringify({ channel, destination, turnstileToken }),
        }),
      verifyOtp: async (params: {
        channel: 'whatsapp' | 'email';
        destination: string;
        code: string;
        fullName?: string;
      }) => {
        const data = await request('/auth/otp/verify', {
          method: 'POST',
          body: JSON.stringify(params),
        });
        if (data?.accessToken && data?.refreshToken) {
          writeTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
        }
        return data;
      },
      registerWithPassword: async (params: {
        identifier: string;
        password: string;
        fullName?: string;
      }) => {
        const data = await request('/auth/password/register', {
          method: 'POST',
          body: JSON.stringify(params),
        });
        if (data?.accessToken && data?.refreshToken) {
          writeTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
        }
        return data;
      },
      loginWithPassword: async (identifier: string, password: string) => {
        const data = await request('/auth/password/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password }),
        });
        if (data?.accessToken && data?.refreshToken) {
          writeTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
        }
        return data;
      },
      setPassword: (newPassword: string, currentPassword?: string) =>
        request('/auth/password/set', {
          method: 'POST',
          auth: true,
          body: JSON.stringify({ newPassword, currentPassword }),
        }),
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
  const includeSdk = ctx.includeSdk !== false;
  const sdkSection = includeSdk
    ? `\n## 4. Mini-SDK (\`lib/lidiniClient.ts\`)\n\n\`\`\`ts\n${buildStorefrontSdkSource(baseUrl)}\`\`\`\n`
    : '';

  return `---
name: lidini-headless-storefront
description: Contrato API y SDK para storefronts headless conectados a Lidini (${storeName}).
---

# Storefront Headless — ${storeName}

Tienda: \`${storeSlug}\` · Moneda: \`${currency}\` · Base URL: \`${baseUrl}\`

## 1. Reglas de Seguridad

1. En el frontend usa solo la llave pública \`pk_live_...\` en el header \`x-lidini-key\` (nunca \`sk_live_...\`).
2. Autoriza los orígenes CORS del storefront en **Integraciones → Storefront Headless**.
3. En \`POST /api/storefront/v1/orders\`, envía únicamente \`items\` (\`productId\`, \`quantity\`, \`variantOptionIds\`) y datos de entrega/facturación; el servidor calcula precios, descuentos, envío y totales.
4. Renueva sesiones expiradas (\`401\`) con \`POST /api/storefront/v1/auth/refresh\`.

## 2. Variables de Entorno

\`\`\`env
VITE_LIDINI_API_URL=${baseUrl}
VITE_LIDINI_PUBLISHABLE_KEY=${pk}

NEXT_PUBLIC_LIDINI_API_URL=${baseUrl}
NEXT_PUBLIC_LIDINI_PUBLISHABLE_KEY=${pk}
\`\`\`

## 3. Endpoints (\`${baseUrl}/api/storefront/v1/*\`)

Header obligatorio: \`x-lidini-key: ${pk}\`

### Catálogo
- \`GET /api/storefront/v1/store\`
- \`GET /api/storefront/v1/products?category=&search=&featured=\`
- \`GET /api/storefront/v1/products/:id\`

### Autenticación del Comprador
- **OAuth PKCE (recomendado):** incluye Google, OTP y contraseña desde \`${baseUrl}/oauth/authorize?client_id=${pk}&redirect_uri=<CALLBACK>&response_type=code&code_challenge=<S256>&code_challenge_method=S256\`, canjeando en \`POST /api/storefront/v1/oauth/token\`.
- \`POST /api/storefront/v1/auth/otp/send\` → \`{ channel: 'whatsapp' | 'email', destination, turnstileToken? }\`
- \`POST /api/storefront/v1/auth/otp/verify\` → \`{ channel, destination, code, fullName? }\`
- \`POST /api/storefront/v1/auth/google\` → \`{ idToken }\`
- \`POST /api/storefront/v1/auth/password/register\` → \`{ identifier, password, fullName? }\`
- \`POST /api/storefront/v1/auth/password/login\` → \`{ identifier, password }\`
- \`POST /api/storefront/v1/auth/password/set\` *(Bearer)* → \`{ newPassword, currentPassword? }\`
- \`POST /api/storefront/v1/auth/refresh\` → \`{ refreshToken }\`
- \`POST /api/storefront/v1/auth/logout\` → \`{ refreshToken? }\`

### Cuenta y Pedidos (\`Authorization: Bearer <accessToken>\`)
- \`GET | PATCH /api/storefront/v1/me\`
- \`GET | POST /api/storefront/v1/me/addresses\` · \`PATCH | DELETE /api/storefront/v1/me/addresses/:id\`
- \`GET /api/storefront/v1/my-orders\` · \`GET /api/storefront/v1/my-orders/:orderId\`
- \`POST /api/storefront/v1/orders\` *(Bearer opcional para compras como invitado)*
${sdkSection}`;
}
