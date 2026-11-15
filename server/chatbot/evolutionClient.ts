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

export function normalizeWhatsappTarget(rawPhoneOrJid: string): string {
  const raw = String(rawPhoneOrJid || '').trim();
  if (!raw) return '';
  if (raw.toLowerCase().endsWith('@lid')) {
    const digits = raw.split('@')[0].split(':')[0].replace(/\D/g, '');
    return digits ? `${digits}@lid` : '';
  }
  return normalizeWhatsappNumber(raw);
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
  status?: number;
  error?: string;
  instances: EvolutionGoInstanceSummary[];
}> {
  const res = await evoGlobalFetch<any>('/instance/all', { method: 'GET' });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: res.error || `HTTP ${res.status}`,
      instances: [],
    };
  }
  return { ok: true, status: res.status, instances: parseInstanceList(res.data) };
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
  const target = String(instanceName || '').trim();
  if (!target) return false;
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured) {
    console.warn(`[Chatbot Evolution] No se puede eliminar "${target}": Evolution GO no está configurado.`);
    return false;
  }

  // Logout / disconnect best-effort primero para desvincular limpiamente la sesión en WhatsApp
  await evoInstanceFetch<any>(target, '/instance/logout', { method: 'DELETE' }).catch(() => {});
  await evoInstanceFetch<any>(target, '/instance/disconnect', { method: 'POST' }).catch(() => {});
  instanceTokenCache.delete(target);

  const MAX_ATTEMPTS = 3;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const listRes = await listAllEvolutionGoInstances();
    if (!listRes.ok) {
      console.warn(
        `[Chatbot Evolution] Falló la consulta GET /instance/all buscando "${target}" (intento ${attempt}/${MAX_ATTEMPTS}, status=${listRes.status ?? 'N/A'}): ${listRes.error || 'Error desconocido'}`
      );
      if (attempt < MAX_ATTEMPTS) {
        await sleep(1500 * attempt);
      }
      continue;
    }

    const existing =
      listRes.instances.find((it) => it.name === target || it.id === target) || null;
    if (!existing) {
      return true;
    }

    if (existing.name) {
      instanceTokenCache.delete(existing.name);
    }

    // Swagger de Evolution GO: DELETE /instance/delete/{instanceId} con API key global
    const candidates = Array.from(
      new Set([existing.id, existing.name, target].filter((v): v is string => Boolean(v && v.trim())))
    );

    let deleteSucceeded = false;
    let lastStatus: number | undefined;
    let lastError: string | undefined;

    for (const candidate of candidates) {
      const delRes = await evoGlobalFetch<any>(
        `/instance/delete/${encodeURIComponent(candidate)}`,
        { method: 'DELETE' }
      );
      if (delRes.ok || delRes.status === 404) {
        deleteSucceeded = true;
        break;
      }
      lastStatus = delRes.status;
      lastError = delRes.error;
      console.warn(
        `[Chatbot Evolution] Falló DELETE /instance/delete/${candidate} para "${target}" (intento ${attempt}/${MAX_ATTEMPTS}, status=${delRes.status}): ${delRes.error || 'Error desconocido'}`
      );
    }

    if (!deleteSucceeded) {
      if (attempt < MAX_ATTEMPTS) {
        await sleep(1500 * attempt);
      } else {
        console.error(
          `[Chatbot Evolution] No se pudo eliminar la instancia "${target}" tras ${MAX_ATTEMPTS} intentos (último status=${lastStatus ?? 'N/A'}): ${lastError || 'Error desconocido'}`
        );
      }
      continue;
    }

    // Verificar en la lista que la instancia ya no exista en Evolution GO
    const verifyRes = await listAllEvolutionGoInstances();
    if (!verifyRes.ok) {
      console.warn(
        `[Chatbot Evolution] No se pudo verificar el borrado de "${target}" en GET /instance/all (intento ${attempt}/${MAX_ATTEMPTS}, status=${verifyRes.status ?? 'N/A'}): ${verifyRes.error || 'Error desconocido'}`
      );
    } else {
      const stillExists = verifyRes.instances.some(
        (it) => it.name === target || it.id === target || (existing.id && it.id === existing.id)
      );
      if (!stillExists) {
        return true;
      }
      console.warn(
        `[Chatbot Evolution] La instancia "${target}" (id=${existing.id || 'N/A'}) sigue apareciendo tras DELETE (intento ${attempt}/${MAX_ATTEMPTS}).`
      );
    }

    if (attempt < MAX_ATTEMPTS) {
      await sleep(1500 * attempt);
    }
  }

  console.error(
    `[Chatbot Evolution] Se agotaron los ${MAX_ATTEMPTS} intentos y la instancia "${target}" no pudo eliminarse de Evolution GO.`
  );
  return false;
}

