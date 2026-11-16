import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const MAX_INLINE_MEDIA_BYTES = 15 * 1024 * 1024; // 15 MB

let cachedClient: GoogleGenAI | null | undefined = undefined;
let missingKeyWarned = false;

function resolveServerGeminiApiKey(): string {
  const direct = (process.env.GEMINI_API_KEY || '').trim();
  if (direct) return direct;
  const provider = (process.env.AI_PROVIDER || '').trim().toLowerCase();
  if (provider === 'gemini') {
    return (process.env.AI_API_KEY || '').trim();
  }
  return '';
}

function getGeminiMediaClient(): GoogleGenAI | null {
  if (cachedClient !== undefined) return cachedClient;
  const apiKey = resolveServerGeminiApiKey();
  if (!apiKey) {
    if (!missingKeyWarned) {
      missingKeyWarned = true;
      console.warn(
        '[Chatbot Media AI] GEMINI_API_KEY no configurada; la transcripción de audio y análisis de imágenes están desactivados.'
      );
    }
    cachedClient = null;
    return null;
  }
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedClient;
}

function normalizeMimeType(rawMime: string | null | undefined, fallback: string): string {
  const base = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  return base || fallback;
}

export async function transcribeChatbotAudio(
  buffer: Buffer,
  mimeType?: string | null
): Promise<string | null> {
  if (!buffer || buffer.length === 0 || buffer.length > MAX_INLINE_MEDIA_BYTES) {
    return null;
  }
  const ai = getGeminiMediaClient();
  if (!ai) return null;

  const cleanMime = normalizeMimeType(mimeType, 'audio/ogg');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: buffer.toString('base64'),
            },
          },
          {
            text: 'Transcribe exactamente lo que dice este audio de WhatsApp en el idioma hablado (normalmente español). Devuelve solo el texto transcrito sin comillas ni comentarios. Si solo hay silencio o ruido ininteligible, responde exactamente [SILENCIO].',
          },
        ],
      },
    });

    const text = (response.text || '').trim();
    if (!text || text === '[SILENCIO]' || /^\[?silencio\]?$/i.test(text)) {
      return null;
    }
    return text;
  } catch (err: any) {
    console.warn('[Chatbot Media AI] Error transcribiendo audio:', err?.message || err);
    return null;
  }
}

export async function analyzeChatbotVisualMedia(params: {
  buffer: Buffer;
  mimeType?: string | null;
  kind: 'image' | 'sticker' | 'video';
  caption?: string | null;
}): Promise<string | null> {
  const { buffer, mimeType, kind, caption } = params;
  if (!buffer || buffer.length === 0 || buffer.length > MAX_INLINE_MEDIA_BYTES) {
    return null;
  }
  const ai = getGeminiMediaClient();
  if (!ai) return null;

  const fallbackMime =
    kind === 'video' ? 'video/mp4' : kind === 'sticker' ? 'image/webp' : 'image/jpeg';
  const cleanMime = normalizeMimeType(mimeType, fallbackMime);

  const instruction =
    kind === 'sticker'
      ? [
          'Analiza este sticker de WhatsApp enviado por un cliente a una tienda.',
          'Describe en una sola frase corta en español qué expresa (ej: saludo, aprobación/ok, gracias, risa o reacción casual sin relación con compras).',
          'Si contiene texto visible, inclúyelo.',
        ].join(' ')
      : [
          `Analiza este ${kind === 'video' ? 'video' : 'archivo de imagen'} enviado por un cliente a una tienda por WhatsApp.`,
          caption ? `El cliente incluyó este texto/pie de foto: "${caption}".` : '',
          'Describe en 1 a 3 frases concisas en español lo que se ve:',
          '- Si muestra o consulta por un producto, indica qué producto, variante, color o texto de etiqueta se ve.',
          '- Si parece un comprobante/captura de pago (Yape, Plin, transferencia bancaria), indícalo explícitamente e incluye monto, titular o código visible si se lee.',
          '- Si es un meme, foto personal o contenido ajeno a compras en la tienda, indícalo como contenido casual sin relación con la tienda.',
        ]
          .filter(Boolean)
          .join(' ');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: buffer.toString('base64'),
            },
          },
          { text: instruction },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const summary = (response.text || '').trim();
    return summary || null;
  } catch (err: any) {
    console.warn(`[Chatbot Media AI] Error analizando ${kind}:`, err?.message || err);
    return null;
  }
}
