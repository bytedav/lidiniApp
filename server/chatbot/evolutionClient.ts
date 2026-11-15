import crypto from 'node:crypto';

export interface EvolutionConfig {
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
  isConfigured: boolean;
}

const EVOLUTION_GO_SUBSCRIBE_EVENTS = [
  'MESSAGE',
  'READ_RECEIPT',
  'CONNECTION',
  'QRCODE',
] as const;

// In-memory cache mapping instanceName -> instance token discovered from Evolution Go
const instanceTokenCache = new Map<string, string>();

export function getEvolutionConfig(): EvolutionConfig {
  const baseUrl = (
    process.env.EVOLUTION_GO_URL ||
    process.env.EVOLUTION_API_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const apiKey = (
    process.env.EVOLUTION_GO_API_KEY ||
    process.env.EVOLUTION_API_KEY ||
    ''
  ).trim();
  const webhookSecret = (
    process.env.EVOLUTION_GO_WEBHOOK_SECRET ||
    process.env.EVOLUTION_WEBHOOK_SECRET ||
    ''
  ).trim();
  return {
    baseUrl,
    apiKey,
    webhookSecret,
    isConfigured: Boolean(baseUrl && apiKey),
  };
}

export function normalizeEvolutionInstanceName(storeUsernameOrId: string): string {
  const clean = (storeUsernameOrId || 'store')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return `lidini_${clean || 'store'}`;
}

export function normalizeWhatsappNumber(rawPhone: string): string {
  const withoutJid = String(rawPhone || '').split('@')[0].split(':')[0];
  return withoutJid.replace(/\D/g, '');
}

/**
 * Generates a deterministic per-instance token derived from the Evolution Go global key
 * so instance authentication remains stable across server restarts without extra secrets.
 */
export function deriveInstanceToken(instanceName: string): string {
  const cfg = getEvolutionConfig();
  if (!cfg.apiKey) return '';
  return crypto
    .createHmac('sha256', cfg.apiKey)
    .update(`lidini-evo-go:${instanceName}`)
    .digest('hex')
    .slice(0, 32);
}

async function rawEvoFetch<T = any>(
  path: string,
  authKey: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured) {
    return {
      ok: false,
      status: 503,
      data: null,
      error: 'Evolution Go no configurado (EVOLUTION_GO_URL / EVOLUTION_GO_API_KEY).',
    };
  }

  try {
    const headers = new Headers(init.headers || {});
    headers.set('apikey', authKey);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const resp = await fetch(`${cfg.baseUrl}${path}`, {
      ...init,
      headers,
      signal: init.signal ?? AbortSignal.timeout(10000),
    });

    const text = await resp.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text };
    }

    if (!resp.ok) {
      const msg =
        parsed?.response?.message?.[0] ||
        parsed?.message ||
        parsed?.error ||
        `Evolution Go HTTP ${resp.status}`;
      return { ok: false, status: resp.status, data: parsed, error: String(msg) };
    }

    return { ok: true, status: resp.status, data: parsed };
  } catch (err: any) {
    return {
      ok: false,
      status: 502,
      data: null,
      error: err?.message || 'Error conectando con Evolution Go',
    };
  }
}

async function evoGlobalFetch<T = any>(
  path: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const cfg = getEvolutionConfig();
  return rawEvoFetch<T>(path, cfg.apiKey, init);
}

export interface EvolutionGoInstanceSummary {
  id?: string;
  name: string;
  token?: string;
  connected?: boolean;
  loggedIn?: boolean;
  jid?: string | null;
  webhook?: string | null;
  events?: string | null;
}

function parseInstanceList(payload: any): EvolutionGoInstanceSummary[] {
  const rawArr = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.instances)
        ? payload.instances
        : [];

  return rawArr
    .map((item: any) => {
      const name = String(item?.name || item?.Name || item?.instanceName || '').trim();
      if (!name) return null;
      const token = item?.token || item?.Token || item?.apikey || item?.hash;
      if (token) {
        instanceTokenCache.set(name, String(token));
      }
      const connectedRaw = item?.connected ?? item?.Connected;
      const loggedInRaw = item?.loggedIn ?? item?.LoggedIn;
      const stateRaw = String(item?.state || item?.status || '').toLowerCase();
      const connected =
        Boolean(connectedRaw) || stateRaw === 'open' || stateRaw === 'connected';
      const loggedIn =
        loggedInRaw !== undefined ? Boolean(loggedInRaw) : connected;
      return {
        id: item?.id || item?.Id || item?.ID ? String(item.id || item.Id || item.ID) : undefined,
        name,
        token: token ? String(token) : undefined,
        connected,
        loggedIn,
        jid: item?.jid || item?.Jid || item?.owner || null,
        webhook: item?.webhook || item?.webhookUrl || null,
        events: item?.events || null,
      };
    })
    .filter(Boolean) as EvolutionGoInstanceSummary[];
}

