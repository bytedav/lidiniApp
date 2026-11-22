export interface AiCompletionRequest {
  system: string;
  user: string;
  jsonSchema: object;
}

export interface AiCompletionOptions {
  timeoutMs: number;
  temperature: number;
}

export interface AiProvider {
  name: string;
  completeJson(req: AiCompletionRequest, opts: AiCompletionOptions): Promise<string>;
}

type SupportedProviderName = 'openai-compatible' | 'anthropic' | 'gemini';

const RETRY_DELAY_MS = 500;
const MAX_BACKOFF_DELAY_MS = 8000;
const ANTHROPIC_API_VERSION = '2023-06-01';
const ANTHROPIC_MAX_TOKENS = 1024;
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';

let cachedProvider: AiProvider | null | undefined = undefined;
let missingConfigWarned = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getConfiguredMaxRetries(): number {
  const raw = Number(process.env.AI_MAX_RETRIES);
  if (!Number.isFinite(raw) || raw < 0) return 2;
  return Math.min(4, Math.trunc(raw));
}

function computeRetryDelayMs(attempt: number, retryAfterHeader?: string | null): number {
  if (retryAfterHeader) {
    const asNum = Number(retryAfterHeader.trim());
    if (Number.isFinite(asNum) && asNum > 0) {
      return Math.min(MAX_BACKOFF_DELAY_MS, Math.round(asNum * 1000));
    }
  }
  const exp = RETRY_DELAY_MS * Math.pow(2, attempt);
  const jitter = attempt > 0 ? Math.floor(Math.random() * 120) : 0;
  return Math.min(MAX_BACKOFF_DELAY_MS, exp + jitter);
}

function normalizeProviderName(raw: string): SupportedProviderName | null {
  const clean = raw.trim().toLowerCase();
  if (clean === 'openai-compatible' || clean === 'openai') return 'openai-compatible';
  if (clean === 'anthropic') return 'anthropic';
  if (clean === 'gemini') return 'gemini';
  return null;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status < 600);
}

interface HttpCallResult {
  ok: boolean;
  status: number;
  bodyText: string;
  retryAfter?: string | null;
}

async function fetchJsonPost(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number
): Promise<HttpCallResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const bodyText = await resp.text();
    return {
      ok: resp.ok,
      status: resp.status,
      bodyText,
      retryAfter: resp.headers?.get?.('retry-after') || null,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function executeWithRetry(params: {
  provider: string;
  model: string;
  timeoutMs: number;
  send: () => Promise<HttpCallResult>;
}): Promise<HttpCallResult> {
  const startedAt = Date.now();
  const maxRetries = getConfiguredMaxRetries();
  const totalAttempts = maxRetries + 1;
  let lastErrorCode = 'UNKNOWN';

  for (let attempt = 0; attempt < totalAttempts; attempt++) {
    try {
      const res = await params.send();
      const latencyMs = Date.now() - startedAt;

      if (res.ok) {
        console.info(
          `[Chatbot AI] provider=${params.provider} model=${params.model} latencyMs=${latencyMs} status=${res.status}`
        );
        return res;
      }

      lastErrorCode = `HTTP_${res.status}`;
      if (attempt < maxRetries && isRetryableStatus(res.status)) {
        const delayMs = computeRetryDelayMs(attempt, res.retryAfter);
        console.warn(
          `[Chatbot AI] Reintentando (${attempt + 1}/${maxRetries}) en ${delayMs}ms tras error transitorio: provider=${params.provider} model=${params.model} latencyMs=${latencyMs} code=${lastErrorCode}`
        );
        await sleep(delayMs);
        continue;
      }

      const bodySnippet = String(res.bodyText || '')
        .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240);
      console.warn(
        `[Chatbot AI] Error de proveedor: provider=${params.provider} model=${params.model} latencyMs=${latencyMs} code=${lastErrorCode}${bodySnippet ? ` body="${bodySnippet}"` : ''}`
      );
      return res;
    } catch (err: any) {
      const latencyMs = Date.now() - startedAt;
      const isTimeout = err?.name === 'AbortError' || err?.name === 'TimeoutError';
      lastErrorCode = isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR';
      const maxForError = isTimeout ? Math.min(1, maxRetries) : maxRetries;

      if (attempt < maxForError) {
        const delayMs = computeRetryDelayMs(attempt);
        console.warn(
          `[Chatbot AI] Reintentando (${attempt + 1}/${maxForError}) en ${delayMs}ms tras fallo de red: provider=${params.provider} model=${params.model} latencyMs=${latencyMs} code=${lastErrorCode}`
        );
        await sleep(delayMs);
        continue;
      }

      console.warn(
        `[Chatbot AI] Error de red definitivo: provider=${params.provider} model=${params.model} latencyMs=${latencyMs} code=${lastErrorCode}`
      );
      throw new Error(`AI provider request failed (${lastErrorCode})`);
    }
  }

  throw new Error(`AI provider request failed (${lastErrorCode})`);
}