function isLidLookupError(errMsg?: string): boolean {
  const msg = String(errMsg || '').toLowerCase();
  return (
    msg.includes('no lid found') ||
    msg.includes('not on whatsapp') ||
    (msg.includes('lid') && msg.includes('not found'))
  );
}

async function postEvolutionText(
  instanceName: string,
  target: string,
  text: string
): Promise<{ ok: boolean; status: number; data: any; error?: string }> {
  const payload: Record<string, any> = {
    number: target,
    text,
    delay: 0,
  };
  if (target.includes('@')) {
    payload.formatJid = false;
  }
  const body = JSON.stringify(payload);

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

  return res;
}

export async function sendEvolutionTextMessage(
  instanceName: string,
  phone: string,
  text: string
): Promise<{ ok: boolean; externalMessageId?: string | null; resolvedTarget?: string; error?: string }> {
  const target = normalizeWhatsappTarget(phone);
  if (!target) {
    return { ok: false, error: 'Número de teléfono inválido' };
  }

  let effectiveTarget = target;
  let res = await postEvolutionText(instanceName, effectiveTarget, text);

  // If a stored bare numeric ID (13+ digits, e.g. 42812854800433) was actually a WhatsApp @lid,
  // Evolution Go rejects <id>@s.whatsapp.net with "no LID found"; retry directly with <id>@lid.
  if (!res.ok && !effectiveTarget.includes('@') && effectiveTarget.length >= 13 && isLidLookupError(res.error)) {
    const lidTarget = `${effectiveTarget}@lid`;
    const lidRes = await postEvolutionText(instanceName, lidTarget, text);
    if (lidRes.ok) {
      res = lidRes;
      effectiveTarget = lidTarget;
    }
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
    ...(effectiveTarget !== target ? { resolvedTarget: effectiveTarget } : {}),
  };
}

// ---------------------------------------------------------------------------
// Comportamiento humano, anti-bloqueo y cola de envío por instancia
// ---------------------------------------------------------------------------

function readIntEnv(name: string, fallback: number, min = 0): number {
  const raw = process.env[name];
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.round(parsed));
}

