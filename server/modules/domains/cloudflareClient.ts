import { LIDINI_ROOT_DOMAIN } from '../../../lib/reserved';

export interface CloudflareDnsInstruction {
  id: string;
  type: 'CNAME' | 'TXT';
  host: string;
  value: string;
  purpose: string;
}

export interface CloudflareHostnameSnapshot {
  cfCustomHostnameId: string;
  hostname: string;
  estado: 'pendiente' | 'activo' | 'error';
  sslEstado: 'pendiente' | 'activo' | 'error';
  errorMensaje: string | null;
  verificacionDetalle: CloudflareDnsInstruction[];
  verificadoEn: Date | null;
}

interface CloudflareApiEnvelope<T> {
  success: boolean;
  result: T;
  errors?: Array<{ code?: number; message?: string }>;
  messages?: Array<{ code?: number; message?: string }>;
}

interface CloudflareCustomHostnameApiResult {
  id: string;
  hostname: string;
  status?: string;
  verification_errors?: string[];
  ownership_verification?: {
    type?: string;
    name?: string;
    value?: string;
  };
  ownership_verification_http?: {
    http_url?: string;
    http_body?: string;
  };
  ssl?: {
    status?: string;
    method?: string;
    type?: string;
    validation_errors?: Array<{ message?: string }>;
    validation_records?: Array<{
      txt_name?: string;
      txt_value?: string;
      cname?: string;
      cname_target?: string;
    }>;
  };
}