function createOpenAiCompatibleProvider(cfg: {
  apiKey: string;
  model: string;
  baseUrl?: string;
}): AiProvider {
  const base = (cfg.baseUrl || DEFAULT_OPENAI_BASE_URL).trim().replace(/\/+$/, '');
  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;

  return {
    name: 'openai-compatible',
    async completeJson(req, opts) {
      const basePayload = {
        model: cfg.model,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        temperature: opts.temperature,
      };

      const headers = {
        Authorization: `Bearer ${cfg.apiKey}`,
      };

      let result = await executeWithRetry({
        provider: 'openai-compatible',
        model: cfg.model,
        timeoutMs: opts.timeoutMs,
        send: () =>
          fetchJsonPost(
            endpoint,
            headers,
            { ...basePayload, response_format: { type: 'json_object' } },
            opts.timeoutMs
          ),
      });

      if (
        !result.ok &&
        result.status === 400 &&
        /response_format|json_object|json_schema|structured/i.test(result.bodyText)
      ) {
        console.warn(
          `[Chatbot AI] Reintentando sin response_format por HTTP 400: provider=openai-compatible model=${cfg.model}`
        );
        result = await executeWithRetry({
          provider: 'openai-compatible',
          model: cfg.model,
          timeoutMs: opts.timeoutMs,
          send: () => fetchJsonPost(endpoint, headers, basePayload, opts.timeoutMs),
        });
      }

      if (!result.ok) {
        throw new Error(`openai-compatible HTTP ${result.status}`);
      }

      const parsed: any = JSON.parse(result.bodyText);
      const content = parsed?.choices?.[0]?.message?.content;
      if (typeof content === 'string') return content;
      if (Array.isArray(content)) {
        return content
          .map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
          .join('\n');
      }
      return '';
    },
  };
}

function createAnthropicProvider(cfg: {
  apiKey: string;
  model: string;
  baseUrl?: string;
}): AiProvider {
  const base = (cfg.baseUrl || DEFAULT_ANTHROPIC_BASE_URL).trim().replace(/\/+$/, '');
  const endpoint = base.endsWith('/v1/messages') ? base : `${base}/v1/messages`;

  return {
    name: 'anthropic',
    async completeJson(req, opts) {
      const payload = {
        model: cfg.model,
        max_tokens: ANTHROPIC_MAX_TOKENS,
        temperature: opts.temperature,
        system: req.system,
        messages: [{ role: 'user', content: req.user }],
      };

      const result = await executeWithRetry({
        provider: 'anthropic',
        model: cfg.model,
        timeoutMs: opts.timeoutMs,
        send: () =>
          fetchJsonPost(
            endpoint,
            {
              'x-api-key': cfg.apiKey,
              'anthropic-version': ANTHROPIC_API_VERSION,
            },
            payload,
            opts.timeoutMs
          ),
      });

      if (!result.ok) {
        throw new Error(`anthropic HTTP ${result.status}`);
      }

      const parsed: any = JSON.parse(result.bodyText);
      const blocks = Array.isArray(parsed?.content) ? parsed.content : [];
      return blocks
        .filter((b: any) => b?.type === 'text' && typeof b.text === 'string')
        .map((b: any) => b.text)
        .join('\n');
    },
  };
}

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
]);

