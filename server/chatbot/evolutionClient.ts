export interface EvolutionConfig {
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
  isConfigured: boolean;
}

export function getEvolutionConfig(): EvolutionConfig {
  const baseUrl = (process.env.EVOLUTION_API_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (process.env.EVOLUTION_API_KEY || '').trim();
  const webhookSecret = (process.env.EVOLUTION_WEBHOOK_SECRET || '').trim();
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

async function evoFetch<T = any>(
  path: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured) {
    return {
      ok: false,
      status: 503,
      data: null,
      error: 'Evolution API no configurada (EVOLUTION_API_URL / EVOLUTION_API_KEY).',
    };
  }

  try {
    const headers = new Headers(init.headers || {});
    headers.set('apikey', cfg.apiKey);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const resp = await fetch(`${cfg.baseUrl}${path}`, {
      ...init,
      headers,
      signal: init.signal ?? AbortSignal.timeout(15000),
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
        `Evolution API HTTP ${resp.status}`;
      return { ok: false, status: resp.status, data: parsed, error: String(msg) };
    }

    return { ok: true, status: resp.status, data: parsed };
  } catch (err: any) {
    return {
      ok: false,
      status: 502,
      data: null,
      error: err?.message || 'Error conectando con Evolution API',
    };
  }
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
  error?: string;
}> {
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured) {
    return { ok: false, error: 'Evolution API no configurada' };
  }

  // Check if instance already exists
  const stateRes = await getEvolutionConnectionState(instanceName);
  if (stateRes.ok && stateRes.state === 'open') {
    await setEvolutionWebhook(instanceName, webhookUrl).catch(() => {});
    return { ok: true, state: 'open' };
  }

  if (!stateRes.ok && (stateRes.status === 404 || stateRes.notFound)) {
    const createPayload: Record<string, any> = {
      instanceName,
      qrcode: true,
      integration: 'WHATSAPP-BAILEYS',
      rejectCall: false,
      groupsIgnore: true,
      alwaysOnline: false,
      readMessages: true,
      readStatus: false,
      syncFullHistory: false,
      webhook: {
        url: webhookUrl,
        byEvents: false,
        base64: false,
        headers: cfg.webhookSecret ? { 'x-evolution-secret': cfg.webhookSecret } : undefined,
        events: [
          'MESSAGES_UPSERT',
          'MESSAGES_UPDATE',
          'CONNECTION_UPDATE',
          'QRCODE_UPDATED',
        ],
      },
    };

    const created = await evoFetch<any>('/instance/create', {
      method: 'POST',
      body: JSON.stringify(createPayload),
    });

    if (created.ok) {
      const qr = extractQrFromPayload(created.data);
      return {
        ok: true,
        qrBase64: qr.base64,
        qrCode: qr.code,
        pairingCode: qr.pairingCode,
        state: qr.base64 || qr.code ? 'connecting' : 'close',
      };
    }
    // If already exists error, continue to connect endpoint
    if (created.status !== 403 && created.status !== 409) {
      return { ok: false, error: created.error };
    }
  }

  await setEvolutionWebhook(instanceName, webhookUrl).catch(() => {});
  return connectEvolutionInstance(instanceName);
}

export async function connectEvolutionInstance(instanceName: string): Promise<{
  ok: boolean;
  qrBase64?: string | null;
  qrCode?: string | null;
  pairingCode?: string | null;
  state?: 'open' | 'connecting' | 'close';
  error?: string;
}> {
  const res = await evoFetch<any>(`/instance/connect/${encodeURIComponent(instanceName)}`, {
    method: 'GET',
  });
  if (!res.ok) {
    return { ok: false, error: res.error || 'No se pudo obtener el código QR' };
  }
  const qr = extractQrFromPayload(res.data);
  const rawState = String(res.data?.instance?.state || res.data?.state || '').toLowerCase();
  const state: 'open' | 'connecting' | 'close' =
    rawState === 'open' ? 'open' : qr.base64 || qr.code ? 'connecting' : 'close';
  return {
    ok: true,
    qrBase64: qr.base64,
    qrCode: qr.code,
    pairingCode: qr.pairingCode,
    state,
  };
}

export async function getEvolutionConnectionState(instanceName: string): Promise<{
  ok: boolean;
  status: number;
  notFound?: boolean;
  state?: 'open' | 'connecting' | 'close';
  phone?: string | null;
  error?: string;
}> {
  const res = await evoFetch<any>(`/instance/connectionState/${encodeURIComponent(instanceName)}`, {
    method: 'GET',
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      notFound: res.status === 404,
      error: res.error,
    };
  }
  const raw = String(
    res.data?.instance?.state || res.data?.state || 'close'
  ).toLowerCase();
  const state: 'open' | 'connecting' | 'close' =
    raw === 'open' ? 'open' : raw === 'connecting' ? 'connecting' : 'close';
  const ownerJid = res.data?.instance?.owner || res.data?.owner || null;
  return {
    ok: true,
    status: res.status,
    state,
    phone: ownerJid ? normalizeWhatsappNumber(String(ownerJid)) : null,
  };
}

export async function setEvolutionWebhook(instanceName: string, webhookUrl: string): Promise<boolean> {
  const cfg = getEvolutionConfig();
  if (!cfg.isConfigured || !webhookUrl) return false;

  const res = await evoFetch<any>(`/webhook/set/${encodeURIComponent(instanceName)}`, {
    method: 'POST',
    body: JSON.stringify({
      webhook: {
        enabled: true,
        url: webhookUrl,
        webhookByEvents: false,
        webhookBase64: false,
        headers: cfg.webhookSecret ? { 'x-evolution-secret': cfg.webhookSecret } : undefined,
        events: [
          'MESSAGES_UPSERT',
          'MESSAGES_UPDATE',
          'CONNECTION_UPDATE',
          'QRCODE_UPDATED',
        ],
      },
    }),
  });
  return res.ok;
}

export async function logoutEvolutionInstance(instanceName: string): Promise<boolean> {
  const res = await evoFetch<any>(`/instance/logout/${encodeURIComponent(instanceName)}`, {
    method: 'DELETE',
  });
  return res.ok;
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

  const res = await evoFetch<any>(`/message/sendText/${encodeURIComponent(instanceName)}`, {
    method: 'POST',
    body: JSON.stringify({
      number,
      text,
      delay: 600,
    }),
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  const externalMessageId =
    res.data?.key?.id ||
    res.data?.message?.key?.id ||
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
  const rawBase64 =
    data?.qrcode?.base64 ||
    data?.base64 ||
    data?.qr?.base64 ||
    null;
  const rawCode =
    data?.qrcode?.code ||
    data?.code ||
    data?.qr?.code ||
    null;
  const pairingCode =
    data?.qrcode?.pairingCode ||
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
