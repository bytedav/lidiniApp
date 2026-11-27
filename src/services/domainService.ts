import {
  LIDINI_ROOT_DOMAIN,
  validarDominioPersonalizado,
  validarNombre,
} from '@/lib/reserved';
import type {
  CustomDomainRecord,
  StoreDomainDnsRecord,
  StoreDomainsWorkspaceConfig,
  StoreSettings,
} from '../types';

export const DEFAULT_FALLBACK_ORIGIN = `proxy.${LIDINI_ROOT_DOMAIN}`;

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

export function getCustomDomainPlanAllowance(planKey?: string | null): CustomDomainPlanAllowance {
  const key = String(planKey || 'gratuito').trim().toLowerCase();
  if (key.includes('premium') || key.includes('empresarial') || key.includes('enterprise')) {
    return {
      planKey: 'premium',
      planLabel: 'Plan Premium',
      subdomainIncluded: true,
      limit: 5,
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
    subdomainIncluded: false,
    limit: 0,
  };
}

/**
 * Genera el registro CNAME y el registro TXT de verificación esperados para un dominio propio.
 * En la siguiente fase estos registros se reemplazarán dinámicamente con la respuesta real de Cloudflare.
 */
export function buildCustomDomainDnsRecords(
  hostname: string,
  fallbackOrigin: string = DEFAULT_FALLBACK_ORIGIN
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
      value: fallbackOrigin,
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
  fallbackOrigin: string = DEFAULT_FALLBACK_ORIGIN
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
    verificacionDetalle: buildCustomDomainDnsRecords(hostname, fallbackOrigin),
    errorMensaje: null,
    creadoEn: new Date().toISOString(),
    verificadoEn: null,
    lastCheckedAt: null,
  };
}

/**
 * Verifica formato, nombres reservados y disponibilidad contra el backend (/api/domains/availability)
 * con respaldo local seguro si el servidor aún no responde o está sin conexión.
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

export function getPrimaryStorePublicUrl(
  settings: Pick<StoreSettings, 'username'>,
  domains?: StoreDomainsWorkspaceConfig | null
): string {
  const activeCustom = domains?.customDomains?.find((d) => d.estado === 'activo');
  if (domains?.canonicalRedirect && activeCustom) {
    return `https://${activeCustom.hostname}`;
  }
  if (domains?.subdomainEnabled && domains.subdomain && validarNombre(domains.subdomain).valid) {
    return `https://${domains.subdomain}.${LIDINI_ROOT_DOMAIN}`;
  }
  const slug = String(settings.username || '').trim().toLowerCase();
  return `https://${LIDINI_ROOT_DOMAIN}/${encodeURIComponent(slug || 'tienda')}`;
}