export async function listAllEvolutionGoInstances(): Promise<{
  ok: boolean;
  instances: EvolutionGoInstanceSummary[];
}> {
  const res = await evoGlobalFetch<any>('/instance/all', { method: 'GET' });
  if (!res.ok) return { ok: false, instances: [] };
  return { ok: true, instances: parseInstanceList(res.data) };
}

export async function findEvolutionGoInstance(
  instanceName: string
): Promise<EvolutionGoInstanceSummary | null> {
  const { ok, instances } = await listAllEvolutionGoInstances();
  if (!ok) return null;
  return instances.find((it) => it.name === instanceName) || null;
}

async function resolveInstanceToken(instanceName: string): Promise<string> {
  const cached = instanceTokenCache.get(instanceName);
  if (cached) return cached;

  // Use deterministic instance token immediately; evoInstanceFetch refreshes via /instance/all on 401/403 if needed
  const derived = deriveInstanceToken(instanceName);
  if (derived) {
    instanceTokenCache.set(instanceName, derived);
    return derived;
  }

  const found = await findEvolutionGoInstance(instanceName).catch(() => null);
  if (found?.token) {
    instanceTokenCache.set(instanceName, found.token);
    return found.token;
  }

  return '';
}

async function evoInstanceFetch<T = any>(
  instanceName: string,
  path: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured) {
    return {
      ok: false,
      status: 503,
      data: null,
      error: 'Evolution Go no configurado (EVOLUTION_GO_URL / EVOLUTION_GO_API_KEY).',
    };
  }

  const token = await resolveInstanceToken(instanceName);
  let res = await rawEvoFetch<T>(path, token || cfg.apiKey, init);

  // If rejected with 401/403, refresh instance token list from /instance/all and retry once
  if (!res.ok && (res.status === 401 || res.status === 403)) {
    const found = await findEvolutionGoInstance(instanceName).catch(() => null);
    const refreshedToken = found?.token || cfg.apiKey;
    if (refreshedToken && refreshedToken !== token) {
      res = await rawEvoFetch<T>(path, refreshedToken, init);
    } else if (token !== cfg.apiKey) {
      res = await rawEvoFetch<T>(path, cfg.apiKey, init);
    }
  }

  return res;
}

export async function createOrFetchEvolutionInstance(
  instanceName: string,
  webhookUrl: string
): Promise<{
  ok: boolean;
  qrBase64?: string | null;
  qrCode?: string | null;
  pairingCode?: string | null;
  state?: 'open' | 'connecting' | 'close';
  phone?: string | null;
  error?: string;
}> {
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured) {
    return { ok: false, error: 'Evolution Go no configurado' };
  }

  // 1. Check existing instances via GET /instance/all
  const existing = await findEvolutionGoInstance(instanceName);
  if (existing) {
    if (existing.connected && existing.loggedIn) {
      await setEvolutionWebhook(instanceName, webhookUrl).catch(() => {});
      return {
        ok: true,
        state: 'open',
        phone: existing.jid ? normalizeWhatsappNumber(String(existing.jid)) : null,
      };
    }
    // Delete stale/disconnected instance so the store can link ANY WhatsApp number cleanly
    await deleteEvolutionInstance(instanceName).catch(() => false);
  }

  // 2. Create new instance via POST /instance/create with Global API Key
  const desiredToken = deriveInstanceToken(instanceName);
  const createPayload: Record<string, any> = {
    name: instanceName,
    token: desiredToken,
    advancedSettings: {
      ignoreGroups: true,
      ignoreStatus: true,
    },
  };

  const created = await evoGlobalFetch<any>('/instance/create', {
    method: 'POST',
    body: JSON.stringify(createPayload),
  });

  if (created.ok) {
    const returnedToken =
      created.data?.data?.token ||
      created.data?.data?.Token ||
      created.data?.token ||
      desiredToken;
    if (returnedToken) {
      instanceTokenCache.set(instanceName, String(returnedToken));
    }
    const inlineQr = extractQrFromPayload(created.data);
    if (inlineQr.base64 || inlineQr.code) {
      await setEvolutionWebhook(instanceName, webhookUrl).catch(() => {});
      return {
        ok: true,
        qrBase64: inlineQr.base64,
        qrCode: inlineQr.code,
        pairingCode: inlineQr.pairingCode,
        state: 'connecting',
      };
    }
  } else if (created.status !== 400 && created.status !== 403 && created.status !== 409) {
    return { ok: false, error: created.error || 'No se pudo crear la instancia en Evolution Go' };
  }

  // 3. Connect & subscribe webhook, then fetch QR
  return connectEvolutionInstance(instanceName, webhookUrl);
}

