import { DEFAULT_MEDIA_INSTRUCTIONS } from './agentConfigTypes';

export const MAX_INLINE_MEDIA_BYTES = 15 * 1024 * 1024; // 15 MB

export type AiMediaKind = 'image' | 'sticker' | 'video';

export interface AiCompletionRequest {
  system: string;
  user: string;
  jsonSchema: object;
}

export interface AiCompletionOptions {
  timeoutMs: number;
  temperature: number;
}

export interface AiMediaDescribeRequest {
  buffer: Buffer;
  mimeType: string;
  kind: AiMediaKind;
  instruction: string;
}

export interface AiAudioTranscribeRequest {
  buffer: Buffer;
  mimeType: string;
  instruction?: string;
}

export interface AiProvider {
  name: string;
  completeJson(req: AiCompletionRequest, opts: AiCompletionOptions): Promise<string>;
  describeMedia?(req: AiMediaDescribeRequest, opts?: AiCompletionOptions): Promise<string | null>;
  transcribeAudio?(req: AiAudioTranscribeRequest, opts?: AiCompletionOptions): Promise<string | null>;
}

export type SupportedProviderName = 'openai-compatible' | 'anthropic' | 'gemini';

const RETRY_DELAY_MS = 500;
const MAX_BACKOFF_DELAY_MS = 8000;
const ANTHROPIC_API_VERSION = '2023-06-01';
const ANTHROPIC_MAX_TOKENS = 1024;
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';

let cachedProvider: AiProvider | null | undefined = undefined;
let cachedMediaProvider: AiProvider | null | undefined = undefined;
let cachedAudioProvider: AiProvider | null | undefined = undefined;
let missingConfigWarned = false;
let anthropicAudioWarned = false;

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

export function normalizeProviderName(raw: string): SupportedProviderName | null {
  const clean = raw.trim().toLowerCase();
  if (clean === 'openai-compatible' || clean === 'openai') return 'openai-compatible';
  if (clean === 'anthropic') return 'anthropic';
  if (clean === 'gemini') return 'gemini';
  return null;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status < 600);
}

function normalizeMimeType(rawMime: string | null | undefined, fallback: string): string {
  const base = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (base === 'image/jpg') return 'image/jpeg';
  return base || fallback;
}

function inferAudioFormat(cleanMime: string): string {
  if (cleanMime.includes('wav')) return 'wav';
  if (cleanMime.includes('mpeg') || cleanMime.includes('mp3')) return 'mp3';
  if (cleanMime.includes('mp4') || cleanMime.includes('m4a') || cleanMime.includes('aac')) return 'm4a';
  if (cleanMime.includes('webm')) return 'webm';
  if (cleanMime.includes('flac')) return 'flac';
  return 'ogg';
}

function isMediaBufferValid(buffer: Buffer | null | undefined): buffer is Buffer {
  return Boolean(buffer && Buffer.isBuffer(buffer) && buffer.length > 0 && buffer.length <= MAX_INLINE_MEDIA_BYTES);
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

async function fetchMultipartPost(
  url: string,
  headers: Record<string, string>,
  formData: FormData,
  timeoutMs: number
): Promise<HttpCallResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: formData,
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
        .replace(/\b(?:AIza|AQ\.|sk-ant-|sk-)[A-Za-z0-9._-]+/g, '[REDACTED]')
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

function extractOpenAiMessageText(parsed: any): string {
  const content = parsed?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n');
  }
  return '';
}