export const HUMAN_READ_DELAY_MIN_MS = readIntEnv('CHATBOT_HUMAN_READ_DELAY_MIN_MS', 1500, 0);
export const HUMAN_READ_DELAY_MAX_MS = Math.max(
  HUMAN_READ_DELAY_MIN_MS,
  readIntEnv('CHATBOT_HUMAN_READ_DELAY_MAX_MS', 4000, 0)
);
export const HUMAN_MS_PER_CHAR = readIntEnv('CHATBOT_HUMAN_MS_PER_CHAR', 50, 1);
export const HUMAN_TYPING_JITTER_PCT = Math.min(
  80,
  readIntEnv('CHATBOT_HUMAN_TYPING_JITTER_PCT', 20, 0)
);
export const HUMAN_TYPING_MIN_MS = readIntEnv('CHATBOT_HUMAN_TYPING_MIN_MS', 1000, 0);
export const HUMAN_TYPING_MAX_MS = Math.max(
  HUMAN_TYPING_MIN_MS,
  readIntEnv('CHATBOT_HUMAN_TYPING_MAX_MS', 7000, 0)
);
export const HUMAN_CHUNK_GAP_MIN_MS = readIntEnv('CHATBOT_HUMAN_CHUNK_GAP_MIN_MS', 500, 0);
export const HUMAN_CHUNK_GAP_MAX_MS = Math.max(
  HUMAN_CHUNK_GAP_MIN_MS,
  readIntEnv('CHATBOT_HUMAN_CHUNK_GAP_MAX_MS', 1500, 0)
);
export const HUMAN_CHUNK_MAX_CHARS = readIntEnv('CHATBOT_HUMAN_CHUNK_MAX_CHARS', 300, 80);
export const HUMAN_CHUNK_MAX_PARTS = readIntEnv('CHATBOT_HUMAN_CHUNK_MAX_PARTS', 3, 1);
export const INSTANCE_SEND_MIN_INTERVAL_MS = readIntEnv('CHATBOT_INSTANCE_SEND_MIN_INTERVAL_MS', 2000, 0);
export const STATUS_ALERT_TYPING_MS = readIntEnv('CHATBOT_STATUS_ALERT_TYPING_MS', 800, 0);

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomIntBetween(minMs: number, maxMs: number): number {
  const low = Math.min(minMs, maxMs);
  const high = Math.max(minMs, maxMs);
  if (high <= low) return low;
  return low + Math.floor(Math.random() * (high - low + 1));
}

function computeTypingDurationMs(partLength: number): number {
  const base = partLength * HUMAN_MS_PER_CHAR;
  const jitterRatio = HUMAN_TYPING_JITTER_PCT / 100;
  const factor = 1 + (Math.random() * 2 - 1) * jitterRatio;
  const jittered = Math.round(base * factor);
  return Math.max(HUMAN_TYPING_MIN_MS, Math.min(HUMAN_TYPING_MAX_MS, jittered));
}

// Cola secuencial simple por instanceName con intervalo mínimo entre envíos salientes
const instanceSendQueue = new Map<string, Promise<void>>();
const instanceLastSendAt = new Map<string, number>();

export function enqueueInstanceSend<T>(
  instanceName: string,
  task: () => Promise<T>
): Promise<T> {
  const queueKey = (instanceName || 'default').trim() || 'default';
  const prev = instanceSendQueue.get(queueKey) || Promise.resolve();

  const resultPromise = prev
    .catch(() => {})
    .then(async () => {
      const lastSentAt = instanceLastSendAt.get(queueKey) || 0;
      const elapsed = Date.now() - lastSentAt;
      if (lastSentAt > 0 && elapsed < INSTANCE_SEND_MIN_INTERVAL_MS) {
        await sleep(INSTANCE_SEND_MIN_INTERVAL_MS - elapsed);
      }
      try {
        return await task();
      } finally {
        instanceLastSendAt.set(queueKey, Date.now());
      }
    });

  const tail = resultPromise.then(
    () => undefined,
    () => undefined
  );
  instanceSendQueue.set(queueKey, tail);
  void tail.finally(() => {
    if (instanceSendQueue.get(queueKey) === tail) {
      instanceSendQueue.delete(queueKey);
    }
  });

  return resultPromise;
}

/**
 * Envía señal de presencia ("composing" | "paused") en Evolution GO (POST /message/presence).
 * Best effort: nunca lanza error ni bloquea el flujo.
 */
export async function sendEvolutionPresence(
  instanceName: string,
  phone: string,
  state: 'composing' | 'paused',
  isAudio = false
): Promise<boolean> {
  try {
    const number = normalizeWhatsappTarget(phone);
    if (!instanceName || !number || !getEvolutionConfig().isConfigured) {
      return false;
    }

    const res = await evoInstanceFetch<any>(instanceName, '/message/presence', {
      method: 'POST',
      body: JSON.stringify({
        number,
        state,
        isAudio,
        delay: 0,
      }),
    });

    if (!res.ok) {
      console.warn(
        `[Chatbot Evolution] No se pudo enviar presencia (${state}) en ${instanceName}:`,
        res.error || res.status
      );
      return false;
    }
    return true;
  } catch (err: any) {
    console.warn(
      `[Chatbot Evolution] Error enviando presencia (${state}) en ${instanceName}:`,
      err?.message || err
    );
    return false;
  }
}

