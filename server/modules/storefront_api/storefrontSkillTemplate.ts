import { normalizePublicIntegrationOrigin } from '../../../lib/publicOrigin';

export interface StorefrontSkillContext {
  baseUrl: string;
  storeSlug?: string | null;
  storeName?: string | null;
  currency?: string | null;
  publishableKey?: string | null;
  includeSdk?: boolean;
}

export function buildStorefrontSdkSource(defaultBaseUrl = 'https://app.lidini.com'): string {
  const safeBaseUrl = normalizePublicIntegrationOrigin(defaultBaseUrl);
  return `// lib/lidiniClient.ts — SDK oficial para Storefronts Headless en Lidini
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
  /** Requerido en modo invitado; si hay sesión Bearer se autocompleta desde el perfil */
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
  additionalFieldValues?: Record<string, any>;
}

export interface LidiniCheckoutPreviewPayload {
  items: Array<{
    productId: string;
    quantity: number;
    variantOptionIds?: string[];
  }>;
  deliveryMethod?: string;
  shippingCarrier?: string;
  couponCode?: string;
  promotionId?: string;
  customerPhone?: string;
}

export function createLidiniClient(opts: LidiniClientOptions) {
  const baseUrl = (opts.baseUrl || '${safeBaseUrl}').replace(/\\/+$/, '');
  const publishableKey = opts.publishableKey;
  let memoryTokens: { accessToken?: string | null; refreshToken?: string | null } = {};
  let refreshInFlight: Promise<boolean> | null = null;

  const readTokens = () => (opts.getTokens ? opts.getTokens() : memoryTokens) || {};
  const writeTokens = (tokens: { accessToken: string; refreshToken: string } | null) => {
    memoryTokens = tokens || {};
    if (opts.setTokens) opts.setTokens(tokens);
  };

  async function refreshSessionTokens(): Promise<boolean> {
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async () => {
      const { refreshToken } = readTokens();
      if (!refreshToken) return false;
      try {
        const res = await fetch(\`\${baseUrl}/api/storefront/v1/auth/refresh\`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-lidini-key': publishableKey,
          },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) {
          writeTokens(null);
          return false;
        }
        const data = await res.json().catch(() => null);
        if (data?.accessToken && data?.refreshToken) {
          writeTokens({
            accessToken: data.accessToken,
            refreshToken: data.refreshToken,
          });
          return true;
        }
        writeTokens(null);
        return false;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
    return refreshInFlight;
  }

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
      const renewed = await refreshSessionTokens();
      if (renewed) {
        return request<T>(path, { ...init, retryOn401: false });
      }
    }

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error || \`HTTP \${res.status}\`);
    }
    return json as T;
  }

  return {
    baseUrl,
    publishableKey,
    catalog: {
      getStore: () => request('/store'),
      listProducts: (params?: { category?: string; brand?: string; search?: string; featured?: boolean }) => {
        const qs = new URLSearchParams();
        if (params?.category) qs.set('category', params.category);
        if (params?.brand) qs.set('brand', params.brand);
        if (params?.search) qs.set('search', params.search);
        if (params?.featured) qs.set('featured', 'true');
        const q = qs.toString();
        return request(\`/products\${q ? \`?\${q}\` : ''}\`);
      },
      getProduct: (id: string) => request(\`/products/\${encodeURIComponent(id)}\`),
    },
    auth: {
      isAuthenticated: () => Boolean(readTokens().accessToken || readTokens().refreshToken),
      refresh: () => refreshSessionTokens(),
      login: async (phone: string, password: string) => {
        const data = await request('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ phone, password }),
        });
        if (data?.accessToken && data?.refreshToken) {
          writeTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
        }
        return data;
      },
      registerSendOtp: (payload: { fullName: string; phone: string; password: string }) =>
        request('/auth/register/send-otp', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      registerVerify: async (phone: string, code: string) => {
        const data = await request('/auth/register/verify', {
          method: 'POST',
          body: JSON.stringify({ phone, code }),
        });
        if (data?.accessToken && data?.refreshToken) {
          writeTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
        }
        return data;
      },
      passwordResetSendOtp: (phone: string) =>
        request('/auth/password-reset/send-otp', {
          method: 'POST',
          body: JSON.stringify({ phone }),
        }),
      passwordResetVerify: async (phone: string, code: string, newPassword: string) => {
        const data = await request('/auth/password-reset/verify', {
          method: 'POST',
          body: JSON.stringify({ phone, code, newPassword }),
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
      previewCheckout: (payload: LidiniCheckoutPreviewPayload) =>
        request('/checkout/preview', {
          method: 'POST',
          auth: Boolean(readTokens().accessToken),
          body: JSON.stringify(payload),
        }),
      createOrder: (payload: LidiniCreateOrderPayload) =>
        request('/orders', {
          method: 'POST',
          auth: Boolean(readTokens().accessToken),
          body: JSON.stringify(payload),
        }),
      trackPublic: async (orderIdOrNumber: string) => {
        const res = await fetch(\`\${baseUrl}/api/orders/track/\${encodeURIComponent(orderIdOrNumber)}\`);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || \`HTTP \${res.status}\`);
        return json;
      },
    },
    visits: {
      track: async (customSessionKey?: string) => {
        try {
          let sessionKey = typeof customSessionKey === 'string' ? customSessionKey.trim() : '';
          if (!sessionKey && typeof window !== 'undefined') {
            const storageKey = \`lidini_visit_sid_\${publishableKey.slice(-10)}\`;
            const existing = window.sessionStorage?.getItem(storageKey);
            if (existing) {
              sessionKey = existing;
            } else {
              const generated =
                typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                  ? \`sid_\${crypto.randomUUID()}\`
                  : \`sid_\${Date.now().toString(36)}_\${Math.random().toString(36).slice(2, 10)}\`;
              window.sessionStorage?.setItem(storageKey, generated);
              sessionKey = generated;
            }
          }
          try {
            return await request<{ success: boolean; recorded: boolean; id?: string | null }>('/visits', {
              method: 'POST',
              keepalive: true,
              body: JSON.stringify(sessionKey ? { sessionKey } : {}),
            });
          } catch {
            if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
              const payload = JSON.stringify({ ...(sessionKey ? { sessionKey } : {}), publishableKey });
              const queued = navigator.sendBeacon(
                \`\${baseUrl}/visits?key=\${encodeURIComponent(publishableKey)}\`,
                new Blob([payload], { type: 'text/plain;charset=UTF-8' })
              );
              return { success: queued, recorded: queued, id: null };
            }
            return { success: false, recorded: false, id: null };
          }
        } catch {
          return { success: false, recorded: false, id: null };
        }
      },
    },
  };
}
`;
}