function createOpenAiCompatibleProvider(cfg: {
  apiKey: string;
  model: string;
  baseUrl?: string;
}): AiProvider {
  const rawBase = (cfg.baseUrl || DEFAULT_OPENAI_BASE_URL).trim().replace(/\/+$/, '');
  const chatEndpoint = rawBase.endsWith('/chat/completions')
    ? rawBase
    : rawBase.endsWith('/audio/transcriptions')
      ? rawBase.replace(/\/audio\/transcriptions$/, '/chat/completions')
      : `${rawBase}/chat/completions`;
  const audioEndpoint = rawBase.endsWith('/audio/transcriptions')
    ? rawBase
    : rawBase.endsWith('/chat/completions')
      ? rawBase.replace(/\/chat\/completions$/, '/audio/transcriptions')
      : `${rawBase}/audio/transcriptions`;
  const headers = {
    Authorization: `Bearer ${cfg.apiKey}`,
  };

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

      let result = await executeWithRetry({
        provider: 'openai-compatible',
        model: cfg.model,
        timeoutMs: opts.timeoutMs,
        send: () =>
          fetchJsonPost(
            chatEndpoint,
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
          send: () => fetchJsonPost(chatEndpoint, headers, basePayload, opts.timeoutMs),
        });
      }

      if (!result.ok) {
        throw new Error(`openai-compatible HTTP ${result.status}`);
      }

      return extractOpenAiMessageText(JSON.parse(result.bodyText));
    },

    async describeMedia(req, opts) {
      if (!isMediaBufferValid(req.buffer)) return null;
      const cleanMime = normalizeMimeType(
        req.mimeType,
        req.kind === 'sticker' ? 'image/webp' : 'image/jpeg'
      );
      if (req.kind === 'video' || cleanMime.startsWith('video/')) {
        return null;
      }

      const resolvedOpts = opts || getAiRequestOptions();
      const payload = {
        model: cfg.model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: req.instruction },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${cleanMime};base64,${req.buffer.toString('base64')}`,
                },
              },
            ],
          },
        ],
        temperature: resolvedOpts.temperature,
      };

      const result = await executeWithRetry({
        provider: 'openai-compatible',
        model: cfg.model,
        timeoutMs: resolvedOpts.timeoutMs,
        send: () => fetchJsonPost(chatEndpoint, headers, payload, resolvedOpts.timeoutMs),
      });

      if (!result.ok) {
        throw new Error(`openai-compatible media HTTP ${result.status}`);
      }

      const text = extractOpenAiMessageText(JSON.parse(result.bodyText)).trim();
      return text || null;
    },

    async transcribeAudio(req, opts) {
      if (!isMediaBufferValid(req.buffer)) return null;
      const cleanMime = normalizeMimeType(req.mimeType, 'audio/ogg');
      const audioFormat = inferAudioFormat(cleanMime);
      const resolvedOpts = opts || getAiRequestOptions();

      const callTranscriptionsEndpoint = async (): Promise<string | null> => {
        const result = await executeWithRetry({
          provider: 'openai-compatible',
          model: cfg.model,
          timeoutMs: resolvedOpts.timeoutMs,
          send: () => {
            const formData = new FormData();
            formData.append(
              'file',
              new Blob([new Uint8Array(req.buffer)], { type: cleanMime }),
              `audio.${audioFormat}`
            );
            formData.append('model', cfg.model);
            formData.append('response_format', 'json');
            return fetchMultipartPost(audioEndpoint, headers, formData, resolvedOpts.timeoutMs);
          },
        });
        if (!result.ok) {
          const err: any = new Error(`openai-compatible audio HTTP ${result.status}`);
          err.httpStatus = result.status;
          throw err;
        }
        try {
          const parsed: any = JSON.parse(result.bodyText);
          const text = typeof parsed?.text === 'string' ? parsed.text.trim() : '';
          return text || null;
        } catch {
          const plain = String(result.bodyText || '').trim();
          return plain || null;
        }
      };

      const callInputAudioChat = async (): Promise<string | null> => {
        const contentParts: any[] = [];
        if (req.instruction && req.instruction.trim()) {
          contentParts.push({ type: 'text', text: req.instruction.trim() });
        }
        contentParts.push({
          type: 'input_audio',
          input_audio: {
            data: req.buffer.toString('base64'),
            format: audioFormat,
          },
        });
        const payload = {
          model: cfg.model,
          messages: [{ role: 'user', content: contentParts }],
          temperature: resolvedOpts.temperature,
        };
        const result = await executeWithRetry({
          provider: 'openai-compatible',
          model: cfg.model,
          timeoutMs: resolvedOpts.timeoutMs,
          send: () => fetchJsonPost(chatEndpoint, headers, payload, resolvedOpts.timeoutMs),
        });
        if (!result.ok) {
          const err: any = new Error(`openai-compatible input_audio HTTP ${result.status}`);
          err.httpStatus = result.status;
          throw err;
        }
        const text = extractOpenAiMessageText(JSON.parse(result.bodyText)).trim();
        return text || null;
      };

      if (rawBase.endsWith('/audio/transcriptions')) {
        return callTranscriptionsEndpoint();
      }
      if (rawBase.endsWith('/chat/completions')) {
        return callInputAudioChat();
      }

      const prefersInputAudioFirst =
        /openrouter\.ai|generativelanguage\.googleapis\.com/i.test(rawBase);

      if (prefersInputAudioFirst) {
        try {
          return await callInputAudioChat();
        } catch (err: any) {
          if (
            err?.httpStatus &&
            [400, 404, 405, 415, 422, 501].includes(err.httpStatus)
          ) {
            return callTranscriptionsEndpoint();
          }
          throw err;
        }
      }

      try {
        return await callTranscriptionsEndpoint();
      } catch (err: any) {
        if (
          err?.httpStatus &&
          [400, 404, 405, 415, 422, 501].includes(err.httpStatus)
        ) {
          return callInputAudioChat();
        }
        throw err;
      }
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
  const headers = {
    'x-api-key': cfg.apiKey,
    'anthropic-version': ANTHROPIC_API_VERSION,
  };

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
        send: () => fetchJsonPost(endpoint, headers, payload, opts.timeoutMs),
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

    async describeMedia(req, opts) {
      if (!isMediaBufferValid(req.buffer)) return null;
      const cleanMime = normalizeMimeType(
        req.mimeType,
        req.kind === 'sticker' ? 'image/webp' : 'image/jpeg'
      );
      if (req.kind === 'video' || cleanMime.startsWith('video/')) {
        return null;
      }

      const supportedImageMimes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
      if (!supportedImageMimes.has(cleanMime)) {
        return null;
      }

      const resolvedOpts = opts || getAiRequestOptions();
      const payload = {
        model: cfg.model,
        max_tokens: ANTHROPIC_MAX_TOKENS,
        temperature: resolvedOpts.temperature,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: cleanMime,
                  data: req.buffer.toString('base64'),
                },
              },
              {
                type: 'text',
                text: req.instruction,
              },
            ],
          },
        ],
      };

      const result = await executeWithRetry({
        provider: 'anthropic',
        model: cfg.model,
        timeoutMs: resolvedOpts.timeoutMs,
        send: () => fetchJsonPost(endpoint, headers, payload, resolvedOpts.timeoutMs),
      });

      if (!result.ok) {
        throw new Error(`anthropic media HTTP ${result.status}`);
      }

      const parsed: any = JSON.parse(result.bodyText);
      const blocks = Array.isArray(parsed?.content) ? parsed.content : [];
      const text = blocks
        .filter((b: any) => b?.type === 'text' && typeof b.text === 'string')
        .map((b: any) => b.text)
        .join('\n')
        .trim();
      return text || null;
    },

    async transcribeAudio() {
      if (!anthropicAudioWarned) {
        anthropicAudioWarned = true;
        console.warn('[Chatbot AI] El proveedor anthropic no soporta transcripción de audio (no soportado).');
      }
      return null;
    },
  };
}

function normalizeGeminiModelId(rawModel: string): string {
  return rawModel.trim().replace(/^models\//i, '');
}

function extractGeminiPartsText(parsed: any, model: string): string {
  const parts = parsed?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    const finishReason =
      parsed?.candidates?.[0]?.finishReason || parsed?.promptFeedback?.blockReason || 'UNKNOWN';
    console.warn(
      `[Chatbot AI] Gemini devolvió candidatos vacíos (model=${model}, reason=${finishReason})`
    );
    return '';
  }
  return parts
    .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
    .join('\n');
}

function createGeminiProvider(cfg: {
  apiKey: string;
  model: string;
  baseUrl?: string;
}): AiProvider {
  const resolvedModel = normalizeGeminiModelId(cfg.model);
  const base = (cfg.baseUrl || DEFAULT_GEMINI_BASE_URL).trim().replace(/\/+$/, '');
  const endpoint = `${base}/v1beta/models/${encodeURIComponent(resolvedModel)}:generateContent`;
  const headers = {
    'x-goog-api-key': cfg.apiKey,
    'User-Agent': 'aistudio-build',
  };

  return {
    name: 'gemini',
    async completeJson(req, opts) {
      const generationConfig: Record<string, unknown> = {
        responseMimeType: 'application/json',
        responseJsonSchema: req.jsonSchema,
        temperature: opts.temperature,
      };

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
        send: () => fetchJsonPost(endpoint, headers, payload, opts.timeoutMs),
      });

      if (
        !result.ok &&
        result.status === 400 &&
        /schema|thinking|json|generation_config|responseJsonSchema|temperature/i.test(result.bodyText)
      ) {
        console.warn(
          `[Chatbot AI] Reintentando sin responseJsonSchema por HTTP 400: provider=gemini model=${resolvedModel}`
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
          send: () => fetchJsonPost(endpoint, headers, relaxedPayload, opts.timeoutMs),
        });
      }

      if (!result.ok) {
        throw new Error(`gemini HTTP ${result.status}`);
      }

      return extractGeminiPartsText(JSON.parse(result.bodyText), resolvedModel);
    },

    async describeMedia(req, opts) {
      if (!isMediaBufferValid(req.buffer)) return null;
      const fallbackMime =
        req.kind === 'video' ? 'video/mp4' : req.kind === 'sticker' ? 'image/webp' : 'image/jpeg';
      const cleanMime = normalizeMimeType(req.mimeType, fallbackMime);
      const resolvedOpts = opts || getAiRequestOptions();

      const payload = {
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: req.buffer.toString('base64'),
                },
              },
              { text: req.instruction },
            ],
          },
        ],
        generationConfig: {
          temperature: resolvedOpts.temperature,
        },
      };

      const result = await executeWithRetry({
        provider: 'gemini',
        model: resolvedModel,
        timeoutMs: resolvedOpts.timeoutMs,
        send: () => fetchJsonPost(endpoint, headers, payload, resolvedOpts.timeoutMs),
      });

      if (!result.ok) {
        throw new Error(`gemini media HTTP ${result.status}`);
      }

      const text = extractGeminiPartsText(JSON.parse(result.bodyText), resolvedModel).trim();
      return text || null;
    },

    async transcribeAudio(req, opts) {
      if (!isMediaBufferValid(req.buffer)) return null;
      const cleanMime = normalizeMimeType(req.mimeType, 'audio/ogg');
      const resolvedOpts = opts || getAiRequestOptions();
      const instruction =
        (req.instruction || '').trim() || DEFAULT_MEDIA_INSTRUCTIONS.audioInstruction;

      const payload = {
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: req.buffer.toString('base64'),
                },
              },
              { text: instruction },
            ],
          },
        ],
        generationConfig: {
          temperature: resolvedOpts.temperature,
        },
      };

      const result = await executeWithRetry({
        provider: 'gemini',
        model: resolvedModel,
        timeoutMs: resolvedOpts.timeoutMs,
        send: () => fetchJsonPost(endpoint, headers, payload, resolvedOpts.timeoutMs),
      });

      if (!result.ok) {
        throw new Error(`gemini audio HTTP ${result.status}`);
      }

      const text = extractGeminiPartsText(JSON.parse(result.bodyText), resolvedModel).trim();
      return text || null;
    },
  };
}

function buildProviderAdapter(
  providerName: SupportedProviderName,
  cfg: { apiKey: string; model: string; baseUrl?: string }
): AiProvider {
  if (providerName === 'openai-compatible') {
    return createOpenAiCompatibleProvider(cfg);
  }
  if (providerName === 'anthropic') {
    return createAnthropicProvider(cfg);
  }
  return createGeminiProvider(cfg);
}

export interface ResolvedAiEnvConfig {
  providerName: SupportedProviderName;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export function resolveAiConfigFromEnv(prefix?: 'MEDIA' | 'AUDIO'): ResolvedAiEnvConfig | null {
  const rawBaseProvider = (process.env.AI_PROVIDER || '').trim();
  const baseProviderName = rawBaseProvider ? normalizeProviderName(rawBaseProvider) : null;
  const baseKey = (process.env.AI_API_KEY || '').trim();
  const baseModel = (process.env.AI_MODEL || '').trim();
  const baseUrl = (process.env.AI_BASE_URL || '').trim() || undefined;

  const scopedProviderRaw = prefix ? (process.env[`AI_${prefix}_PROVIDER`] || '').trim() : '';
  const scopedProviderName = scopedProviderRaw
    ? normalizeProviderName(scopedProviderRaw)
    : baseProviderName;

  if (!scopedProviderName) {
    return null;
  }

  const scopedKey = prefix ? (process.env[`AI_${prefix}_API_KEY`] || '').trim() : '';
  const geminiCompatKey =
    scopedProviderName === 'gemini'
      ? (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim()
      : '';
  const apiKey = scopedKey || baseKey || geminiCompatKey;

  const scopedModel = prefix ? (process.env[`AI_${prefix}_MODEL`] || '').trim() : '';
  const model = scopedModel || baseModel;

  const scopedUrl = prefix ? (process.env[`AI_${prefix}_BASE_URL`] || '').trim() : '';
  const resolvedBaseUrl =
    scopedUrl ||
    (!scopedProviderRaw || scopedProviderName === baseProviderName ? baseUrl : undefined);

  if (!apiKey || !model) {
    return null;
  }

  return {
    providerName: scopedProviderName,
    apiKey,
    model,
    baseUrl: resolvedBaseUrl,
  };
}

function resolveFallbackProvider(primaryCfg: ResolvedAiEnvConfig | null): AiProvider | null {
  const fbModel = (process.env.AI_FALLBACK_MODEL || '').trim();
  const fbProviderName =
    normalizeProviderName(process.env.AI_FALLBACK_PROVIDER || '') ||
    (fbModel && primaryCfg ? primaryCfg.providerName : null);
  const fbKey =
    (process.env.AI_FALLBACK_API_KEY || '').trim() ||
    (primaryCfg && fbProviderName === primaryCfg.providerName ? primaryCfg.apiKey : '');
  const fbBaseUrl = (process.env.AI_FALLBACK_BASE_URL || '').trim() || undefined;

  if (fbProviderName && fbKey && fbModel) {
    return buildProviderAdapter(fbProviderName, {
      apiKey: fbKey,
      model: fbModel,
      baseUrl: fbBaseUrl,
    });
  }
  return null;
}

function wrapSafeMediaAndFallback(
  textOrPrimary: AiProvider,
  mediaAdapter: AiProvider,
  audioAdapter: AiProvider,
  fallbackAdapter: AiProvider | null
): AiProvider {
  return {
    name: textOrPrimary.name,
    async completeJson(req, opts) {
      if (!fallbackAdapter) {
        return textOrPrimary.completeJson(req, opts);
      }
      try {
        return await textOrPrimary.completeJson(req, opts);
      } catch (primaryErr: any) {
        console.warn(
          `[Chatbot AI] Falló proveedor primario (${textOrPrimary.name}); usando fallback (${fallbackAdapter.name}):`,
          primaryErr?.message || primaryErr
        );
        return fallbackAdapter.completeJson(req, opts);
      }
    },
    async describeMedia(req, opts) {
      if (!isMediaBufferValid(req.buffer)) return null;
      const resolvedOpts = opts || getAiRequestOptions();
      try {
        const res = mediaAdapter.describeMedia
          ? await mediaAdapter.describeMedia(req, resolvedOpts)
          : null;
        if (res) return res;
      } catch (primaryErr: any) {
        console.warn(
          `[Chatbot AI] Falló análisis visual (${mediaAdapter.name}):`,
          primaryErr?.message || primaryErr
        );
      }
      if (fallbackAdapter?.describeMedia) {
        try {
          return await fallbackAdapter.describeMedia(req, resolvedOpts);
        } catch (fbErr: any) {
          console.warn(
            `[Chatbot AI] Falló fallback visual (${fallbackAdapter.name}):`,
            fbErr?.message || fbErr
          );
        }
      }
      return null;
    },
    async transcribeAudio(req, opts) {
      if (!isMediaBufferValid(req.buffer)) return null;
      const resolvedOpts = opts || getAiRequestOptions();
      try {
        const res = audioAdapter.transcribeAudio
          ? await audioAdapter.transcribeAudio(req, resolvedOpts)
          : null;
        if (res) return res;
      } catch (primaryErr: any) {
        console.warn(
          `[Chatbot AI] Falló transcripción de audio (${audioAdapter.name}):`,
          primaryErr?.message || primaryErr
        );
      }
      if (fallbackAdapter?.transcribeAudio) {
        try {
          return await fallbackAdapter.transcribeAudio(req, resolvedOpts);
        } catch (fbErr: any) {
          console.warn(
            `[Chatbot AI] Falló fallback de audio (${fallbackAdapter.name}):`,
            fbErr?.message || fbErr
          );
        }
      }
      return null;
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
  cachedMediaProvider = undefined;
  cachedAudioProvider = undefined;
  missingConfigWarned = false;
  anthropicAudioWarned = false;
}

export function getAiProvider(): AiProvider | null {
  if (cachedProvider !== undefined) {
    return cachedProvider;
  }

  const rawProvider = (process.env.AI_PROVIDER || '').trim();
  const providerName = rawProvider ? normalizeProviderName(rawProvider) : null;

  if (!providerName) {
    if (!missingConfigWarned) {
      missingConfigWarned = true;
      console.warn(
        rawProvider
          ? `[Chatbot AI] AI_PROVIDER inválido ("${rawProvider}"). Valores permitidos: openai-compatible, anthropic, gemini.`
          : '[Chatbot AI] Falta AI_PROVIDER, AI_API_KEY o AI_MODEL; el chatbot AI no responderá hasta configurarlos.'
      );
    }
    cachedProvider = null;
    return null;
  }

  const primaryCfg = resolveAiConfigFromEnv();
  if (!primaryCfg) {
    if (!missingConfigWarned) {
      missingConfigWarned = true;
      console.warn(
        '[Chatbot AI] Falta AI_API_KEY o AI_MODEL; el chatbot AI no responderá hasta configurarlos.'
      );
    }
    cachedProvider = null;
    return null;
  }

  const primary = buildProviderAdapter(primaryCfg.providerName, primaryCfg);
  const mediaCfg = resolveAiConfigFromEnv('MEDIA') || primaryCfg;
  const audioCfg = resolveAiConfigFromEnv('AUDIO') || primaryCfg;
  const mediaAdapter =
    mediaCfg.providerName === primaryCfg.providerName &&
    mediaCfg.apiKey === primaryCfg.apiKey &&
    mediaCfg.model === primaryCfg.model &&
    mediaCfg.baseUrl === primaryCfg.baseUrl
      ? primary
      : buildProviderAdapter(mediaCfg.providerName, mediaCfg);
  const audioAdapter =
    audioCfg.providerName === primaryCfg.providerName &&
    audioCfg.apiKey === primaryCfg.apiKey &&
    audioCfg.model === primaryCfg.model &&
    audioCfg.baseUrl === primaryCfg.baseUrl
      ? primary
      : buildProviderAdapter(audioCfg.providerName, audioCfg);

  const fallbackAdapter = resolveFallbackProvider(primaryCfg);
  cachedProvider = wrapSafeMediaAndFallback(primary, mediaAdapter, audioAdapter, fallbackAdapter);
  return cachedProvider;
}

export function getAiMediaProvider(): AiProvider | null {
  if (cachedMediaProvider !== undefined) return cachedMediaProvider;
  const main = getAiProvider();
  if (main) {
    cachedMediaProvider = main;
    return main;
  }
  const mediaCfg = resolveAiConfigFromEnv('MEDIA');
  if (!mediaCfg) {
    cachedMediaProvider = null;
    return null;
  }
  const adapter = buildProviderAdapter(mediaCfg.providerName, mediaCfg);
  const fallback = resolveFallbackProvider(mediaCfg);
  cachedMediaProvider = wrapSafeMediaAndFallback(adapter, adapter, adapter, fallback);
  return cachedMediaProvider;
}

export function getAiAudioProvider(): AiProvider | null {
  if (cachedAudioProvider !== undefined) return cachedAudioProvider;
  const main = getAiProvider();
  if (main) {
    cachedAudioProvider = main;
    return main;
  }
  const audioCfg = resolveAiConfigFromEnv('AUDIO');
  if (!audioCfg) {
    cachedAudioProvider = null;
    return null;
  }
  const adapter = buildProviderAdapter(audioCfg.providerName, audioCfg);
  const fallback = resolveFallbackProvider(audioCfg);
  cachedAudioProvider = wrapSafeMediaAndFallback(adapter, adapter, adapter, fallback);
  return cachedAudioProvider;
}

export async function transcribeChatbotAudio(
  buffer: Buffer,
  mimeType?: string | null,
  opts?: { instruction?: string; silenceToken?: string }
): Promise<string | null> {
  if (!isMediaBufferValid(buffer)) {
    return null;
  }
  const provider = getAiAudioProvider();
  if (!provider?.transcribeAudio) {
    return null;
  }

  const cleanMime = normalizeMimeType(mimeType, 'audio/ogg');
  const instruction =
    (opts?.instruction || '').trim() || DEFAULT_MEDIA_INSTRUCTIONS.audioInstruction;
  const silenceToken =
    (opts?.silenceToken || '').trim() || DEFAULT_MEDIA_INSTRUCTIONS.audioSilenceToken;

  try {
    const raw = await provider.transcribeAudio(
      { buffer, mimeType: cleanMime, instruction },
      getAiRequestOptions()
    );
    const text = (raw || '').trim();
    if (!text) return null;
    const stripped = text.replace(/^\[|\]$/g, '').trim().toLowerCase();
    const cleanToken = silenceToken.replace(/^\[|\]$/g, '').trim().toLowerCase();
    if (
      text === silenceToken ||
      (cleanToken && stripped === cleanToken)
    ) {
      return null;
    }
    return text;
  } catch (err: any) {
    console.warn('[Chatbot Media AI] Error transcribiendo audio:', err?.message || err);
    return null;
  }
}

export async function describeChatbotMedia(params: {
  buffer: Buffer;
  mimeType?: string | null;
  kind: AiMediaKind;
  instruction?: string;
}): Promise<string | null> {
  const { buffer, mimeType, kind } = params;
  if (!isMediaBufferValid(buffer)) {
    return null;
  }
  const provider = getAiMediaProvider();
  if (!provider?.describeMedia) {
    return null;
  }

  const fallbackMime =
    kind === 'video' ? 'video/mp4' : kind === 'sticker' ? 'image/webp' : 'image/jpeg';
  const cleanMime = normalizeMimeType(mimeType, fallbackMime);
  const instruction =
    (params.instruction || '').trim() ||
    (kind === 'sticker'
      ? DEFAULT_MEDIA_INSTRUCTIONS.stickerInstruction
      : DEFAULT_MEDIA_INSTRUCTIONS.imageAndVideoInstruction);

  try {
    const summary = await provider.describeMedia(
      { buffer, mimeType: cleanMime, kind, instruction },
      getAiRequestOptions()
    );
    const trimmed = (summary || '').trim();
    return trimmed || null;
  } catch (err: any) {
    console.warn(`[Chatbot Media AI] Error analizando ${kind}:`, err?.message || err);
    return null;
  }
}