export async function connectEvolutionInstance(
  instanceName: string,
  webhookUrl?: string
): Promise<{
  ok: boolean;
  qrBase64?: string | null;
  qrCode?: string | null;
  pairingCode?: string | null;
  state?: 'open' | 'connecting' | 'close';
  error?: string;
}> {
  const connectBody: Record<string, any> = {
    subscribe: [...EVOLUTION_GO_SUBSCRIBE_EVENTS],
    immediate: true,
  };
  if (webhookUrl) {
    connectBody.webhookUrl = webhookUrl;
  }

  const connectRes = await evoInstanceFetch<any>(instanceName, '/instance/connect', {
    method: 'POST',
    body: JSON.stringify(connectBody),
  });

  // Also check live status (already connected?)
  const statusRes = await getEvolutionConnectionState(instanceName);
  if (statusRes.ok && statusRes.state === 'open') {
    return { ok: true, state: 'open' };
  }

  const inlineQr = extractQrFromPayload(connectRes.data);
  if (inlineQr.base64 || inlineQr.code) {
    return {
      ok: true,
      qrBase64: inlineQr.base64,
      qrCode: inlineQr.code,
      pairingCode: inlineQr.pairingCode,
      state: 'connecting',
    };
  }

  // Evolution Go exposes GET /instance/qr using the instance token
  const qrRes = await evoInstanceFetch<any>(instanceName, '/instance/qr', {
    method: 'GET',
  });

  if (qrRes.ok) {
    const qr = extractQrFromPayload(qrRes.data);
    if (qr.base64 || qr.code) {
      return {
        ok: true,
        qrBase64: qr.base64,
        qrCode: qr.code,
        pairingCode: qr.pairingCode,
        state: 'connecting',
      };
    }
  }

  if (!connectRes.ok && !qrRes.ok) {
    return {
      ok: false,
      error: connectRes.error || qrRes.error || 'No se pudo obtener el código QR de Evolution Go',
    };
  }

  return {
    ok: true,
    qrBase64: null,
    qrCode: null,
    pairingCode: null,
    state: statusRes.state || 'close',
  };
}

export async function getEvolutionConnectionState(instanceName: string): Promise<{
  ok: boolean;
  status: number;
  notFound?: boolean;
  state?: 'open' | 'connecting' | 'close';
  phone?: string | null;
  webhook?: string | null;
  error?: string;
}> {
  const res = await evoInstanceFetch<any>(instanceName, '/instance/status', {
    method: 'GET',
  });

  if (!res.ok) {
    // Fallback to global /instance/all inspection
    const found = await findEvolutionGoInstance(instanceName).catch(() => null);
    if (found) {
      const isOpen = Boolean(found.connected && found.loggedIn);
      return {
        ok: true,
        status: 200,
        state: isOpen ? 'open' : 'close',
        phone: found.jid ? normalizeWhatsappNumber(String(found.jid)) : null,
        webhook: found.webhook || null,
      };
    }
    return {
      ok: false,
      status: res.status,
      notFound: res.status === 404,
      error: res.error,
    };
  }

  const payload = res.data?.data || res.data || {};
  const connected = payload?.Connected ?? payload?.connected;
  const loggedIn = payload?.LoggedIn ?? payload?.loggedIn;
  const rawState = String(
    payload?.state || payload?.status || res.data?.state || ''
  ).toLowerCase();

  let state: 'open' | 'connecting' | 'close' = 'close';
  if (connected === true && (loggedIn === undefined || loggedIn === true)) {
    state = 'open';
  } else if (rawState === 'open' || rawState === 'connected') {
    state = 'open';
  } else if (rawState === 'connecting' || rawState === 'qr') {
    state = 'connecting';
  }

  const jid =
    payload?.Jid ||
    payload?.jid ||
    payload?.owner ||
    res.data?.instance?.owner ||
    null;

  let phone = jid ? normalizeWhatsappNumber(String(jid)) : null;
  let webhook: string | null = null;
  if (!phone && state === 'open') {
    const summary = await findEvolutionGoInstance(instanceName).catch(() => null);
    if (summary?.jid) {
      phone = normalizeWhatsappNumber(String(summary.jid)) || null;
    }
    webhook = summary?.webhook || null;
  }

  return {
    ok: true,
    status: res.status,
    state,
    phone,
    webhook,
  };
}

export async function setEvolutionWebhook(
  instanceName: string,
  webhookUrl: string
): Promise<boolean> {
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured || !webhookUrl) return false;

  const res = await evoInstanceFetch<any>(instanceName, '/instance/connect', {
    method: 'POST',
    body: JSON.stringify({
      webhookUrl,
      subscribe: [...EVOLUTION_GO_SUBSCRIBE_EVENTS],
      immediate: true,
    }),
  });
  return res.ok;
}