export function buildStorefrontSkillMarkdown(ctx: StorefrontSkillContext): string {
  const baseUrl = normalizePublicIntegrationOrigin(ctx.baseUrl || 'https://app.lidini.com');
  const storeSlug = ctx.storeSlug || 'mi-tienda';
  const storeName = ctx.storeName || storeSlug;
  const currency = ctx.currency || 'PEN';
  const pk = ctx.publishableKey || 'pk_live_REEMPLAZA_CON_TU_LLAVE_PUBLICA';
  const includeSdk = ctx.includeSdk !== false;
  const sdkSection = includeSdk
    ? `\n## 5. Mini-SDK (\`lib/lidiniClient.ts\`)\n\n\`\`\`ts\n${buildStorefrontSdkSource(baseUrl)}\`\`\`\n`
    : '';

  return `---
name: lidini-headless-storefront
description: Contrato oficial para conectar un storefront headless a Lidini (${storeName}).
---

# Storefront Headless de Lidini — ${storeName}

Tienda: \`${storeSlug}\` · Moneda: \`${currency}\` · Base URL pública: \`${baseUrl}\`

## 1. Reglas de Seguridad y CORS

1. Usa únicamente la llave pública \`pk_live_...\` en el header \`x-lidini-key\` desde el frontend (nunca \`sk_live_...\`).
2. **CORS obligatorio**: registra el origen exacto de tu storefront externo (ej. \`https://mitienda.com\`, \`http://localhost:3000\` o \`https://ais-pre-...run.app\`) en **Configuración → Claves API → Orígenes permitidos (CORS)** de la llave \`pk_live_...\`.
3. En \`POST /api/storefront/v1/orders\`, envía solo \`items\` (\`productId\`, \`quantity\`, \`variantOptionIds\`) y \`couponCode\` opcional; el servidor calcula precios, variantes, escala mayorista, descuentos, envío y totales desde PostgreSQL.
4. La rotación de \`refreshToken\` es atómica (un solo uso): ante \`401\`, ejecuta un único \`POST /api/storefront/v1/auth/refresh\` compartido para peticiones concurrentes y consulta pedidos vía \`GET /api/storefront/v1/my-orders\`.

## 2. Variables de Entorno

\`\`\`env
VITE_LIDINI_API_URL=${baseUrl}
VITE_LIDINI_PUBLISHABLE_KEY=${pk}

NEXT_PUBLIC_LIDINI_API_URL=${baseUrl}
NEXT_PUBLIC_LIDINI_PUBLISHABLE_KEY=${pk}
\`\`\`

## 3. Endpoints Storefront v1 (\`${baseUrl}/api/storefront/v1/*\`)

Header obligatorio: \`x-lidini-key: ${pk}\`

### Catálogo y Configuración de Tienda
- \`GET /api/storefront/v1/store\` → \`{ success: true, store }\` con \`businessName\`, \`currency\`, \`hideDecimals\`, \`minOrder: { general, pickup, delivery }\`, \`schedules\`, \`shippingZones\`, \`paymentConfig\` (Mercado Pago + métodos manuales), \`promotions\` y \`moduleMayoristas\`.
- \`GET /api/storefront/v1/products?category=&brand=&search=&featured=\` → \`{ success: true, categories, brands, products }\`.
  - \`categories\`: lista de categorías (\`{ id, parentId, name, sortOrder, isVisible, imageUrl }\`).
  - \`brands\`: lista de marcas visibles (\`{ id, name, sortOrder, isVisible, imageUrl }\`).
  - Cada producto incluye \`categoryIds\`, \`categories\`, \`brandId\`, \`brandName\` y \`brand\` (\`{ id, name, imageUrl } | null\`); \`?brand=\` acepta ID o nombre de marca y \`?search=\` también busca por nombre de marca.
  - Precio unitario y mayorista (\`moduleMayoristas === true\`): si alguna opción/combinación (\`skus[]\`) tiene precio propio, usa su \`price\` base minorista. En ventas al por mayor: valida \`wholesaleMinQuantity\` y múltiplos \`wholesaleStepQuantity\` (ej. cajas de 6 en 6); si el SKU elegido tiene \`skus[].wholesaleTiers\` no vacío, esos tramos anulan \`product.wholesaleTiers\` (si está vacío, hereda los tramos del producto). Cada tramo soporta \`discountType: 'fixed'\` (\`unitPrice\`) o \`discountType: 'percent'\` (\`discountPercent\` sobre el precio minorista de esa variante).
- \`GET /api/storefront/v1/products/:id\` → \`{ success: true, product }\` *(incluye \`brand\`, \`categories\`, \`variants\`, \`skus[].wholesaleTiers\`, \`wholesaleStepQuantity\` y \`wholesaleTiers\`)* .

### Autenticación del Comprador (WhatsApp + Contraseña)
- \`POST /api/storefront/v1/auth/login\` → \`{ phone, password }\` → \`{ accessToken, refreshToken, expiresIn, customer }\`
- \`POST /api/storefront/v1/auth/register/send-otp\` → \`{ fullName, phone, password }\` *(envía código de 5 dígitos vía WhatsApp de la tienda)*
- \`POST /api/storefront/v1/auth/register/verify\` → \`{ phone, code }\` → \`{ accessToken, refreshToken, expiresIn, customer }\`
- \`POST /api/storefront/v1/auth/password-reset/send-otp\` → \`{ phone }\` *(envía código de 5 dígitos vía WhatsApp de la tienda)*
- \`POST /api/storefront/v1/auth/password-reset/verify\` → \`{ phone, code, newPassword }\` → \`{ accessToken, refreshToken, expiresIn, customer }\`
- \`POST /api/storefront/v1/auth/refresh\` → \`{ refreshToken }\` *(rota y revoca el refreshToken anterior)*
- \`POST /api/storefront/v1/auth/logout\` → \`{ refreshToken? }\`
- OAuth 2.0 PKCE ("Continuar con Lidini"): redirigir a \`${baseUrl}/oauth/authorize?client_id=${pk}&redirect_uri=<CALLBACK>&response_type=code&code_challenge=<S256>&code_challenge_method=S256\` y canjear en \`POST /api/storefront/v1/oauth/token\`.

### Cuenta y Pedidos (\`Authorization: Bearer <accessToken>\`)
- \`GET | PATCH /api/storefront/v1/me\`
- \`GET | POST /api/storefront/v1/me/addresses\` · \`PATCH | DELETE /api/storefront/v1/me/addresses/:id\`
- \`GET /api/storefront/v1/my-orders?limit=20&offset=0\` · \`GET /api/storefront/v1/my-orders/:orderId\`
- \`POST /api/storefront/v1/checkout/preview\` *(cotiza precios exactos, escalas mayoristas, stock, cupón y costo de envío sin crear pedido)*
- \`POST /api/storefront/v1/orders\` *(acepta modo invitado si incluye \`customerName\`, o \`Bearer <accessToken>\`; devuelve \`{ success: true, order }\` incluyendo \`order.onlinePaymentUrl\` si corresponde a pago online)*.
- \`POST /api/storefront/v1/visits\` *(registra 1 visita única por sesión de navegador para alimentar el panel de Métricas y Visitas Web; acepta \`{ sessionKey?: string }\` y evita duplicados por recargas dentro de la misma sesión)*.

## 4. Rutas Públicas Complementarias (sin \`x-lidini-key\`)
- \`GET ${baseUrl}/api/store/:slug\` → resumen público por slug (útil para diagnósticos o SSR).
- \`GET ${baseUrl}/api/public/store-by-host?host=:hostname\` → resolución de tienda por dominio personalizado o subdominio \`*.lidini.com\`.
- \`GET ${baseUrl}/api/orders/track/:orderId\` → seguimiento público de estado de pedido por ID o \`orderNumber\`.
${sdkSection}`;
}

