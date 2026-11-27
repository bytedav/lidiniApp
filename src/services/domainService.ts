import { useEffect, useState } from 'react';
import {
  LIDINI_ROOT_DOMAIN,
  resolvePrimaryStoreLink,
  validarDominioPersonalizado,
  validarNombre,
  type PrimaryStoreLinkInfo,
} from '@/lib/reserved';
import { fetchWithAuthRetry } from './storeService';
import { loadWorkspaceConfig, setStoreDomainsLocally } from './workspaceConfigService';
import type {
  CustomDomainRecord,
  StoreDomainDnsRecord,
  StoreDomainsWorkspaceConfig,
  StoreSettings,
} from '../types';

export const DEFAULT_CNAME_TARGET = `connect.${LIDINI_ROOT_DOMAIN}`;
export const DEFAULT_FALLBACK_ORIGIN = DEFAULT_CNAME_TARGET;

export interface SubdomainAvailabilityResult {
  name: string;
  valid: boolean;
  available: boolean;
  status: 'available' | 'current' | 'reserved' | 'taken' | 'invalid';
  message: string;
}

export interface CustomDomainPlanAllowance {
  planKey: string;
  planLabel: string;
  subdomainIncluded: boolean;
  limit: number;
}

export interface StoreDomainsOverviewResponse {
  success: boolean;
  subdomainEnabled?: boolean;
  subdomain?: string;
  canonicalRedirect?: boolean;
  cnameTarget?: string;
  fallbackOrigin?: string;
  cloudflareConfigured?: boolean;
  primaryUrl?: string;
  primaryHost?: string;
  primaryKind?: 'custom_domain' | 'store_subdomain' | 'slug';
  customDomains?: CustomDomainRecord[];
  error?: string;
}

export function getCustomDomainPlanAllowance(planKey?: string | null): CustomDomainPlanAllowance {
  const key = String(planKey || 'gratuito').trim().toLowerCase();
  if (key.includes('premium') || key.includes('empresarial') || key.includes('enterprise')) {
    return {
      planKey: 'premium',
      planLabel: 'Plan Premium',
      subdomainIncluded: true,
      limit: 1,
    };
  }
  if (key.includes('comercial') || key.includes('crecimiento') || key.includes('pro')) {
    return {
      planKey: 'comercial',
      planLabel: 'Plan Comercial',
      subdomainIncluded: true,
      limit: 0,
    };
  }
  return {
    planKey: 'gratuito',
    planLabel: 'Plan Gratuito',
    subdomainIncluded: true,
    limit: 0,
  };
}

export function buildCustomDomainDnsRecords(
  hostname: string,
  cnameTarget: string = DEFAULT_CNAME_TARGET
): StoreDomainDnsRecord[] {
  const cleanHost = hostname.trim().toLowerCase();
  const parts = cleanHost.split('.');
  const isApex = parts.length <= 2;
  const cnameHost = isApex ? '@' : parts.slice(0, parts.length - 2).join('.');
  const tokenSeed = Array.from(cleanHost).reduce(
    (acc, ch, idx) => (acc * 31 + ch.charCodeAt(0) + idx) % 1_000_000_000,
    7
  );
  const verificationToken = `lidini-verify-${tokenSeed.toString(36)}`;

  return [
    {
      id: `dns-cname-${cleanHost}`,
      type: 'CNAME',
      host: cnameHost,
      value: cnameTarget,
      purpose: 'Enruta el tráfico de tu dominio hacia Lidini',
    },
    {
      id: `dns-txt-${cleanHost}`,
      type: 'TXT',
      host: `_cf-custom-hostname.${cleanHost}`,
      value: verificationToken,
      purpose: 'Verifica la propiedad del dominio y emite el certificado SSL',
    },
  ];
}