function normalizeGeminiModel(rawModel: string): string {
  const trimmed = rawModel.trim();
  const bare = trimmed.replace(/^models\//i, '').toLowerCase();
  if (DEPRECATED_GEMINI_MODELS.has(bare)) {
    console.warn(
      `[Chatbot AI] El modelo "${trimmed}" ya no está disponible; usando "gemini-4-hydrogen" automáticamente.`
    );
    return 'gemini-4-hydrogen';
  }
  return trimmed.replace(/^models\//i, '');
}

function createGeminiProvider(cfg: {
  apiKey: string;
  model: string;
  baseUrl?: string;
}): AiProvider {
  const resolvedModel = normalizeGeminiModel(cfg.model);
  const base = (cfg.baseUrl || DEFAULT_GEMINI_BASE_URL).trim().replace(/\/+$/, '');
  const endpoint = `${base}/v1beta/models/${encodeURIComponent(resolvedModel)}:generateContent`;
  const isGemini4 = resolvedModel.startsWith('gemini-4-');

  return {
    name: 'gemini',
    async completeJson(req, opts) {
      const generationConfig: Record<string, unknown> = {
        responseMimeType: 'application/json',
        responseJsonSchema: req.jsonSchema,
      };
      if (isGemini4) {
        if (resolvedModel === 'gemini-4-hydrogen') {
          generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
        }
      } else {
        generationConfig.temperature = opts.temperature;
      }

      const payload = {
        systemInstruction: {
          parts: [{ text: req.system }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: req.user }],
          },
        ],
        generationConfig,
      };

      let result = await executeWithRetry({
        provider: 'gemini',
        model: resolvedModel,
        timeoutMs: opts.timeoutMs,
        send: () =>
          fetchJsonPost(
            endpoint,
            {
              'x-goog-api-key': cfg.apiKey,
              'User-Agent': 'aistudio-build',
            },
            payload,
            opts.timeoutMs
          ),
      });

      if (
        !result.ok &&
        result.status === 400 &&
        /schema|thinking|json|generation_config|responseJsonSchema/i.test(result.bodyText)
      ) {
        console.warn(
          `[Chatbot AI] Reintentando sin responseJsonSchema/thinkingConfig por HTTP 400: provider=gemini model=${resolvedModel}`
        );
        const relaxedPayload = {
          ...payload,
          generationConfig: {
            responseMimeType: 'application/json',
          },
        };
        result = await executeWithRetry({
          provider: 'gemini',
          model: resolvedModel,
          timeoutMs: opts.timeoutMs,
          send: () =>
            fetchJsonPost(
              endpoint,
              {
                'x-goog-api-key': cfg.apiKey,
                'User-Agent': 'aistudio-build',
              },
              relaxedPayload,
              opts.timeoutMs
            ),
        });
      }

      if (!result.ok) {
        throw new Error(`gemini HTTP ${result.status}`);
      }

      const parsed: any = JSON.parse(result.bodyText);
      const parts = parsed?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(parts)) {
        const finishReason = parsed?.candidates?.[0]?.finishReason || parsed?.promptFeedback?.blockReason || 'UNKNOWN';
        console.warn(`[Chatbot AI] Gemini devolvió candidatos vacíos (model=${resolvedModel}, reason=${finishReason})`);
        return '';
      }
      return parts
        .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
        .join('\n');
    },
  };
}

