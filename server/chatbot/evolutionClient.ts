import crypto from 'node:crypto';
import sharp from 'sharp';
import {
  hasDistributedPresence,
  markDistributedPresence,
  reserveDistributedCooldownSlot,
} from '../core';
import { detectFileSignature } from '../privateMediaCrypto';

export interface EvolutionConfig {
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
  isConfigured: boolean;
}

export const EVOLUTION_GO_SUBSCRIBE_EVENTS = [
  'MESSAGE',
  'READ_RECEIPT',
  'CONNECTION',
  'QRCODE',
  'CHAT_PRESENCE',
  'HISTORY_SYNC',
  'CONTACT',
] as const;

export const DEFAULT_EVOLUTION_ADVANCED_SETTINGS = {
  alwaysOnline: false,
  rejectCall: false,
  msgRejectCall: '',
  readMessages: false,
  ignoreGroups: true,
  ignoreStatus: true,
} as const;

// In-memory cache mapping instanceName -> instance token discovered from Evolution Go
const instanceTokenCache = new Map<string, string>();

export function getEvolutionConfig(): EvolutionConfig {
  const baseUrl = (process.env.EVOLUTION_GO_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const apiKey = (process.env.EVOLUTION_GO_API_KEY || '').trim();
  const webhookSecret = (process.env.EVOLUTION_GO_WEBHOOK_SECRET || '').trim();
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
  const withoutJid = String(rawPhone || '').split('@')[0].split(':')[0].split('.')[0];
  return withoutJid.replace(/\D/g, '');
}

export function normalizeWhatsappTarget(rawPhoneOrJid: string): string {
  const raw = String(rawPhoneOrJid || '').trim();
  if (!raw) return '';
  const atIdx = raw.indexOf('@');
  if (atIdx !== -1) {
    const userRaw = raw.slice(0, atIdx).trim();
    const serverRaw = raw.slice(atIdx + 1).split(':')[0].trim().toLowerCase();
    if (!userRaw || !serverRaw) return '';
    if (
      serverRaw === 'lid' ||
      serverRaw === 'hosted.lid' ||
      serverRaw === 's.whatsapp.net' ||
      serverRaw === 'c.us' ||
      serverRaw === 'hosted'
    ) {
      const digits = userRaw.split(':')[0].split('.')[0].replace(/\D/g, '');
      return digits ? `${digits}@${serverRaw}` : '';
    }
    const cleanUser = userRaw.split(':')[0].trim();
    return cleanUser ? `${cleanUser}@${serverRaw}` : '';
  }
  return normalizeWhatsappNumber(raw);
}

export function isLidJid(target: string): boolean {
  const lower = String(target || '').trim().toLowerCase();
  return lower.endsWith('@lid') || lower.endsWith('@hosted.lid');
}

export function resolveFallbackRealPhoneJid(
  fallbackRealPhone?: string | null,
  currentTarget?: string
): string | null {
  const digits = normalizeWhatsappNumber(fallbackRealPhone || '');
  if (!digits || digits.length < 7) return null;
  const currentLower = String(currentTarget || '').trim().toLowerCase();
  if (
    currentLower === `${digits}@s.whatsapp.net` ||
    currentLower === `${digits}@c.us` ||
    currentLower === digits
  ) {
    return null;
  }
  return `${digits}@s.whatsapp.net`;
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
      signal: init.signal ?? AbortSignal.timeout(20000),
    });

    const text = await resp.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text };
    }

    if (!resp.ok) {
      // Official Evolution Go ErrorResponse: { success: false, error: { code, message }, meta }
      const errObj = parsed?.error && typeof parsed.error === 'object' ? parsed.error : null;
      const msg =
        errObj?.message ||
        (typeof parsed?.error === 'string' ? parsed.error : null) ||
        errObj?.code ||
        parsed?.message ||
        parsed?.data?.message ||
        (typeof parsed?.raw === 'string' && parsed.raw.trim() ? parsed.raw.trim() : null) ||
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
  ignoreGroups?: boolean;
  ignoreStatus?: boolean;
}

function parseInstanceList(payload: any): EvolutionGoInstanceSummary[] {
  const rawArr = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : [];

  return rawArr
    .map((item: any) => {
      const name = String(item?.name || '').trim();
      if (!name) return null;
      const token = item?.token;
      if (token) {
        instanceTokenCache.set(name, String(token));
      }
      const connected = Boolean(item?.connected);
      const jid = item?.jid ? String(item.jid).trim() || null : null;
      // /instance/all may omit loggedIn; jid is only populated while the session is paired
      const loggedIn =
        item?.loggedIn !== undefined ? Boolean(item.loggedIn) : Boolean(jid);
      return {
        id: item?.id ? String(item.id) : undefined,
        name,
        token: token ? String(token) : undefined,
        connected,
        loggedIn,
        jid,
        webhook: item?.webhook || null,
        events: item?.events || null,
        ignoreGroups: item?.ignoreGroups !== undefined ? Boolean(item.ignoreGroups) : undefined,
        ignoreStatus: item?.ignoreStatus !== undefined ? Boolean(item.ignoreStatus) : undefined,
      };
    })
    .filter(Boolean) as EvolutionGoInstanceSummary[];
}

export function hasAllRequiredEvolutionEvents(eventsRaw?: string | null): boolean {
  if (!eventsRaw) return false;
  const current = new Set(
    String(eventsRaw)
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  );
  if (current.has('ALL')) return true;
  return EVOLUTION_GO_SUBSCRIBE_EVENTS.every((ev) => current.has(ev));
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
  webhookUrl: string,
  opts?: { preserveIfPaired?: boolean }
): Promise<{
  ok: boolean;
  qrBase64?: string | null;
  qrCode?: string | null;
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
      if (existing.id && (!existing.ignoreGroups || !existing.ignoreStatus)) {
        await ensureEvolutionAdvancedSettings(instanceName, existing.id).catch(() => false);
      }
      return {
        ok: true,
        state: 'open',
        phone: existing.jid ? normalizeWhatsappNumber(String(existing.jid)) : null,
      };
    }
    if (opts?.preserveIfPaired && existing.loggedIn) {
      return connectEvolutionInstance(instanceName, webhookUrl);
    }
    // Delete stale/unpaired instance so the store can link ANY WhatsApp number cleanly
    await deleteEvolutionInstance(instanceName).catch(() => false);
  }

  // 2. Create new instance via POST /instance/create with Global API Key & default advancedSettings
  const desiredToken = deriveInstanceToken(instanceName);
  const createPayload = {
    name: instanceName,
    token: desiredToken,
    advancedSettings: { ...DEFAULT_EVOLUTION_ADVANCED_SETTINGS },
  };

  const created = await evoGlobalFetch<any>('/instance/create', {
    method: 'POST',
    body: JSON.stringify(createPayload),
  });

  if (created.ok) {
    const createdData = created.data?.data || created.data || {};
    const returnedToken = createdData?.token || desiredToken;
    if (returnedToken) {
      instanceTokenCache.set(instanceName, String(returnedToken));
    }

    const createdId = createdData?.id ? String(createdData.id).trim() : '';
    const hasIgnoreFlags =
      createdData?.ignoreGroups === true && createdData?.ignoreStatus === true;
    if (!hasIgnoreFlags) {
      await ensureEvolutionAdvancedSettings(instanceName, createdId || undefined).catch(
        () => false
      );
    }

    const inlineQr = extractQrFromPayload(created.data);
    if (inlineQr.base64 || inlineQr.code) {
      await setEvolutionWebhook(instanceName, webhookUrl).catch(() => {});
      return {
        ok: true,
        qrBase64: inlineQr.base64,
        qrCode: inlineQr.code,
        state: 'connecting',
      };
    }
  } else if (created.status !== 400 && created.status !== 403 && created.status !== 409) {
    return { ok: false, error: created.error || 'No se pudo crear la instancia en Evolution Go' };
  }

  // 3. Connect & subscribe webhook, then fetch QR
  return connectEvolutionInstance(instanceName, webhookUrl);
}