export function getCloudflareConfig() {
  const apiToken = String(process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const zoneId = String(process.env.CLOUDFLARE_ZONE_ID || '').trim();
  const fallbackOrigin =
    String(process.env.CLOUDFLARE_FALLBACK_ORIGIN || '').trim().toLowerCase() ||
    `origin.${LIDINI_ROOT_DOMAIN}`;
  const cnameTarget =
    String(process.env.CLOUDFLARE_CNAME_TARGET || '').trim().toLowerCase() ||
    `connect.${LIDINI_ROOT_DOMAIN}`;

  return {
    apiToken,
    zoneId,
    fallbackOrigin,
    cnameTarget,
    configured: Boolean(apiToken && zoneId),
  };
}

export function isCloudflareConfigured(): boolean {
  return getCloudflareConfig().configured;
}

function formatCnameHostLabel(hostname: string): string {
  const clean = hostname.trim().toLowerCase();
  const parts = clean.split('.');
  if (parts.length <= 2) return '@';
  return parts.slice(0, parts.length - 2).join('.');
}

export function mapCloudflareHostnameToSnapshot(
  cf: CloudflareCustomHostnameApiResult,
  cnameTarget: string = getCloudflareConfig().cnameTarget
): CloudflareHostnameSnapshot {
  const cleanHostname = String(cf.hostname || '').trim().toLowerCase();
  const cfStatus = String(cf.status || '').trim().toLowerCase();
  const sslStatusRaw = String(cf.ssl?.status || '').trim().toLowerCase();

  const ownershipErrors = Array.isArray(cf.verification_errors)
    ? cf.verification_errors.map((e) => String(e || '').trim()).filter(Boolean)
    : [];
  const sslErrors = Array.isArray(cf.ssl?.validation_errors)
    ? cf.ssl.validation_errors.map((e) => String(e?.message || '').trim()).filter(Boolean)
    : [];
  const allErrors = Array.from(new Set([...ownershipErrors, ...sslErrors]));

  let sslEstado: 'pendiente' | 'activo' | 'error' = 'pendiente';
  if (sslStatusRaw === 'active') {
    sslEstado = 'activo';
  } else if (sslErrors.length > 0 || sslStatusRaw === 'deleted' || sslStatusRaw === 'validation_timed_out') {
    sslEstado = 'error';
  }

  // Estado del dominio sigue el "Estado del nombre de servidor" (cf.status),
  // independiente del estado de validación del certificado SSL.
  let estado: 'pendiente' | 'activo' | 'error' = 'pendiente';
  if (cfStatus === 'active') {
    estado = 'activo';
  } else if (
    ownershipErrors.length > 0 ||
    cfStatus === 'moved' ||
    cfStatus === 'deleted' ||
    cfStatus === 'blocked'
  ) {
    estado = 'error';
  }

  const records: CloudflareDnsInstruction[] = [
    {
      id: `dns-cname-${cleanHostname}`,
      type: 'CNAME',
      host: formatCnameHostLabel(cleanHostname),
      value: cnameTarget,
      purpose: 'Enruta el tráfico de tu dominio hacia Lidini',
    },
  ];

  const seenTxt = new Set<string>();
  const ovName = String(cf.ownership_verification?.name || '').trim();
  const ovVal = String(cf.ownership_verification?.value || '').trim();
  if (ovName && ovVal) {
    seenTxt.add(`${ovName}|${ovVal}`);
    records.push({
      id: `dns-txt-owner-${cleanHostname}`,
      type: 'TXT',
      host: ovName,
      value: ovVal,
      purpose: 'Verifica la propiedad del dominio en Cloudflare',
    });
  }

  const sslRecords = Array.isArray(cf.ssl?.validation_records) ? cf.ssl.validation_records : [];
  sslRecords.forEach((rec, idx) => {
    const txtName = String(rec?.txt_name || '').trim();
    const txtVal = String(rec?.txt_value || '').trim();
    if (txtName && txtVal && !seenTxt.has(`${txtName}|${txtVal}`)) {
      seenTxt.add(`${txtName}|${txtVal}`);
      records.push({
        id: `dns-txt-ssl-${idx}-${cleanHostname}`,
        type: 'TXT',
        host: txtName,
        value: txtVal,
        purpose: 'Emite y renueva el certificado SSL automático',
      });
    }
  });

  const errorMessages = estado === 'error' ? ownershipErrors : [];

  return {
    cfCustomHostnameId: String(cf.id || ''),
    hostname: cleanHostname,
    estado,
    sslEstado,
    errorMensaje: errorMessages.length > 0 ? errorMessages.join(' · ') : null,
    verificacionDetalle: records,
    verificadoEn: estado === 'activo' ? new Date() : null,
  };
}

async function cfRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<{ status: number; data: CloudflareApiEnvelope<T> | null; errorMessage?: string }> {
  const { apiToken, zoneId, configured } = getCloudflareConfig();
  if (!configured) {
    return {
      status: 503,
      data: null,
      errorMessage: 'Falta configurar CLOUDFLARE_API_TOKEN y CLOUDFLARE_ZONE_ID en el servidor.',
    };
  }

  const url = path.startsWith('http')
    ? path
    : `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}${path}`;

  const resp = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  const json = (await resp.json().catch(() => null)) as CloudflareApiEnvelope<T> | null;
  if (!resp.ok || !json?.success) {
    const cfMsg =
      json?.errors?.map((e) => e.message).filter(Boolean).join('; ') ||
      `Cloudflare respondió HTTP ${resp.status}`;
    return { status: resp.status, data: json, errorMessage: cfMsg };
  }

  return { status: resp.status, data: json };
}

export async function verifyCloudflareToken(): Promise<{
  ok: boolean;
  status: number;
  tokenStatus?: string;
  error?: string;
}> {
  const { apiToken } = getCloudflareConfig();
  if (!apiToken) {
    return { ok: false, status: 503, error: 'CLOUDFLARE_API_TOKEN no está configurado.' };
  }
  const resp = await cfRequest<{ id: string; status: string }>(
    'https://api.cloudflare.com/client/v4/user/tokens/verify',
    { method: 'GET' }
  );
  if (!resp.data?.success) {
    return { ok: false, status: resp.status, error: resp.errorMessage };
  }
  return { ok: true, status: 200, tokenStatus: resp.data.result?.status };
}

export async function findCustomHostnameByName(
  hostname: string
): Promise<CloudflareHostnameSnapshot | null> {
  const clean = hostname.trim().toLowerCase();
  const { cnameTarget } = getCloudflareConfig();
  const resp = await cfRequest<CloudflareCustomHostnameApiResult[]>(
    `/custom_hostnames?hostname=${encodeURIComponent(clean)}`,
    { method: 'GET' }
  );
  if (!resp.data?.success || !Array.isArray(resp.data.result) || resp.data.result.length === 0) {
    return null;
  }
  return mapCloudflareHostnameToSnapshot(resp.data.result[0], cnameTarget);
}

export async function createCustomHostnameInCloudflare(hostname: string): Promise<
  | { ok: true; snapshot: CloudflareHostnameSnapshot }
  | { ok: false; status: number; error: string }
> {
  const clean = hostname.trim().toLowerCase();
  const { cnameTarget } = getCloudflareConfig();
  const resp = await cfRequest<CloudflareCustomHostnameApiResult>('/custom_hostnames', {
    method: 'POST',
    body: JSON.stringify({
      hostname: clean,
      ssl: {
        method: 'txt',
        type: 'dv',
        settings: {
          min_tls_version: '1.2',
        },
      },
    }),
  });

  if (!resp.data?.success) {
    // Si ya existía en Cloudflare (409 / duplicate), lo recuperamos
    if (resp.status === 409 || /duplicate|already exists/i.test(resp.errorMessage || '')) {
      const existing = await findCustomHostnameByName(clean);
      if (existing) {
        return { ok: true, snapshot: existing };
      }
    }
    return {
      ok: false,
      status: resp.status === 401 || resp.status === 403 ? 502 : resp.status || 502,
      error: resp.errorMessage || 'No se pudo registrar el dominio en Cloudflare.',
    };
  }

  let snapshot = mapCloudflareHostnameToSnapshot(resp.data.result, cnameTarget);
  const hasSslTxt = (res: CloudflareCustomHostnameApiResult | undefined) =>
    Array.isArray(res?.ssl?.validation_records) &&
    res!.ssl!.validation_records.some((r) => Boolean(r?.txt_name && r?.txt_value));

  if (!hasSslTxt(resp.data.result) && snapshot.cfCustomHostnameId) {
    for (let attempt = 0; attempt < 3; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1100));
      const polled = await cfRequest<CloudflareCustomHostnameApiResult>(
        `/custom_hostnames/${encodeURIComponent(snapshot.cfCustomHostnameId)}`,
        { method: 'GET' }
      );
      if (polled.data?.success && polled.data.result) {
        snapshot = mapCloudflareHostnameToSnapshot(polled.data.result, cnameTarget);
        if (hasSslTxt(polled.data.result) || snapshot.estado === 'activo') {
          break;
        }
      }
    }
  }

  // En el alta inicial el cliente aún no configuró DNS; mantener en "pendiente" salvo que ya esté activo
  if (snapshot.estado === 'error') {
    snapshot = {
      ...snapshot,
      estado: 'pendiente',
      sslEstado: snapshot.sslEstado === 'error' ? 'pendiente' : snapshot.sslEstado,
      errorMensaje: null,
    };
  }

  return {
    ok: true,
    snapshot,
  };
}