/**
 * Marca uno o varios mensajes entrantes como leídos en Evolution GO (POST /message/markread).
 * Swagger de Evolution GO espera { number, id: string[] }.
 * Best effort: nunca lanza error ni bloquea el flujo.
 */
export async function markEvolutionMessageRead(
  instanceName: string,
  chat: string,
  messageId: string | string[]
): Promise<boolean> {
  try {
    const number = normalizeWhatsappTarget(chat) || String(chat || '').trim();
    const ids = (Array.isArray(messageId) ? messageId : [messageId])
      .map((id) => String(id || '').trim())
      .filter(Boolean);

    if (!instanceName || !number || ids.length === 0 || !getEvolutionConfig().isConfigured) {
      return false;
    }

    const res = await evoInstanceFetch<any>(instanceName, '/message/markread', {
      method: 'POST',
      body: JSON.stringify({
        number,
        id: ids,
      }),
    });

    if (!res.ok) {
      console.warn(
        `[Chatbot Evolution] No se pudo marcar leído en ${instanceName}:`,
        res.error || res.status
      );
      return false;
    }
    return true;
  } catch (err: any) {
    console.warn(
      `[Chatbot Evolution] Error marcando mensaje como leído en ${instanceName}:`,
      err?.message || err
    );
    return false;
  }
}

/**
 * Divide una respuesta en partes cortas (máximo ~maxChars y máximo maxParts),
 * respetando párrafos (saltos de línea dobles) y oraciones sin perder contenido.
 */
export function splitMessageIntoHumanChunks(
  text: string,
  maxChars = HUMAN_CHUNK_MAX_CHARS,
  maxParts = HUMAN_CHUNK_MAX_PARTS
): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (maxParts <= 1) return [clean];
  if (clean.length <= maxChars && !/\n\s*\n/.test(clean)) {
    return [clean];
  }

  const splitOversizedSegment = (segment: string): string[] => {
    if (segment.length <= maxChars) return [segment];

    // Intentar primero por líneas simples, luego por fin de oración
    const lines = segment
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    const units: string[] = [];

    for (const line of lines) {
      if (line.length <= maxChars) {
        units.push(line);
        continue;
      }
      const sentences = line
        .split(/(?<=[.!?…])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const sentence of sentences) {
        if (sentence.length <= maxChars) {
          units.push(sentence);
        } else {
          // Corte por palabras si una oración excede maxChars
          let rest = sentence;
          while (rest.length > maxChars) {
            let cut = rest.lastIndexOf(' ', maxChars);
            if (cut < Math.floor(maxChars * 0.4)) cut = maxChars;
            units.push(rest.slice(0, cut).trim());
            rest = rest.slice(cut).trim();
          }
          if (rest) units.push(rest);
        }
      }
    }

    const packed: string[] = [];
    let current = '';
    for (const u of units) {
      if (!current) {
        current = u;
      } else if (current.length + 1 + u.length <= maxChars) {
        current = `${current}\n${u}`;
      } else {
        packed.push(current);
        current = u;
      }
    }
    if (current) packed.push(current);
    return packed;
  };

  const paragraphs = clean
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const pieces: string[] = [];
  for (const para of paragraphs) {
    pieces.push(...splitOversizedSegment(para));
  }

  // Agrupar piezas pequeñas consecutivas hasta maxChars
  const grouped: string[] = [];
  let buf = '';
  for (const piece of pieces) {
    if (!buf) {
      buf = piece;
    } else if (buf.length + 2 + piece.length <= maxChars) {
      buf = `${buf}\n\n${piece}`;
    } else {
      grouped.push(buf);
      buf = piece;
    }
  }
  if (buf) grouped.push(buf);

  // Limitar a maxParts combinando las últimas piezas para no truncar información útil
  while (grouped.length > maxParts) {
    const tail = grouped.pop()!;
    grouped[grouped.length - 1] = `${grouped[grouped.length - 1]}\n\n${tail}`;
  }

  return grouped;
}