export async function fetchEvolutionQrCode(instanceName: string): Promise<{
  ok: boolean;
  status: number;
  notFound?: boolean;
  qrBase64?: string | null;
  qrCode?: string | null;
  error?: string;
}> {
  const qrRes = await evoInstanceFetch<any>(instanceName, '/instance/qr', {
    method: 'GET',
  });
  if (!qrRes.ok) {
    return {
      ok: false,
      status: qrRes.status,
      notFound: qrRes.status === 404,
      qrBase64: null,
      qrCode: null,
      error: qrRes.error,
    };
  }
  const qr = extractQrFromPayload(qrRes.data);
  return {
    ok: true,
    status: qrRes.status,
    qrBase64: qr.base64,
    qrCode: qr.code,
  };
}

export async function connectEvolutionInstance(
  instanceName: string,
  webhookUrl?: string
): Promise<{
  ok: boolean;
  qrBase64?: string | null;
  qrCode?: string | null;
  state?: 'open' | 'connecting' | 'close';
  phone?: string | null;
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
    return { ok: true, state: 'open', phone: statusRes.phone || null };
  }

  const inlineQr = extractQrFromPayload(connectRes.data);
  if (inlineQr.base64 || inlineQr.code) {
    return {
      ok: true,
      qrBase64: inlineQr.base64,
      qrCode: inlineQr.code,
      state: 'connecting',
    };
  }

  // Evolution Go exposes GET /instance/qr using the instance token
  let qrRes = await fetchEvolutionQrCode(instanceName);

  // whatsmeow may take ~300-700ms after POST /instance/connect to receive the first QR from WhatsApp
  if (connectRes.ok && (!qrRes.ok || (!qrRes.qrBase64 && !qrRes.qrCode))) {
    await sleep(650);
    const lateStatus = await getEvolutionConnectionState(instanceName);
    if (lateStatus.ok && lateStatus.state === 'open') {
      return { ok: true, state: 'open', phone: lateStatus.phone || null };
    }
    qrRes = await fetchEvolutionQrCode(instanceName);
  }

  if (qrRes.ok && (qrRes.qrBase64 || qrRes.qrCode)) {
    return {
      ok: true,
      qrBase64: qrRes.qrBase64,
      qrCode: qrRes.qrCode,
      state: 'connecting',
    };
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
    state: statusRes.state || 'close',
  };
}

export async function getEvolutionConnectionState(instanceName: string): Promise<{
  ok: boolean;
  status: number;
  notFound?: boolean;
  state?: 'open' | 'connecting' | 'close';
  connected?: boolean;
  loggedIn?: boolean;
  phone?: string | null;
  webhook?: string | null;
  error?: string;
}> {
  const res = await evoInstanceFetch<any>(instanceName, '/instance/status', {
    method: 'GET',
  });

  if (!res.ok) {
    // Fallback to global /instance/all inspection
    const listRes = await listAllEvolutionGoInstances().catch(() => null);
    if (listRes?.ok) {
      const found = listRes.instances.find((it) => it.name === instanceName) || null;
      if (found) {
        const state: 'open' | 'connecting' | 'close' = found.connected
          ? found.loggedIn
            ? 'open'
            : 'connecting'
          : 'close';
        return {
          ok: true,
          status: 200,
          state,
          connected: Boolean(found.connected),
          loggedIn: Boolean(found.loggedIn),
          phone: found.jid ? normalizeWhatsappNumber(String(found.jid)) : null,
          webhook: found.webhook || null,
        };
      }
      return {
        ok: false,
        status: 404,
        notFound: true,
        error: res.error || 'Instancia no encontrada en Evolution Go',
      };
    }
    return {
      ok: false,
      status: res.status,
      notFound: false,
      error: res.error || listRes?.error,
    };
  }

  // Official GET /instance/status response: { data: { Connected, LoggedIn, Name }, message: "success" }
  const payload = res.data?.data || res.data || {};
  const connected = Boolean(payload?.Connected ?? payload?.connected);
  const rawLoggedIn = payload?.LoggedIn ?? payload?.loggedIn;
  const jid = payload?.Jid || payload?.jid || null;
  const loggedIn =
    rawLoggedIn !== undefined ? Boolean(rawLoggedIn) : jid ? true : connected ? true : undefined;

  let state: 'open' | 'connecting' | 'close' = 'close';
  if (connected) {
    state = rawLoggedIn === false ? 'connecting' : 'open';
  }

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
    connected,
    loggedIn,
    phone,
    webhook,
  };
}