export async function getCustomHostnameFromCloudflare(
  cfCustomHostnameId: string
): Promise<
  | { ok: true; snapshot: CloudflareHostnameSnapshot }
  | { ok: false; status: number; error: string }
> {
  const { cnameTarget } = getCloudflareConfig();
  const resp = await cfRequest<CloudflareCustomHostnameApiResult>(
    `/custom_hostnames/${encodeURIComponent(cfCustomHostnameId)}`,
    { method: 'GET' }
  );
  if (!resp.data?.success) {
    return {
      ok: false,
      status: resp.status || 502,
      error: resp.errorMessage || 'No se pudo consultar el estado en Cloudflare.',
    };
  }
  return {
    ok: true,
    snapshot: mapCloudflareHostnameToSnapshot(resp.data.result, cnameTarget),
  };
}

export async function deleteCustomHostnameFromCloudflare(
  cfCustomHostnameId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!cfCustomHostnameId) return { ok: true };
  const resp = await cfRequest<{ id: string }>(
    `/custom_hostnames/${encodeURIComponent(cfCustomHostnameId)}`,
    { method: 'DELETE' }
  );
  if (resp.status === 404) {
    return { ok: true };
  }
  if (!resp.data?.success) {
    return { ok: false, error: resp.errorMessage || 'Error eliminando hostname en Cloudflare.' };
  }
  return { ok: true };
}