export function createPendingCustomDomainRecord(
  rawHostname: string,
  cnameTarget: string = DEFAULT_CNAME_TARGET
): CustomDomainRecord {
  const validation = validarDominioPersonalizado(rawHostname);
  const hostname = validation.normalized;
  return {
    id: `dom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    hostname,
    tipo: 'personalizado',
    cfCustomHostnameId: null,
    estado: 'pendiente',
    sslEstado: 'pendiente',
    verificacionDetalle: buildCustomDomainDnsRecords(hostname, cnameTarget),
    errorMensaje: null,
    creadoEn: new Date().toISOString(),
    verificadoEn: null,
    lastCheckedAt: null,
  };
}

/**
 * Verifica formato, nombres reservados y disponibilidad contra el backend (/api/domains/availability).
 */
export async function checkSubdomainAvailability(
  rawName: string,
  options?: { currentStoreSlug?: string; currentSubdomain?: string; storeId?: string }
): Promise<SubdomainAvailabilityResult> {
  const validation = validarNombre(rawName);
  if (!validation.valid) {
    return {
      name: validation.normalized,
      valid: false,
      available: false,
      status: validation.reason === 'reserved' ? 'reserved' : 'invalid',
      message: validation.error || 'Nombre inválido.',
    };
  }

  const normalized = validation.normalized;
  const currentSlug = String(options?.currentStoreSlug || '').trim().toLowerCase();
  const currentSub = String(options?.currentSubdomain || '').trim().toLowerCase();

  if (normalized === currentSlug || normalized === currentSub) {
    return {
      name: normalized,
      valid: true,
      available: true,
      status: 'current',
      message:
        normalized === currentSlug
          ? 'Coincide con el enlace base actual de tu tienda.'
          : 'Este es tu subdominio configurado actualmente.',
    };
  }

  try {
    const params = new URLSearchParams({ name: normalized });
    if (options?.storeId) params.set('excludeStoreId', options.storeId);
    if (currentSlug) params.set('excludeStoreSlug', currentSlug);

    const resp = await fetch(`/api/domains/availability?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
    });

    if (resp.ok) {
      const data = await resp.json();
      if (data && typeof data.available === 'boolean') {
        return {
          name: normalized,
          valid: true,
          available: data.available,
          status: data.available ? 'available' : data.reason === 'reserved' ? 'reserved' : 'taken',
          message:
            data.message ||
            (data.available
              ? `${normalized}.${LIDINI_ROOT_DOMAIN} está disponible.`
              : 'Este nombre ya está en uso por otro negocio.'),
        };
      }
    }
  } catch {
    // Fallback local si no hay conectividad con el endpoint
  }

  return {
    name: normalized,
    valid: true,
    available: true,
    status: 'available',
    message: `${normalized}.${LIDINI_ROOT_DOMAIN} cumple con el formato y no está reservado.`,
  };
}

export async function fetchStoreDomainsFromApi(
  storeSlug: string
): Promise<StoreDomainsOverviewResponse> {
  const cleanSlug = String(storeSlug || '').trim().toLowerCase();
  if (!cleanSlug) return { success: false, error: 'Store inválido' };
  try {
    const resp = await fetchWithAuthRetry(
      `/api/domains?storeSlug=${encodeURIComponent(cleanSlug)}`,
      { method: 'GET' }
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || `Error (${resp.status})` };
    }
    return json as StoreDomainsOverviewResponse;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error cargando dominios' };
  }
}

export async function toggleStoreSubdomainInApi(
  storeSlug: string,
  enabled: boolean,
  subdomain?: string
): Promise<{ success: boolean; subdomainEnabled?: boolean; subdomain?: string; error?: string }> {
  const cleanSlug = String(storeSlug || '').trim().toLowerCase();
  try {
    const resp = await fetchWithAuthRetry('/api/domains/subdomain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug: cleanSlug, enabled, ...(subdomain ? { subdomain } : {}) }),
    });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || `Error (${resp.status})` };
    }
    return {
      success: true,
      subdomainEnabled: Boolean(json.subdomainEnabled),
      subdomain: String(json.subdomain || subdomain || cleanSlug),
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error actualizando subdominio' };
  }
}

export async function connectCustomDomainInApi(
  storeSlug: string,
  hostname: string
): Promise<{ success: boolean; domain?: CustomDomainRecord; error?: string }> {
  const cleanSlug = String(storeSlug || '').trim().toLowerCase();
  try {
    const resp = await fetchWithAuthRetry('/api/domains/custom', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug: cleanSlug, hostname }),
    });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.domain) {
      return { success: false, error: json?.error || `Error (${resp.status})` };
    }
    return { success: true, domain: json.domain as CustomDomainRecord };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error conectando dominio propio' };
  }
}