export async function ensureEvolutionAdvancedSettings(
  instanceName: string,
  instanceId?: string | null
): Promise<boolean> {
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured) return false;

  let resolvedId = instanceId ? String(instanceId).trim() : '';
  if (!resolvedId) {
    const found = await findEvolutionGoInstance(instanceName).catch(() => null);
    resolvedId = found?.id ? String(found.id).trim() : '';
  }
  if (!resolvedId) return false;

  const res = await evoInstanceFetch<any>(
    instanceName,
    `/instance/${encodeURIComponent(resolvedId)}/advanced-settings`,
    {
      method: 'PUT',
      body: JSON.stringify({ ...DEFAULT_EVOLUTION_ADVANCED_SETTINGS }),
    }
  );
  return res.ok;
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

  // Official Evolution Go text endpoint: POST /send/text
  return evoInstanceFetch<any>(instanceName, '/send/text', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

const OUTGOING_PENDING_TTL_MS = 180_000;
const OUTGOING_SENT_ID_TTL_MS = 10 * 60 * 1000;

interface PendingOutgoingEchoEntry {
  id: number;
  instanceName: string;
  recipients: Set<string>;
  textNorm: string;
  mediaType?: string | null;
  expiresAt: number;
}

let pendingEchoSeq = 1;
const pendingOutgoingEchoes: PendingOutgoingEchoEntry[] = [];
const botSentMessageExpiries = new Map<string, number>();

function normalizeEchoText(text: string): string {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildEchoRecipientSet(
  phone?: string | null,
  fallbackRealPhone?: string | null
): Set<string> {
  const set = new Set<string>();
  for (const raw of [phone, fallbackRealPhone]) {
    const val = String(raw || '').trim();
    if (!val) continue;
    const normTarget = normalizeWhatsappTarget(val);
    if (normTarget) set.add(normTarget.toLowerCase());
    const digits = normalizeWhatsappNumber(val);
    if (digits) set.add(digits);
  }
  return set;
}

function pruneOutgoingEchoState(now = Date.now()): void {
  for (let i = pendingOutgoingEchoes.length - 1; i >= 0; i--) {
    if (pendingOutgoingEchoes[i].expiresAt <= now) {
      pendingOutgoingEchoes.splice(i, 1);
    }
  }
  for (const [k, exp] of botSentMessageExpiries.entries()) {
    if (exp <= now) {
      botSentMessageExpiries.delete(k);
    }
  }
}

export function extractExternalMessageIdFromEvolutionResponse(data: any): string | null {
  if (!data || typeof data !== 'object') return null;
  const firstArrayItem = Array.isArray(data?.data) ? data.data[0] : Array.isArray(data) ? data[0] : null;
  const candidates = [
    data?.data?.Info?.ID,
    data?.data?.Info?.Id,
    data?.data?.info?.id,
    data?.data?.Key?.ID,
    data?.data?.Key?.Id,
    data?.data?.key?.id,
    data?.data?.message?.key?.id,
    data?.data?.message?.Key?.ID,
    data?.data?.Id,
    data?.data?.ID,
    data?.data?.id,
    data?.data?.messageId,
    data?.data?.MessageId,
    data?.data?.MessageID,
    data?.Info?.ID,
    data?.Info?.Id,
    data?.info?.id,
    data?.Key?.ID,
    data?.Key?.Id,
    data?.key?.id,
    data?.message?.key?.id,
    data?.message?.Key?.ID,
    data?.messageId,
    data?.MessageId,
    data?.MessageID,
    data?.Id,
    data?.ID,
    data?.id,
    firstArrayItem?.Info?.ID,
    firstArrayItem?.key?.id,
    firstArrayItem?.messageId,
    firstArrayItem?.id,
  ];
  for (const c of candidates) {
    if (c !== undefined && c !== null) {
      const clean = String(c).trim();
      if (clean) return clean;
    }
  }
  return null;
}

export function registerBotSentMessageId(
  externalMessageId?: string | null,
  instanceName?: string | null
): void {
  const cleanId = String(externalMessageId || '').trim();
  if (!cleanId) return;
  const now = Date.now();
  pruneOutgoingEchoState(now);
  const expiresAt = now + OUTGOING_SENT_ID_TTL_MS;
  const keys = [`*:${cleanId}`, cleanId];
  const inst = String(instanceName || '').trim();
  if (inst) {
    keys.push(`${inst}:${cleanId}`);
  }
  for (const key of keys) {
    botSentMessageExpiries.set(key, expiresAt);
  }
  void markDistributedPresence(
    'wa_bot_sent',
    inst ? `${inst}:${cleanId}` : `*:${cleanId}`,
    OUTGOING_SENT_ID_TTL_MS
  ).catch(() => {});
  void markDistributedPresence('wa_bot_sent', cleanId, OUTGOING_SENT_ID_TTL_MS).catch(() => {});
}

export function isBotSentMessageId(
  externalMessageId?: string | null,
  instanceName?: string | null
): boolean {
  const cleanId = String(externalMessageId || '').trim();
  if (!cleanId) return false;
  const now = Date.now();
  pruneOutgoingEchoState(now);
  const inst = String(instanceName || '').trim();
  const candidates = inst ? [`${inst}:${cleanId}`, `*:${cleanId}`, cleanId] : [`*:${cleanId}`, cleanId];
  for (const key of candidates) {
    const exp = botSentMessageExpiries.get(key);
    if (exp !== undefined && exp > now) {
      return true;
    }
  }
  return false;
}

export async function isBotSentMessageIdAsync(
  externalMessageId?: string | null,
  instanceName?: string | null
): Promise<boolean> {
  if (isBotSentMessageId(externalMessageId, instanceName)) return true;
  const cleanId = String(externalMessageId || '').trim();
  if (!cleanId) return false;
  const inst = String(instanceName || '').trim();
  if (inst && (await hasDistributedPresence('wa_bot_sent', `${inst}:${cleanId}`))) {
    return true;
  }
  return hasDistributedPresence('wa_bot_sent', cleanId);
}

export function registerSentExternalMessageId(
  instanceName: string,
  externalMessageId?: string | null
): void {
  registerBotSentMessageId(externalMessageId, instanceName);
}

export function consumeOutgoingEcho(params: {
  instanceName?: string | null;
  recipients: Array<string | null | undefined>;
  externalMessageId?: string | null;
  text?: string | null;
  mediaType?: string | null;
}): boolean {
  const now = Date.now();
  pruneOutgoingEchoState(now);

  const inst = String(params.instanceName || '').trim();
  const cleanId = String(params.externalMessageId || '').trim();
  if (cleanId && isBotSentMessageId(cleanId, inst)) {
    return true;
  }

  const textNorm = normalizeEchoText(params.text || '');
  const cleanMediaType = params.mediaType ? String(params.mediaType).trim().toLowerCase() : null;
  if (!textNorm && !cleanMediaType) return false;

  const incomingRecipients = new Set<string>();
  for (const r of params.recipients) {
    const val = String(r || '').trim();
    if (!val) continue;
    const normTarget = normalizeWhatsappTarget(val);
    if (normTarget) incomingRecipients.add(normTarget.toLowerCase());
    const digits = normalizeWhatsappNumber(val);
    if (digits) incomingRecipients.add(digits);
  }

  for (let i = 0; i < pendingOutgoingEchoes.length; i++) {
    const entry = pendingOutgoingEchoes[i];
    if (entry.expiresAt <= now) continue;
    if (inst && entry.instanceName && entry.instanceName !== inst) continue;

    if (entry.mediaType || cleanMediaType) {
      if ((entry.mediaType || null) !== cleanMediaType) continue;
      if (entry.textNorm && textNorm && entry.textNorm !== textNorm) continue;
    } else if (entry.textNorm !== textNorm) {
      continue;
    }

    let recipientMatch = incomingRecipients.size === 0 || entry.recipients.size === 0;
    if (!recipientMatch) {
      for (const rec of incomingRecipients) {
        if (entry.recipients.has(rec)) {
          recipientMatch = true;
          break;
        }
      }
    }
    if (!recipientMatch) continue;

    pendingOutgoingEchoes.splice(i, 1);
    if (cleanId) {
      registerSentExternalMessageId(inst || entry.instanceName, cleanId);
    }
    return true;
  }

  return false;
}

export function clearOutgoingEchoTracker(): void {
  pendingOutgoingEchoes.length = 0;
  botSentMessageExpiries.clear();
}

export async function sendEvolutionTextMessage(
  instanceName: string,
  phone: string,
  text: string,
  fallbackRealPhone?: string | null
): Promise<{ ok: boolean; externalMessageId?: string | null; resolvedTarget?: string; error?: string }> {
  const target = normalizeWhatsappTarget(phone);
  if (!target) {
    return { ok: false, error: 'Número de teléfono inválido' };
  }

  pruneOutgoingEchoState();
  const pendingTokenId = pendingEchoSeq++;
  const textNorm = normalizeEchoText(text);
  const recipientSet = buildEchoRecipientSet(target, fallbackRealPhone);
  if (textNorm) {
    pendingOutgoingEchoes.push({
      id: pendingTokenId,
      instanceName: String(instanceName || '').trim(),
      recipients: recipientSet,
      textNorm,
      expiresAt: Date.now() + OUTGOING_PENDING_TTL_MS,
    });
  }

  const removePendingToken = () => {
    const idx = pendingOutgoingEchoes.findIndex((e) => e.id === pendingTokenId);
    if (idx !== -1) {
      pendingOutgoingEchoes.splice(idx, 1);
    }
  };

  let effectiveTarget = target;
  let res = await postEvolutionText(instanceName, effectiveTarget, text);

  if (!res.ok) {
    const origErrMsg = res.error || 'Error desconocido';
    console.error(
      `[Chatbot Evolution] Error enviando texto en ${instanceName} a ${target} (status=${res.status}): ${origErrMsg}`
    );
    const errors: string[] = [`${target} (status=${res.status}): ${origErrMsg}`];

    // If a stored bare numeric ID (13+ digits, e.g. 42812854800433) was actually a WhatsApp @lid,
    // Evolution Go rejects <id>@s.whatsapp.net with "no LID found"; retry directly with <id>@lid.
    if (!effectiveTarget.includes('@') && effectiveTarget.length >= 13 && isLidLookupError(res.error)) {
      const lidTarget = `${effectiveTarget}@lid`;
      recipientSet.add(lidTarget.toLowerCase());
      const lidRes = await postEvolutionText(instanceName, lidTarget, text);
      if (lidRes.ok) {
        res = lidRes;
        effectiveTarget = lidTarget;
      } else {
        const lidErrMsg = lidRes.error || 'Error desconocido';
        console.error(
          `[Chatbot Evolution] Error en reintento @lid enviando texto en ${instanceName} a ${lidTarget} (status=${lidRes.status}): ${lidErrMsg}`
        );
        errors.push(`${lidTarget} (status=${lidRes.status}): ${lidErrMsg}`);
      }
    }

    // Fallback to real @s.whatsapp.net phone if provided by webhook Alt/PN fields and @lid send failed
    if (!res.ok && (isLidJid(target) || (!target.includes('@') && target.length >= 13))) {
      const pnTarget = resolveFallbackRealPhoneJid(fallbackRealPhone, target);
      if (pnTarget) {
        recipientSet.add(pnTarget.toLowerCase());
        const pnRes = await postEvolutionText(instanceName, pnTarget, text);
        if (pnRes.ok) {
          res = pnRes;
          if (!target.includes('@')) {
            effectiveTarget = pnTarget;
          }
        } else {
          const pnErrMsg = pnRes.error || 'Error desconocido';
          console.error(
            `[Chatbot Evolution] Error en reintento teléfono real enviando texto en ${instanceName} a ${pnTarget} (status=${pnRes.status}): ${pnErrMsg}`
          );
          errors.push(`${pnTarget} (status=${pnRes.status}): ${pnErrMsg}`);
        }
      }
    }

    if (!res.ok) {
      const isDefinitiveClientError =
        res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429;
      if (isDefinitiveClientError) {
        removePendingToken();
      } else {
        // On timeout / 5xx / 429, Evolution Go may have already delivered the message asynchronously;
        // keep the echo token alive briefly so a delayed IsFromMe echo is not misclassified as owner manual reply.
        const entry = pendingOutgoingEchoes.find((e) => e.id === pendingTokenId);
        if (entry) {
          entry.expiresAt = Date.now() + 60_000;
        }
      }
      return { ok: false, error: errors.join(' | ') };
    }
  }

  const externalMessageId = extractExternalMessageIdFromEvolutionResponse(res.data);

  if (externalMessageId) {
    registerBotSentMessageId(externalMessageId, instanceName);
    // External ID is now tracked for future webhooks; remove text-based fallback immediately
    // so if the owner manually sends the same text seconds later it isn't misclassified as an echo.
    removePendingToken();
  }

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

function getHumanReadDelayMinMs(): number {
  return readIntEnv('CHATBOT_HUMAN_READ_DELAY_MIN_MS', 1500, 0);
}
function getHumanReadDelayMaxMs(): number {
  return Math.max(getHumanReadDelayMinMs(), readIntEnv('CHATBOT_HUMAN_READ_DELAY_MAX_MS', 4000, 0));
}
function getHumanMsPerChar(): number {
  return readIntEnv('CHATBOT_HUMAN_MS_PER_CHAR', 50, 1);
}
function getHumanTypingJitterPct(): number {
  return Math.min(80, readIntEnv('CHATBOT_HUMAN_TYPING_JITTER_PCT', 20, 0));
}
function getHumanTypingMinMs(): number {
  return readIntEnv('CHATBOT_HUMAN_TYPING_MIN_MS', 1000, 0);
}
function getHumanTypingMaxMs(): number {
  return Math.max(getHumanTypingMinMs(), readIntEnv('CHATBOT_HUMAN_TYPING_MAX_MS', 7000, 0));
}
function getHumanChunkGapMinMs(): number {
  return readIntEnv('CHATBOT_HUMAN_CHUNK_GAP_MIN_MS', 500, 0);
}
function getHumanChunkGapMaxMs(): number {
  return Math.max(getHumanChunkGapMinMs(), readIntEnv('CHATBOT_HUMAN_CHUNK_GAP_MAX_MS', 1500, 0));
}
function getHumanChunkMaxChars(): number {
  return readIntEnv('CHATBOT_HUMAN_CHUNK_MAX_CHARS', 300, 80);
}
function getHumanChunkMaxParts(): number {
  return readIntEnv('CHATBOT_HUMAN_CHUNK_MAX_PARTS', 3, 1);
}
function getInstanceSendMinIntervalMs(): number {
  return readIntEnv('CHATBOT_INSTANCE_SEND_MIN_INTERVAL_MS', 2000, 0);
}
function getStatusAlertTypingMs(): number {
  return readIntEnv('CHATBOT_STATUS_ALERT_TYPING_MS', 800, 0);
}

export const HUMAN_READ_DELAY_MIN_MS = getHumanReadDelayMinMs();
export const HUMAN_READ_DELAY_MAX_MS = getHumanReadDelayMaxMs();
export const HUMAN_MS_PER_CHAR = getHumanMsPerChar();
export const HUMAN_TYPING_JITTER_PCT = getHumanTypingJitterPct();
export const HUMAN_TYPING_MIN_MS = getHumanTypingMinMs();
export const HUMAN_TYPING_MAX_MS = getHumanTypingMaxMs();
export const HUMAN_CHUNK_GAP_MIN_MS = getHumanChunkGapMinMs();
export const HUMAN_CHUNK_GAP_MAX_MS = getHumanChunkGapMaxMs();
export const HUMAN_CHUNK_MAX_CHARS = getHumanChunkMaxChars();
export const HUMAN_CHUNK_MAX_PARTS = getHumanChunkMaxParts();
export const INSTANCE_SEND_MIN_INTERVAL_MS = getInstanceSendMinIntervalMs();
export const STATUS_ALERT_TYPING_MS = getStatusAlertTypingMs();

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
  const base = partLength * getHumanMsPerChar();
  const jitterRatio = getHumanTypingJitterPct() / 100;
  const factor = 1 + (Math.random() * 2 - 1) * jitterRatio;
  const jittered = Math.round(base * factor);
  return Math.max(getHumanTypingMinMs(), Math.min(getHumanTypingMaxMs(), jittered));
}

// Cola secuencial por conversación para respetar el orden de lectura/escritura/burbujas
// sin bloquear a otros clientes mientras se ejecutan pausas humanas.
const conversationSendQueue = new Map<string, Promise<void>>();

export function enqueueConversationSend<T>(
  instanceName: string,
  phone: string,
  fallbackRealPhone: string | null | undefined,
  task: () => Promise<T>
): Promise<T> {
  const instKey = (instanceName || 'default').trim() || 'default';
  const digits = normalizeWhatsappNumber(fallbackRealPhone || '') || normalizeWhatsappNumber(phone || '');
  const targetNorm = normalizeWhatsappTarget(phone || '').toLowerCase();
  const convKey = `${instKey}:${digits || targetNorm || String(phone || 'unknown')}`;
  const prev = conversationSendQueue.get(convKey) || Promise.resolve();

  const resultPromise = prev
    .catch(() => {})
    .then(() => task());

  const tail = resultPromise.then(
    () => undefined,
    () => undefined
  );
  conversationSendQueue.set(convKey, tail);
  void tail.finally(() => {
    if (conversationSendQueue.get(convKey) === tail) {
      conversationSendQueue.delete(convKey);
    }
  });

  return resultPromise;
}

// Cola secuencial simple por instanceName con intervalo mínimo entre envíos salientes HTTP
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
      const minIntervalMs = getInstanceSendMinIntervalMs();
      if (lastSentAt > 0 && elapsed < minIntervalMs) {
        await sleep(minIntervalMs - elapsed);
      }
      const remoteWaitMs = await reserveDistributedCooldownSlot(
        'wa_instance_send',
        queueKey,
        minIntervalMs
      );
      if (remoteWaitMs > 0) {
        await sleep(remoteWaitMs);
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
 * Official schema: { number, state, isAudio }. Best effort: nunca lanza error ni bloquea el flujo.
 */
async function postEvolutionPresence(
  instanceName: string,
  target: string,
  state: 'composing' | 'paused',
  isAudio: boolean
) {
  return evoInstanceFetch<any>(instanceName, '/message/presence', {
    method: 'POST',
    body: JSON.stringify({
      number: target,
      state,
      isAudio,
    }),
  });
}

export async function sendEvolutionPresence(
  instanceName: string,
  phone: string,
  state: 'composing' | 'paused',
  isAudio = false,
  fallbackRealPhone?: string | null
): Promise<boolean> {
  try {
    const target = normalizeWhatsappTarget(phone);
    if (!instanceName || !target || !getEvolutionConfig().isConfigured) {
      return false;
    }

    const res = await postEvolutionPresence(instanceName, target, state, isAudio);
    if (res.ok) return true;

    console.error(
      `[Chatbot Evolution] Error enviando presencia (${state}) en ${instanceName} a ${target} (status=${res.status}): ${res.error || 'Error desconocido'}`
    );

    if (!target.includes('@') && target.length >= 13) {
      const lidTarget = `${target}@lid`;
      const lidRes = await postEvolutionPresence(instanceName, lidTarget, state, isAudio);
      if (lidRes.ok) return true;
      console.error(
        `[Chatbot Evolution] Error en reintento @lid enviando presencia (${state}) en ${instanceName} a ${lidTarget} (status=${lidRes.status}): ${lidRes.error || 'Error desconocido'}`
      );
    }

    if (isLidJid(target) || (!target.includes('@') && target.length >= 13)) {
      const pnTarget = resolveFallbackRealPhoneJid(fallbackRealPhone, target);
      if (pnTarget) {
        const pnRes = await postEvolutionPresence(instanceName, pnTarget, state, isAudio);
        if (pnRes.ok) return true;
        console.error(
          `[Chatbot Evolution] Error en reintento teléfono real enviando presencia (${state}) en ${instanceName} a ${pnTarget} (status=${pnRes.status}): ${pnRes.error || 'Error desconocido'}`
        );
      }
    }

    return false;
  } catch (err: any) {
    console.error(
      `[Chatbot Evolution] Error enviando presencia (${state}) en ${instanceName}:`,
      err?.message || err
    );
    return false;
  }
}

async function postEvolutionMarkRead(
  instanceName: string,
  target: string,
  ids: string[]
) {
  return evoInstanceFetch<any>(instanceName, '/message/markread', {
    method: 'POST',
    body: JSON.stringify({
      number: target,
      id: ids,
    }),
  });
}

/**
 * Marca uno o varios mensajes entrantes como leídos en Evolution GO (POST /message/markread).
 * Swagger de Evolution GO espera { number, id: string[] }.
 * Best effort: nunca lanza error ni bloquea el flujo.
 */
export async function markEvolutionMessageRead(
  instanceName: string,
  chat: string,
  messageId: string | string[],
  fallbackRealPhone?: string | null
): Promise<boolean> {
  try {
    const target = normalizeWhatsappTarget(chat) || String(chat || '').trim();
    const ids = (Array.isArray(messageId) ? messageId : [messageId])
      .map((id) => String(id || '').trim())
      .filter(Boolean);

    if (!instanceName || !target || ids.length === 0 || !getEvolutionConfig().isConfigured) {
      return false;
    }

    const res = await postEvolutionMarkRead(instanceName, target, ids);
    if (res.ok) return true;

    console.error(
      `[Chatbot Evolution] Error marcando leído en ${instanceName} a ${target} (status=${res.status}): ${res.error || 'Error desconocido'}`
    );

    if (!target.includes('@') && target.length >= 13) {
      const lidTarget = `${target}@lid`;
      const lidRes = await postEvolutionMarkRead(instanceName, lidTarget, ids);
      if (lidRes.ok) return true;
      console.error(
        `[Chatbot Evolution] Error en reintento @lid marcando leído en ${instanceName} a ${lidTarget} (status=${lidRes.status}): ${lidRes.error || 'Error desconocido'}`
      );
    }

    if (isLidJid(target) || (!target.includes('@') && target.length >= 13)) {
      const pnTarget = resolveFallbackRealPhoneJid(fallbackRealPhone, target);
      if (pnTarget) {
        const pnRes = await postEvolutionMarkRead(instanceName, pnTarget, ids);
        if (pnRes.ok) return true;
        console.error(
          `[Chatbot Evolution] Error en reintento teléfono real marcando leído en ${instanceName} a ${pnTarget} (status=${pnRes.status}): ${pnRes.error || 'Error desconocido'}`
        );
      }
    }

    return false;
  } catch (err: any) {
    console.error(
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
  maxChars = getHumanChunkMaxChars(),
  maxParts = getHumanChunkMaxParts()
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
  incomingMessageId?: string | null,
  fallbackRealPhone?: string | null,
  opts?: { skipReadDelay?: boolean; skipMarkRead?: boolean }
): Promise<{ ok: boolean; externalMessageId?: string | null; resolvedTarget?: string; error?: string }> {
  return enqueueConversationSend(instanceName, phone, fallbackRealPhone, async () => {
    let activeTarget = phone;
    if (incomingMessageId && !opts?.skipMarkRead) {
      await markEvolutionMessageRead(instanceName, activeTarget, incomingMessageId, fallbackRealPhone);
    }

    if (!opts?.skipReadDelay) {
      const readDelayMs = randomIntBetween(getHumanReadDelayMinMs(), getHumanReadDelayMaxMs());
      await sleep(readDelayMs);
    }

    const parts = splitMessageIntoHumanChunks(
      text,
      getHumanChunkMaxChars(),
      getHumanChunkMaxParts()
    );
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
      await sendEvolutionPresence(instanceName, activeTarget, 'composing', false, fallbackRealPhone);
      await sleep(computeTypingDurationMs(part.length));

      const sent = await enqueueInstanceSend(instanceName, async () => {
        const res = await sendEvolutionTextMessage(instanceName, activeTarget, part, fallbackRealPhone);
        const nextTarget = res.resolvedTarget || activeTarget;
        await sendEvolutionPresence(instanceName, nextTarget, 'paused', false, fallbackRealPhone);
        return res;
      });
      if (sent.resolvedTarget) {
        activeTarget = sent.resolvedTarget;
        resolvedTarget = sent.resolvedTarget;
      }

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
        const gapMs = randomIntBetween(getHumanChunkGapMinMs(), getHumanChunkGapMaxMs());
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

export type OutgoingWhatsappMediaType = 'image' | 'video' | 'audio' | 'document';

export async function downloadEvolutionMedia(
  instanceName: string,
  messageObject: any
): Promise<{ ok: boolean; buffer?: Buffer; mimeType?: string; error?: string }> {
  if (!instanceName || !messageObject || !getEvolutionConfig().isConfigured) {
    return { ok: false, error: 'Evolution Go no configurado' };
  }

  const attemptDownload = async () =>
    evoInstanceFetch<any>(instanceName, '/message/downloadmedia', {
      method: 'POST',
      body: JSON.stringify({ message: messageObject }),
      signal: AbortSignal.timeout(30_000),
    });

  let res = await attemptDownload();
  if (!res.ok) {
    const errLower = String(res.error || '').toLowerCase();
    const isPermanent =
      res.status === 400 ||
      errLower.includes('invalid media type') ||
      errLower.includes('no url present');
    if (!isPermanent && (res.status >= 500 || res.status === 429 || res.status === 408)) {
      await sleep(350);
      res = await attemptDownload();
    }
  }

  if (!res.ok) {
    return { ok: false, error: res.error || `HTTP ${res.status}` };
  }

  const rawData =
    res.data?.data?.base64 ||
    res.data?.base64 ||
    (typeof res.data?.data === 'string' ? res.data.data : null) ||
    res.data?.media ||
    null;

  if (!rawData || typeof rawData !== 'string') {
    return { ok: false, error: 'Respuesta sin base64 en downloadmedia' };
  }

  let mimeType: string | undefined =
    res.data?.data?.mimetype || res.data?.mimetype || undefined;
  let base64Str = rawData.trim();

  const dataUrlMatch = base64Str.match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/is);
  if (dataUrlMatch) {
    mimeType = mimeType || dataUrlMatch[1].trim().toLowerCase();
    base64Str = dataUrlMatch[2].trim();
  }
  base64Str = base64Str.replace(/\s+/g, '');

  try {
    const buffer = Buffer.from(base64Str, 'base64');
    if (buffer.length === 0) {
      return { ok: false, error: 'Archivo multimedia descargado vacío' };
    }
    return { ok: true, buffer, mimeType };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Base64 multimedia inválido' };
  }
}

async function postEvolutionMedia(
  instanceName: string,
  target: string,
  opts: {
    mediaType: OutgoingWhatsappMediaType;
    base64Data: string;
    caption?: string;
    filename?: string;
  }
): Promise<{ ok: boolean; status: number; data: any; error?: string }> {
  const payload: Record<string, any> = {
    number: target,
    type: opts.mediaType,
    url: opts.base64Data,
  };
  if (opts.caption) payload.caption = opts.caption;
  if (opts.filename) payload.filename = opts.filename;
  if (target.includes('@')) {
    payload.formatJid = false;
  }

  return evoInstanceFetch<any>(instanceName, '/send/media', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45_000),
  });
}

const MAX_WHATSAPP_OUTBOUND_IMAGE_BYTES = 5 * 1024 * 1024;
const STANDARD_WHATSAPP_COLOR_SPACES = new Set(['srgb', 'rgb', 'b-w', 'grey16']);

function rewriteImageFilenameExtension(
  filename: string | undefined,
  targetExt: '.jpg' | '.png'
): string | undefined {
  const clean = String(filename || '').trim();
  if (!clean) return `imagen${targetExt}`;
  if (/\.[^./\\]{1,8}$/.test(clean)) {
    return clean.replace(/\.[^./\\]{1,8}$/, targetExt);
  }
  return `${clean}${targetExt}`;
}

/**
 * Evolution Go / WhatsApp (image/jpeg, image/png) reliably fail on AVIF, animated GIF, CMYK JPEGs,
 * or 16-bit images when decoding/building thumbnails. Converts any non-standard image to baseline JPEG
 * (or PNG if alpha transparency is present) before dispatching to /send/media.
 */
export async function normalizeWhatsappOutboundImage(
  buffer: Buffer,
  filename?: string
): Promise<{ buffer: Buffer; filename?: string; mimeType?: string; converted: boolean }> {
  const sig = detectFileSignature(buffer);
  const currentExt = sig?.ext === '.png' ? '.png' : sig?.ext === '.jpg' ? '.jpg' : null;

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>> | null = null;
  try {
    meta = await sharp(buffer, { animated: false }).metadata();
  } catch {
    return {
      buffer,
      filename: currentExt ? rewriteImageFilenameExtension(filename, currentExt) : filename,
      mimeType: sig?.mimeType,
      converted: false,
    };
  }

  const metaFormat = String(meta?.format || '').toLowerCase();
  const space = String(meta?.space || '').toLowerCase();
  const pages = Number(meta?.pages || 1);
  const isNativeStandardFormat =
    (sig?.mimeType === 'image/jpeg' && metaFormat === 'jpeg') ||
    (sig?.mimeType === 'image/png' && metaFormat === 'png');
  const needsTranscode =
    !isNativeStandardFormat ||
    pages > 1 ||
    (space !== '' && !STANDARD_WHATSAPP_COLOR_SPACES.has(space)) ||
    Boolean(meta?.depth && meta.depth !== 'uchar') ||
    buffer.length > MAX_WHATSAPP_OUTBOUND_IMAGE_BYTES;

  if (!needsTranscode && currentExt) {
    return {
      buffer,
      filename: rewriteImageFilenameExtension(filename, currentExt),
      mimeType: sig?.mimeType,
      converted: false,
    };
  }

  try {
    const usePng = Boolean(meta?.hasAlpha);
    if (usePng) {
      let outBuf = await sharp(buffer, { animated: false })
        .rotate()
        .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
        .toColorspace('srgb')
        .png({ compressionLevel: 9 })
        .toBuffer();

      if (outBuf.length > MAX_WHATSAPP_OUTBOUND_IMAGE_BYTES) {
        outBuf = await sharp(buffer, { animated: false })
          .rotate()
          .flatten({ background: '#ffffff' })
          .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
          .toColorspace('srgb')
          .jpeg({ quality: 88 })
          .toBuffer();
        return {
          buffer: outBuf,
          filename: rewriteImageFilenameExtension(filename, '.jpg'),
          mimeType: 'image/jpeg',
          converted: true,
        };
      }

      return {
        buffer: outBuf,
        filename: rewriteImageFilenameExtension(filename, '.png'),
        mimeType: 'image/png',
        converted: true,
      };
    }

    const outBuf = await sharp(buffer, { animated: false })
      .rotate()
      .flatten({ background: '#ffffff' })
      .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
      .toColorspace('srgb')
      .jpeg({ quality: 90 })
      .toBuffer();

    return {
      buffer: outBuf,
      filename: rewriteImageFilenameExtension(filename, '.jpg'),
      mimeType: 'image/jpeg',
      converted: true,
    };
  } catch (err: any) {
    console.warn(
      '[Chatbot Evolution] No se pudo normalizar imagen saliente con sharp; usando buffer original:',
      err?.message || err
    );
    return {
      buffer,
      filename: currentExt ? rewriteImageFilenameExtension(filename, currentExt) : filename,
      mimeType: sig?.mimeType,
      converted: false,
    };
  }
}

export async function sendEvolutionMediaMessage(
  instanceName: string,
  phone: string,
  opts: {
    buffer: Buffer;
    mediaType: OutgoingWhatsappMediaType;
    caption?: string;
    filename?: string;
  },
  fallbackRealPhone?: string | null
): Promise<{ ok: boolean; externalMessageId?: string | null; resolvedTarget?: string; error?: string }> {
  const target = normalizeWhatsappTarget(phone);
  if (!target) {
    return { ok: false, error: 'Número de teléfono inválido' };
  }
  if (!opts.buffer || opts.buffer.length === 0) {
    return { ok: false, error: 'El archivo multimedia está vacío' };
  }

  let effectiveBuffer = opts.buffer;
  let effectiveFilename = opts.filename;
  if (opts.mediaType === 'image') {
    const normalized = await normalizeWhatsappOutboundImage(opts.buffer, opts.filename);
    effectiveBuffer = normalized.buffer;
    effectiveFilename = normalized.filename;
  }

  pruneOutgoingEchoState();
  const pendingTokenId = pendingEchoSeq++;
  const textNorm = normalizeEchoText(opts.caption || '');
  const recipientSet = buildEchoRecipientSet(target, fallbackRealPhone);
  pendingOutgoingEchoes.push({
    id: pendingTokenId,
    instanceName: String(instanceName || '').trim(),
    recipients: recipientSet,
    textNorm,
    mediaType: opts.mediaType,
    expiresAt: Date.now() + OUTGOING_PENDING_TTL_MS,
  });

  const removePendingToken = () => {
    const idx = pendingOutgoingEchoes.findIndex((e) => e.id === pendingTokenId);
    if (idx !== -1) {
      pendingOutgoingEchoes.splice(idx, 1);
    }
  };

  const base64Data = effectiveBuffer.toString('base64');
  let effectiveTarget = target;
  let res = await postEvolutionMedia(instanceName, effectiveTarget, {
    mediaType: opts.mediaType,
    base64Data,
    caption: opts.caption,
    filename: effectiveFilename,
  });

  if (!res.ok) {
    const origErrMsg = res.error || 'Error desconocido';
    console.error(
      `[Chatbot Evolution] Error enviando ${opts.mediaType} en ${instanceName} a ${target} (status=${res.status}): ${origErrMsg}`
    );
    const errors: string[] = [`${target} (status=${res.status}): ${origErrMsg}`];

    if (!effectiveTarget.includes('@') && effectiveTarget.length >= 13 && isLidLookupError(res.error)) {
      const lidTarget = `${effectiveTarget}@lid`;
      recipientSet.add(lidTarget.toLowerCase());
      const lidRes = await postEvolutionMedia(instanceName, lidTarget, {
        mediaType: opts.mediaType,
        base64Data,
        caption: opts.caption,
        filename: effectiveFilename,
      });
      if (lidRes.ok) {
        res = lidRes;
        effectiveTarget = lidTarget;
      } else {
        const lidErrMsg = lidRes.error || 'Error desconocido';
        errors.push(`${lidTarget} (status=${lidRes.status}): ${lidErrMsg}`);
      }
    }

    if (!res.ok && (isLidJid(target) || (!target.includes('@') && target.length >= 13))) {
      const pnTarget = resolveFallbackRealPhoneJid(fallbackRealPhone, target);
      if (pnTarget) {
        recipientSet.add(pnTarget.toLowerCase());
        const pnRes = await postEvolutionMedia(instanceName, pnTarget, {
          mediaType: opts.mediaType,
          base64Data,
          caption: opts.caption,
          filename: effectiveFilename,
        });
        if (pnRes.ok) {
          res = pnRes;
          if (!target.includes('@')) {
            effectiveTarget = pnTarget;
          }
        } else {
          const pnErrMsg = pnRes.error || 'Error desconocido';
          errors.push(`${pnTarget} (status=${pnRes.status}): ${pnErrMsg}`);
        }
      }
    }

    if (!res.ok) {
      const isDefinitiveClientError =
        res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429;
      if (isDefinitiveClientError) {
        removePendingToken();
      } else {
        const entry = pendingOutgoingEchoes.find((e) => e.id === pendingTokenId);
        if (entry) {
          entry.expiresAt = Date.now() + 60_000;
        }
      }
      return { ok: false, error: errors.join(' | ') };
    }
  }

  const externalMessageId = extractExternalMessageIdFromEvolutionResponse(res.data);

  if (externalMessageId) {
    registerBotSentMessageId(externalMessageId, instanceName);
    removePendingToken();
  }

  return {
    ok: true,
    externalMessageId: externalMessageId ? String(externalMessageId) : null,
    ...(effectiveTarget !== target ? { resolvedTarget: effectiveTarget } : {}),
  };
}

export async function sendQueuedEvolutionMedia(
  instanceName: string,
  phone: string,
  opts: {
    buffer: Buffer;
    mediaType: OutgoingWhatsappMediaType;
    caption?: string;
    filename?: string;
  },
  fallbackRealPhone?: string | null
): Promise<{ ok: boolean; externalMessageId?: string | null; resolvedTarget?: string; error?: string }> {
  return enqueueConversationSend(instanceName, phone, fallbackRealPhone, async () => {
    const isAudio = opts.mediaType === 'audio';
    const alertTypingMs = getStatusAlertTypingMs();
    if (alertTypingMs > 0) {
      await sendEvolutionPresence(instanceName, phone, 'composing', isAudio, fallbackRealPhone);
      await sleep(Math.min(alertTypingMs, 500));
    }
    return enqueueInstanceSend(instanceName, async () => {
      const sent = await sendEvolutionMediaMessage(instanceName, phone, opts, fallbackRealPhone);
      if (alertTypingMs > 0) {
        await sendEvolutionPresence(
          instanceName,
          sent.resolvedTarget || phone,
          'paused',
          isAudio,
          fallbackRealPhone
        );
      }
      return sent;
    });
  });
}

/**
 * Envía avisos operativos o respuestas manuales usando únicamente la cola secuencial por instancia
 * con un pequeño "composing" sin pausas largas de lectura/escritura.
 */
export async function sendQueuedEvolutionAlert(
  instanceName: string,
  phone: string,
  text: string,
  fallbackRealPhone?: string | null
): Promise<{ ok: boolean; externalMessageId?: string | null; resolvedTarget?: string; error?: string }> {
  return enqueueInstanceSend(instanceName, async () => {
    const alertTypingMs = getStatusAlertTypingMs();
    if (alertTypingMs > 0) {
      await sendEvolutionPresence(instanceName, phone, 'composing', false, fallbackRealPhone);
      await sleep(alertTypingMs);
    }
    const sent = await sendEvolutionTextMessage(instanceName, phone, text, fallbackRealPhone);
    if (alertTypingMs > 0) {
      await sendEvolutionPresence(
        instanceName,
        sent.resolvedTarget || phone,
        'paused',
        false,
        fallbackRealPhone
      );
    }
    return sent;
  });
}

export function extractQrFromPayload(data: any): {
  base64: string | null;
  code: string | null;
} {
  if (!data) return { base64: null, code: null };
  const nested = data?.data || data;

  // Official GET /instance/qr returns { data: { Qrcode, Code } }; QRCode webhook sends { code, qrcode }
  const rawBase64 =
    nested?.Qrcode ||
    (typeof nested?.qrcode === 'string' && nested.qrcode.startsWith('data:image')
      ? nested.qrcode
      : null) ||
    (typeof data?.Qrcode === 'string' ? data.Qrcode : null) ||
    (typeof data?.qrcode === 'string' && data.qrcode.startsWith('data:image')
      ? data.qrcode
      : null) ||
    nested?.base64 ||
    data?.base64 ||
    null;

  const rawCode =
    nested?.Code ||
    nested?.code ||
    (typeof nested?.qrcode === 'string' && !nested.qrcode.startsWith('data:image')
      ? nested.qrcode
      : null) ||
    data?.Code ||
    data?.code ||
    (typeof data?.qrcode === 'string' && !data.qrcode.startsWith('data:image')
      ? data.qrcode
      : null) ||
    null;

  let normalizedBase64: string | null = rawBase64 ? String(rawBase64) : null;
  if (normalizedBase64 && !normalizedBase64.startsWith('data:image')) {
    normalizedBase64 = `data:image/png;base64,${normalizedBase64}`;
  }

  return {
    base64: normalizedBase64,
    code: rawCode ? String(rawCode) : null,
  };
}