/**
 * Envía una respuesta simulando comportamiento humano dentro de la cola por instancia:
 * a) marca el mensaje entrante como leído (best effort)
 * b) pausa inicial de lectura (1.5-4s)
 * c) divide el texto en partes cortas (<=300 chars, max 3 partes)
 * d) por parte: composing -> espera proporcional (~50ms/char ±20%, 1-7s) -> envío -> paused
 * e) pausa breve entre partes (0.5-1.5s)
 * f) retorna externalMessageId del último (o primer) mensaje enviado
 */
export async function sendHumanLikeReply(
  instanceName: string,
  phone: string,
  text: string,
  incomingMessageId?: string | null
): Promise<{ ok: boolean; externalMessageId?: string | null; resolvedTarget?: string; error?: string }> {
  return enqueueInstanceSend(instanceName, async () => {
    let activeTarget = phone;
    if (incomingMessageId) {
      await markEvolutionMessageRead(instanceName, activeTarget, incomingMessageId);
    }

    const readDelayMs = randomIntBetween(HUMAN_READ_DELAY_MIN_MS, HUMAN_READ_DELAY_MAX_MS);
    await sleep(readDelayMs);

    const parts = splitMessageIntoHumanChunks(text, HUMAN_CHUNK_MAX_CHARS, HUMAN_CHUNK_MAX_PARTS);
    if (parts.length === 0) {
      return { ok: false, error: 'Mensaje vacío' };
    }

    let firstExternalId: string | null = null;
    let lastExternalId: string | null = null;
    let resolvedTarget: string | undefined;
    let lastError: string | undefined;
    let anySent = false;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      await sendEvolutionPresence(instanceName, activeTarget, 'composing', false);
      await sleep(computeTypingDurationMs(part.length));

      const sent = await sendEvolutionTextMessage(instanceName, activeTarget, part);
      if (sent.resolvedTarget) {
        activeTarget = sent.resolvedTarget;
        resolvedTarget = sent.resolvedTarget;
      }
      await sendEvolutionPresence(instanceName, activeTarget, 'paused', false);

      if (sent.ok) {
        anySent = true;
        if (sent.externalMessageId) {
          if (!firstExternalId) firstExternalId = sent.externalMessageId;
          lastExternalId = sent.externalMessageId;
        }
      } else {
        lastError = sent.error;
        break;
      }

      if (i < parts.length - 1) {
        const gapMs = randomIntBetween(HUMAN_CHUNK_GAP_MIN_MS, HUMAN_CHUNK_GAP_MAX_MS);
        await sleep(gapMs);
      }
    }

    if (!anySent) {
      return { ok: false, error: lastError || 'No se pudo enviar respuesta por WhatsApp' };
    }

    return {
      ok: true,
      externalMessageId: lastExternalId || firstExternalId,
      ...(resolvedTarget ? { resolvedTarget } : {}),
      ...(lastError ? { error: lastError } : {}),
    };
  });
}

/**
 * Envía avisos operativos o respuestas manuales usando únicamente la cola secuencial por instancia
 * con un pequeño "composing" sin pausas largas de lectura/escritura.
 */
export async function sendQueuedEvolutionAlert(
  instanceName: string,
  phone: string,
  text: string
): Promise<{ ok: boolean; externalMessageId?: string | null; resolvedTarget?: string; error?: string }> {
  return enqueueInstanceSend(instanceName, async () => {
    if (STATUS_ALERT_TYPING_MS > 0) {
      await sendEvolutionPresence(instanceName, phone, 'composing', false);
      await sleep(STATUS_ALERT_TYPING_MS);
    }
    const sent = await sendEvolutionTextMessage(instanceName, phone, text);
    if (STATUS_ALERT_TYPING_MS > 0) {
      await sendEvolutionPresence(instanceName, sent.resolvedTarget || phone, 'paused', false);
    }
    return sent;
  });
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