export async function verifyCustomDomainInApi(
  storeSlug: string,
  domainId: string
): Promise<{ success: boolean; domain?: CustomDomainRecord; error?: string }> {
  const cleanSlug = String(storeSlug || '').trim().toLowerCase();
  try {
    const resp = await fetchWithAuthRetry(
      `/api/domains/custom/${encodeURIComponent(domainId)}/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug }),
      }
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.domain) {
      return { success: false, error: json?.error || `Error (${resp.status})` };
    }
    return { success: true, domain: json.domain as CustomDomainRecord };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error verificando dominio' };
  }
}

export async function deleteCustomDomainInApi(
  storeSlug: string,
  domainId: string
): Promise<{ success: boolean; error?: string }> {
  const cleanSlug = String(storeSlug || '').trim().toLowerCase();
  try {
    const resp = await fetchWithAuthRetry(
      `/api/domains/custom/${encodeURIComponent(domainId)}?storeSlug=${encodeURIComponent(cleanSlug)}`,
      { method: 'DELETE' }
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || `Error (${resp.status})` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error eliminando dominio' };
  }
}

export function getPrimaryStorePublicLinkInfo(
  slugOrSettings: string | Pick<StoreSettings, 'username'> | null | undefined,
  domains?: StoreDomainsWorkspaceConfig | null
): PrimaryStoreLinkInfo {
  const slug =
    typeof slugOrSettings === 'string'
      ? slugOrSettings
      : slugOrSettings?.username || '';
  return resolvePrimaryStoreLink({
    slug,
    subdomainEnabled: domains?.subdomainEnabled !== false,
    subdomain: domains?.subdomain,
    customDomains: domains?.customDomains,
  });
}

export function getPrimaryStorePublicUrl(
  settings: Pick<StoreSettings, 'username'>,
  domains?: StoreDomainsWorkspaceConfig | null
): string {
  return getPrimaryStorePublicLinkInfo(settings, domains).url;
}

export async function syncStoreDomainsToWorkspace(storeSlug: string): Promise<void> {
  const cleanSlug = String(storeSlug || '').trim().toLowerCase();
  if (!cleanSlug) return;
  const res = await fetchStoreDomainsFromApi(cleanSlug);
  if (!res.success) return;
  const current = loadWorkspaceConfig(cleanSlug).business.domains;
  const hydrated: StoreDomainsWorkspaceConfig = {
    ...current,
    subdomainEnabled: res.subdomainEnabled !== false,
    subdomain: res.subdomain || current.subdomain || cleanSlug,
    canonicalRedirect: Boolean(res.canonicalRedirect),
    customDomains: Array.isArray(res.customDomains) ? res.customDomains : current.customDomains,
  };
  setStoreDomainsLocally(cleanSlug, hydrated);
}

export function usePrimaryStoreLink(storeSlug?: string | null): PrimaryStoreLinkInfo {
  const cleanSlug = String(storeSlug || '').trim().toLowerCase();
  const readLink = () => {
    if (!cleanSlug) {
      return {
        kind: 'slug' as const,
        url: `https://${LIDINI_ROOT_DOMAIN}`,
        displayHost: LIDINI_ROOT_DOMAIN,
      };
    }
    const domains = loadWorkspaceConfig(cleanSlug).business.domains;
    return getPrimaryStorePublicLinkInfo(cleanSlug, domains);
  };

  const [linkInfo, setLinkInfo] = useState<PrimaryStoreLinkInfo>(readLink);

  useEffect(() => {
    setLinkInfo(readLink());
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (
        !detail?.section ||
        detail.section === 'domains' ||
        detail.section === 'business' ||
        detail.section === 'workspaceHydration' ||
        detail.section === 'serverHydration'
      ) {
        setLinkInfo(readLink());
      }
    };
    window.addEventListener('lidini:workspace-cfg-changed', onChanged);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', onChanged);
  }, [cleanSlug]);

  return linkInfo;
}

