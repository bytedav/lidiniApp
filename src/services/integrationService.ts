import { fetchWithAuthRetry } from './storeService';

export interface BackendIntegrationConfigField {
  key: string;
  label: string;
  type: 'url' | 'text' | 'password' | 'select' | 'multiselect' | 'boolean';
  required?: boolean;
  secret?: boolean;
  placeholder?: string;
  description?: string;
  options?: Array<{ value: string; label: string }>;
  defaultValue?: unknown;
}

export interface BackendIntegrationCatalogItem {
  key: string;
  name: string;
  category: 'messaging' | 'payments' | 'ecommerce' | 'automation' | 'ai';
  description: string;
  authType: 'internal_route' | 'oauth2' | 'api_key' | 'webhook';
  iconKey: string;
  accentColor?: string;
  badgeLabel?: string;
  routeTarget?: string;
  requiresPlan: string | null;
  planAllowed: boolean;
  supportsDisconnect: boolean;
  supportsTest: boolean;
  details: string[];
  configFields: BackendIntegrationConfigField[];
  connected: boolean;
  externalLabel: string | null;
  connectedAt: string | null;
  publicConfig: Record<string, any> | null;
}

export interface StoreModuleDescriptor {
  key: string;
  name: string;
  description: string;
  version: string;
  category: string;
  toggleable: boolean;
  requiresPlan: string | null;
  enabled: boolean;
  reason?: string;
  settings: Record<string, any>;
}

export async function fetchIntegrationCatalog(
  storeSlug: string
): Promise<{ planKey?: string; items: BackendIntegrationCatalogItem[] }> {
  const cleanSlug = (storeSlug || '').trim().toLowerCase();
  if (!cleanSlug) return { items: [] };
  try {
    const res = await fetchWithAuthRetry(
      `/api/integrations/catalog?storeSlug=${encodeURIComponent(cleanSlug)}`
    );
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && Array.isArray(data.items)) {
      return {
        planKey: data.planKey,
        items: data.items as BackendIntegrationCatalogItem[],
      };
    }
  } catch {
    // Graceful fallback if offline
  }
  return { items: [] };
}

export async function connectIntegrationProvider(
  storeSlug: string,
  providerKey: string,
  config: Record<string, any>
): Promise<{
  success: boolean;
  integration?: any;
  error?: string;
}> {
  const cleanSlug = (storeSlug || '').trim().toLowerCase();
  if (!cleanSlug) return { success: false, error: 'Tienda no identificada' };
  try {
    const res = await fetchWithAuthRetry(
      `/api/integrations/${encodeURIComponent(providerKey)}/connect`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug, config }),
      }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'No se pudo guardar la integración.' };
    }
    return { success: true, integration: data.integration };
  } catch {
    return { success: false, error: 'Error de conexión al guardar la integración.' };
  }
}

export async function disconnectIntegrationProvider(
  storeSlug: string,
  providerKey: string
): Promise<{ success: boolean; error?: string }> {
  const cleanSlug = (storeSlug || '').trim().toLowerCase();
  if (!cleanSlug) return { success: false, error: 'Tienda no identificada' };
  try {
    const res = await fetchWithAuthRetry(
      `/api/integrations/${encodeURIComponent(providerKey)}/disconnect`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug }),
      }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'No se pudo desconectar.' };
    }
    return { success: true };
  } catch {
    return { success: false, error: 'Error de conexión al desconectar.' };
  }
}

export async function testIntegrationProvider(
  storeSlug: string,
  providerKey: string
): Promise<{ ok: boolean; status?: number; latencyMs?: number; message: string }> {
  const cleanSlug = (storeSlug || '').trim().toLowerCase();
  if (!cleanSlug) return { ok: false, message: 'Tienda no identificada' };
  try {
    const res = await fetchWithAuthRetry(
      `/api/integrations/${encodeURIComponent(providerKey)}/test`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug }),
      }
    );
    const data = await res.json().catch(() => null);
    return {
      ok: Boolean(data?.ok ?? (res.ok && data?.success)),
      status: data?.status,
      latencyMs: data?.latencyMs,
      message: data?.message || data?.error || 'Prueba completada.',
    };
  } catch {
    return { ok: false, message: 'No se pudo contactar al servidor para probar el webhook.' };
  }
}

export async function fetchStoreModules(
  storeSlug: string
): Promise<{ planKey?: string; modules: StoreModuleDescriptor[] }> {
  const cleanSlug = (storeSlug || '').trim().toLowerCase();
  if (!cleanSlug) return { modules: [] };
  try {
    const res = await fetchWithAuthRetry(
      `/api/store/${encodeURIComponent(cleanSlug)}/modules`
    );
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && Array.isArray(data.modules)) {
      return {
        planKey: data.planKey,
        modules: data.modules as StoreModuleDescriptor[],
      };
    }
  } catch {
    // Graceful fallback
  }
  return { modules: [] };
}

export async function updateStoreModuleConfig(
  storeSlug: string,
  moduleKey: string,
  patch: { enabled?: boolean; settings?: Record<string, any> }
): Promise<{ success: boolean; module?: any; error?: string }> {
  const cleanSlug = (storeSlug || '').trim().toLowerCase();
  if (!cleanSlug) return { success: false, error: 'Tienda no identificada' };
  try {
    const res = await fetchWithAuthRetry(
      `/api/store/${encodeURIComponent(cleanSlug)}/modules/${encodeURIComponent(moduleKey)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'No se pudo actualizar el módulo.' };
    }
    return { success: true, module: data.module };
  } catch {
    return { success: false, error: 'Error de conexión al actualizar módulo.' };
  }
}