export async function logoutEvolutionInstance(instanceName: string): Promise<boolean> {
  const res = await evoInstanceFetch<any>(instanceName, '/instance/disconnect', {
    method: 'POST',
  });
  if (res.ok) return true;

  const fallback = await evoInstanceFetch<any>(instanceName, '/instance/logout', {
    method: 'DELETE',
  });
  return fallback.ok;
}

export async function deleteEvolutionInstance(instanceName: string): Promise<boolean> {
  if (!instanceName) return false;
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured) return false;

  // Best-effort logout/disconnect first so the WhatsApp device unlinks cleanly
  await evoInstanceFetch<any>(instanceName, '/instance/logout', { method: 'DELETE' }).catch(() => {});
  await evoInstanceFetch<any>(instanceName, '/instance/disconnect', { method: 'POST' }).catch(() => {});

  const existing = await findEvolutionGoInstance(instanceName).catch(() => null);
  instanceTokenCache.delete(instanceName);

  if (!existing) {
    return true;
  }

  const targetId = existing.id || instanceName;
  let delRes = await evoGlobalFetch<any>(`/instance/delete/${encodeURIComponent(targetId)}`, {
    method: 'DELETE',
  });

  if (!delRes.ok && targetId !== instanceName) {
    delRes = await evoGlobalFetch<any>(`/instance/delete/${encodeURIComponent(instanceName)}`, {
      method: 'DELETE',
    });
  }

  return delRes.ok || delRes.status === 404;
}

export async function sendEvolutionTextMessage(
  instanceName: string,
  phone: string,
  text: string
): Promise<{ ok: boolean; externalMessageId?: string | null; error?: string }> {
  const number = normalizeWhatsappNumber(phone);
  if (!number) {
    return { ok: false, error: 'Número de teléfono inválido' };
  }

  const body = JSON.stringify({
    number,
    text,
    delay: 0,
  });

  // Evolution Go standard text endpoint: POST /send/text
  let res = await evoInstanceFetch<any>(instanceName, '/send/text', {
    method: 'POST',
    body,
  });

  // Fallback for gateway variants exposing /message/sendText
  if (!res.ok && res.status === 404) {
    res = await evoInstanceFetch<any>(instanceName, '/message/sendText', {
      method: 'POST',
      body,
    });
  }

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  const externalMessageId =
    res.data?.data?.Info?.ID ||
    res.data?.data?.Info?.Id ||
    res.data?.data?.info?.id ||
    res.data?.data?.Id ||
    res.data?.data?.ID ||
    res.data?.data?.id ||
    res.data?.data?.messageId ||
    res.data?.data?.MessageId ||
    res.data?.data?.key?.id ||
    res.data?.Info?.ID ||
    res.data?.key?.id ||
    res.data?.message?.key?.id ||
    res.data?.messageId ||
    res.data?.MessageId ||
    res.data?.Id ||
    res.data?.id ||
    null;

  return {
    ok: true,
    externalMessageId: externalMessageId ? String(externalMessageId) : null,
  };
}

export function extractQrFromPayload(data: any): {
  base64: string | null;
  code: string | null;
  pairingCode: string | null;
} {
  if (!data) return { base64: null, code: null, pairingCode: null };
  const nested = data?.data || data;

  const rawBase64 =
    nested?.Qrcode ||
    nested?.qrcode?.base64 ||
    (typeof nested?.qrcode === 'string' && nested.qrcode.startsWith('data:image')
      ? nested.qrcode
      : null) ||
    nested?.base64 ||
    nested?.qr?.base64 ||
    data?.qrcode?.base64 ||
    data?.base64 ||
    null;

  const rawCode =
    nested?.qrcode?.code ||
    (typeof nested?.qrcode === 'string' && !nested.qrcode.startsWith('data:image')
      ? nested.qrcode
      : null) ||
    nested?.code ||
    nested?.qr?.code ||
    data?.qrcode?.code ||
    data?.code ||
    null;

  const pairingCode =
    nested?.qrcode?.pairingCode ||
    nested?.pairingCode ||
    nested?.PairingCode ||
    data?.pairingCode ||
    null;

  let normalizedBase64: string | null = rawBase64 ? String(rawBase64) : null;
  if (normalizedBase64 && !normalizedBase64.startsWith('data:image')) {
    normalizedBase64 = `data:image/png;base64,${normalizedBase64}`;
  }

  return {
    base64: normalizedBase64,
    code: rawCode ? String(rawCode) : null,
    pairingCode: pairingCode ? String(pairingCode) : null,
  };
}