export function getAiRequestOptions(): AiCompletionOptions {
  const rawTimeout = Number(process.env.AI_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout > 0 ? Math.trunc(rawTimeout) : 25000;

  const rawTemp =
    process.env.AI_TEMPERATURE !== undefined && process.env.AI_TEMPERATURE !== ''
      ? Number(process.env.AI_TEMPERATURE)
      : 0;
  const temperature = Number.isFinite(rawTemp) && rawTemp >= 0 ? rawTemp : 0;

  return { timeoutMs, temperature };
}

export function resetAiProviderCache(): void {
  cachedProvider = undefined;
  missingConfigWarned = false;
}

export function getAiProvider(): AiProvider | null {
  if (cachedProvider !== undefined) {
    return cachedProvider;
  }

  const rawProvider = (process.env.AI_PROVIDER || '').trim();
  const explicitKey = (process.env.AI_API_KEY || '').trim();
  const explicitModel = (process.env.AI_MODEL || '').trim();
  const baseUrl = (process.env.AI_BASE_URL || '').trim() || undefined;
  const fallbackGeminiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();

  let apiKey = explicitKey;
  let model = explicitModel;
  let providerName = rawProvider ? normalizeProviderName(rawProvider) : null;

  if (!apiKey && fallbackGeminiKey) {
    apiKey = fallbackGeminiKey;
    if (!providerName) providerName = 'gemini';
    if (!model) model = 'gemini-4-hydrogen';
  } else if (apiKey && !providerName && (!rawProvider || rawProvider === '')) {
    if (fallbackGeminiKey && apiKey === fallbackGeminiKey) {
      providerName = 'gemini';
      if (!model) model = 'gemini-4-hydrogen';
    }
  } else if (providerName === 'gemini' && apiKey && !model) {
    model = 'gemini-4-hydrogen';
  }

  if (!apiKey || !model) {
    if (!missingConfigWarned) {
      missingConfigWarned = true;
      console.warn(
        '[Chatbot AI] AI_API_KEY/GEMINI_API_KEY o AI_MODEL no están configurados; el chatbot AI no responderá hasta configurarlos.'
      );
    }
    cachedProvider = null;
    return null;
  }

  if (!providerName) {
    if (!missingConfigWarned) {
      missingConfigWarned = true;
      console.warn(
        `[Chatbot AI] AI_PROVIDER inválido o vacío ("${rawProvider}"). Valores permitidos: openai-compatible, anthropic, gemini. El chatbot AI no responderá hasta corregirlo.`
      );
    }
    cachedProvider = null;
    return null;
  }

  let primary: AiProvider;
  if (providerName === 'openai-compatible') {
    primary = createOpenAiCompatibleProvider({ apiKey, model, baseUrl });
  } else if (providerName === 'anthropic') {
    primary = createAnthropicProvider({ apiKey, model, baseUrl });
  } else {
    primary = createGeminiProvider({ apiKey, model, baseUrl });
  }

  const fbModel = (process.env.AI_FALLBACK_MODEL || '').trim();
  const fbProviderName =
    normalizeProviderName(process.env.AI_FALLBACK_PROVIDER || '') ||
    (fbModel ? providerName : null);
  const fbKey =
    (process.env.AI_FALLBACK_API_KEY || '').trim() ||
    (fbProviderName === providerName ? apiKey : '');
  const fbBaseUrl = (process.env.AI_FALLBACK_BASE_URL || '').trim() || undefined;

  if (fbProviderName && fbKey && fbModel) {
    const secondary =
      fbProviderName === 'openai-compatible'
        ? createOpenAiCompatibleProvider({ apiKey: fbKey, model: fbModel, baseUrl: fbBaseUrl })
        : fbProviderName === 'anthropic'
          ? createAnthropicProvider({ apiKey: fbKey, model: fbModel, baseUrl: fbBaseUrl })
          : createGeminiProvider({ apiKey: fbKey, model: fbModel, baseUrl: fbBaseUrl });

    cachedProvider = {
      name: primary.name,
      async completeJson(req, opts) {
        try {
          return await primary.completeJson(req, opts);
        } catch (primaryErr: any) {
          console.warn(
            `[Chatbot AI] Falló proveedor primario (${primary.name}); usando fallback (${secondary.name}):`,
            primaryErr?.message || primaryErr
          );
          return secondary.completeJson(req, opts);
        }
      },
    };
  } else {
    cachedProvider = primary;
  }

  return cachedProvider;
}
