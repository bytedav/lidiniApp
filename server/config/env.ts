import { z } from 'zod';

const emptyToUndefined = (val: unknown): string | undefined => {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const optionalString = () =>
  z.preprocess(emptyToUndefined, z.string().optional());

const optionalHttpUrl = (varName: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine(
        (val) => {
          try {
            const u = new URL(val);
            return u.protocol === 'http:' || u.protocol === 'https:';
          } catch {
            return false;
          }
        },
        { message: `${varName} debe ser una URL http(s) válida.` }
      )
      .optional()
  );

const optionalPostgresUrl = (varName: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine(
        (val) => {
          try {
            const u = new URL(val);
            return u.protocol === 'postgresql:' || u.protocol === 'postgres:';
          } catch {
            return false;
          }
        },
        { message: `${varName} debe ser una URL PostgreSQL válida (postgresql://...).` }
      )
      .optional()
  );

const optionalRedisUrl = (varName: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine(
        (val) => {
          try {
            const u = new URL(val);
            return u.protocol === 'redis:' || u.protocol === 'rediss:';
          } catch {
            return false;
          }
        },
        { message: `${varName} debe ser una URL Redis válida (redis:// o rediss://).` }
      )
      .optional()
  );

const optionalInt = (varName: string, min: number, max: number, defaultValue: number) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((v) => /^-?\d+$/.test(v), {
        message: `${varName} debe ser un número entero.`,
      })
      .transform((v) => Number.parseInt(v, 10))
      .refine((n) => Number.isSafeInteger(n) && n >= min && n <= max, {
        message: `${varName} debe ser un entero entre ${min} y ${max}.`,
      })
      .optional()
      .transform((v) => (v === undefined ? defaultValue : v))
  );

const optionalIntNullable = (varName: string, min: number, max: number) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((v) => /^-?\d+$/.test(v), {
        message: `${varName} debe ser un número entero.`,
      })
      .transform((v) => Number.parseInt(v, 10))
      .refine((n) => Number.isSafeInteger(n) && n >= min && n <= max, {
        message: `${varName} debe ser un entero entre ${min} y ${max}.`,
      })
      .optional()
  );

const optionalNumber = (varName: string, min: number, max: number, defaultValue: number) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .transform((v) => Number(v))
      .refine((n) => Number.isFinite(n) && n >= min && n <= max, {
        message: `${varName} debe ser un número entre ${min} y ${max}.`,
      })
      .optional()
      .transform((v) => (v === undefined ? defaultValue : v))
  );

const aiProviderEnum = z.preprocess(
  (v) => {
    const clean = emptyToUndefined(v);
    return clean ? clean.toLowerCase() : undefined;
  },
  z
    .enum(['openai-compatible', 'openai', 'anthropic', 'gemini'])
    .optional()
);

/**
 * Normaliza una URL origen de webhook eliminando el sufijo `/api/chatbot/webhook(/...)` si fue
 * configurado por error en `WEBHOOK_BASE_URL`.
 */
export function normalizeWebhookOriginUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  return clean.replace(/\/api\/chatbot\/webhook(?:\/.*)?$/i, '').replace(/\/+$/, '');
}

const envBaseSchema = z.object({
  // Runtime
  NODE_ENV: z.preprocess(
    (v) => emptyToUndefined(v) ?? 'development',
    z.enum(['development', 'production', 'test'])
  ),
  PORT: optionalInt('PORT', 1, 65535, 3000),
  SLOW_TIMING_THRESHOLD_MS: optionalInt('SLOW_TIMING_THRESHOLD_MS', 0, 60000, 200),
  SKIP_STARTUP_DDL: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).optional()),

  // Base de datos PostgreSQL / Supabase
  DATABASE_URL: optionalPostgresUrl('DATABASE_URL'),
  DIRECT_URL: optionalPostgresUrl('DIRECT_URL'),
  DB_CONNECTION_LIMIT: optionalInt('DB_CONNECTION_LIMIT', 1, 100, 10),
  DB_POOL_TIMEOUT: optionalInt('DB_POOL_TIMEOUT', 1, 120, 20),

  // Supabase Auth (públicas)
  VITE_SUPABASE_URL: optionalHttpUrl('VITE_SUPABASE_URL'),
  VITE_SUPABASE_PUBLISHABLE_KEY: optionalString(),

  // Redis opcional
  REDIS_URL: optionalRedisUrl('REDIS_URL'),

  // URLs públicas
  APP_URL: optionalHttpUrl('APP_URL'),
  PUBLIC_APP_URL: optionalHttpUrl('PUBLIC_APP_URL').transform((v) => v ?? 'https://lidini.com'),
  PUBLIC_WEB_URL: optionalHttpUrl('PUBLIC_WEB_URL'),
  PUBLIC_ORDERS_URL: optionalHttpUrl('PUBLIC_ORDERS_URL'),
  WEBHOOK_BASE_URL: optionalHttpUrl('WEBHOOK_BASE_URL'),

  // IA multi-proveedor
  AI_PROVIDER: aiProviderEnum,
  AI_API_KEY: optionalString(),
  AI_MODEL: optionalString(),
  AI_BASE_URL: optionalHttpUrl('AI_BASE_URL'),
  AI_MAX_RETRIES: optionalInt('AI_MAX_RETRIES', 0, 4, 2),
  AI_TEMPERATURE: optionalNumber('AI_TEMPERATURE', 0, 2, 0),
  AI_TIMEOUT_MS: optionalInt('AI_TIMEOUT_MS', 1000, 180000, 25000),

  AI_MEDIA_PROVIDER: aiProviderEnum,
  AI_MEDIA_API_KEY: optionalString(),
  AI_MEDIA_MODEL: optionalString(),
  AI_MEDIA_BASE_URL: optionalHttpUrl('AI_MEDIA_BASE_URL'),

  AI_AUDIO_PROVIDER: aiProviderEnum,
  AI_AUDIO_API_KEY: optionalString(),
  AI_AUDIO_MODEL: optionalString(),
  AI_AUDIO_BASE_URL: optionalHttpUrl('AI_AUDIO_BASE_URL'),

  AI_FALLBACK_PROVIDER: aiProviderEnum,
  AI_FALLBACK_API_KEY: optionalString(),
  AI_FALLBACK_MODEL: optionalString(),
  AI_FALLBACK_BASE_URL: optionalHttpUrl('AI_FALLBACK_BASE_URL'),

  GEMINI_API_KEY: optionalString(),
  GOOGLE_API_KEY: optionalString(),

  // Chatbot y Evolution Go
  EVOLUTION_GO_URL: optionalHttpUrl('EVOLUTION_GO_URL'),
  EVOLUTION_GO_API_KEY: optionalString(),
  EVOLUTION_GO_WEBHOOK_SECRET: optionalString(),
  EVOLUTION_SYSTEM_INSTANCE: optionalString(),
  CHATBOT_INCOMING_DEBOUNCE_MS: optionalIntNullable('CHATBOT_INCOMING_DEBOUNCE_MS', 0, 60000),

  // WhatsApp Meta Cloud API (oficial)
  CLOUD_API_ACCESS_TOKEN: optionalString(),
  WA_PHONE_NUMBER_ID: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((v) => /^\d{5,30}$/.test(v), {
        message: 'WA_PHONE_NUMBER_ID debe contener solo dígitos numéricos (5-30).',
      })
      .optional()
  ),
  WA_BUSINESS_ACCOUNT_ID: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((v) => /^\d{5,30}$/.test(v), {
        message: 'WA_BUSINESS_ACCOUNT_ID debe contener solo dígitos numéricos (5-30).',
      })
      .optional()
  ),
  CLOUD_API_VERSION: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((v) => /^v\d+\.\d+$/i.test(v), {
        message: 'CLOUD_API_VERSION debe tener formato vXX.Y (ej. v23.0).',
      })
      .optional()
  ),
  M4D_APP_ID: optionalString(),
  M4D_APP_SECRET: optionalString(),
  M4D_EMBEDDED_SIGNUP_CONFIG_ID: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((v) => /^\d{5,30}$/.test(v), {
        message: 'M4D_EMBEDDED_SIGNUP_CONFIG_ID debe contener solo dígitos numéricos (5-30).',
      })
      .optional()
  ),
  WEBHOOK_VERIFICATION_TOKEN: optionalString(),

  CHATBOT_HUMAN_READ_DELAY_MIN_MS: optionalInt('CHATBOT_HUMAN_READ_DELAY_MIN_MS', 0, 30000, 1500),
  CHATBOT_HUMAN_READ_DELAY_MAX_MS: optionalInt('CHATBOT_HUMAN_READ_DELAY_MAX_MS', 0, 60000, 4000),
  CHATBOT_HUMAN_MS_PER_CHAR: optionalInt('CHATBOT_HUMAN_MS_PER_CHAR', 1, 500, 50),
  CHATBOT_HUMAN_TYPING_JITTER_PCT: optionalInt('CHATBOT_HUMAN_TYPING_JITTER_PCT', 0, 80, 20),
  CHATBOT_HUMAN_TYPING_MIN_MS: optionalInt('CHATBOT_HUMAN_TYPING_MIN_MS', 0, 30000, 1000),
  CHATBOT_HUMAN_TYPING_MAX_MS: optionalInt('CHATBOT_HUMAN_TYPING_MAX_MS', 0, 60000, 7000),
  CHATBOT_HUMAN_CHUNK_GAP_MIN_MS: optionalInt('CHATBOT_HUMAN_CHUNK_GAP_MIN_MS', 0, 30000, 500),
  CHATBOT_HUMAN_CHUNK_GAP_MAX_MS: optionalInt('CHATBOT_HUMAN_CHUNK_GAP_MAX_MS', 0, 60000, 1500),
  CHATBOT_HUMAN_CHUNK_MAX_CHARS: optionalInt('CHATBOT_HUMAN_CHUNK_MAX_CHARS', 80, 2000, 300),
  CHATBOT_HUMAN_CHUNK_MAX_PARTS: optionalInt('CHATBOT_HUMAN_CHUNK_MAX_PARTS', 1, 10, 3),
  CHATBOT_INSTANCE_SEND_MIN_INTERVAL_MS: optionalInt('CHATBOT_INSTANCE_SEND_MIN_INTERVAL_MS', 0, 30000, 2000),
  CHATBOT_STATUS_ALERT_TYPING_MS: optionalInt('CHATBOT_STATUS_ALERT_TYPING_MS', 0, 10000, 800),

  // Almacenamiento R2 y cifrado de medios privados
  PRIVATE_MEDIA_SECRET: optionalString(),
  PRIVATE_MEDIA_SECRET_PREVIOUS: optionalString(),
  PRIVATE_MEDIA_KEY_VERSION: optionalInt('PRIVATE_MEDIA_KEY_VERSION', 1, 255, 2),
  R2_ACCOUNT_ID: optionalString(),
  R2_ACCESS_KEY_ID: optionalString(),
  R2_SECRET_ACCESS_KEY: optionalString(),
  R2_BUCKET_NAME: optionalString().transform((v) => v ?? 'lidini'),
  R2_PRIVATE_BUCKET_NAME: optionalString(),
  R2_PUBLIC_URL: optionalHttpUrl('R2_PUBLIC_URL'),

  // Web Push VAPID
  VAPID_PUBLIC_KEY: optionalString(),
  VAPID_PRIVATE_KEY: optionalString(),
  VAPID_SUBJECT: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine(
        (v) =>
          v.startsWith('mailto:') ||
          v.startsWith('https://') ||
          v.startsWith('http://') ||
          v.includes('@'),
        { message: 'VAPID_SUBJECT debe ser un correo o una URL https:// válida.' }
      )
      .optional()
  ),

  // Mercado Pago OAuth
  MP_CLIENT_ID: optionalString(),
  MP_CLIENT_SECRET: optionalString(),
  MP_WEBHOOK_SECRET: optionalString(),
  MP_REDIRECT_URI: optionalHttpUrl('MP_REDIRECT_URI'),
  MP_TOKEN_ENCRYPTION_SECRET: optionalString(),
  MP_TOKEN_ENCRYPTION_SECRET_PREVIOUS: optionalString(),
  MP_TOKEN_ENCRYPTION_KEY_VERSION: optionalInt('MP_TOKEN_ENCRYPTION_KEY_VERSION', 1, 255, 1),

  // Google OAuth directo (Opción B)
  GOOGLE_CLIENT_ID: optionalString(),
  GOOGLE_CLIENT_SECRET: optionalString(),
  GOOGLE_REDIRECT_URI: optionalHttpUrl('GOOGLE_REDIRECT_URI'),

  // Cloudflare for SaaS (subdominios y dominios propios)
  CLOUDFLARE_API_TOKEN: optionalString(),
  CLOUDFLARE_ZONE_ID: optionalString(),
  CLOUDFLARE_FALLBACK_ORIGIN: optionalString().transform((v) => v ?? 'origin.lidini.com'),
  CLOUDFLARE_CNAME_TARGET: optionalString().transform((v) => v ?? 'connect.lidini.com'),

  // Storefront Headless, Invitaciones, MCP & Auth auxiliares (opcionales)
  CUSTOMER_JWT_SECRET: optionalString(),
  INVITE_TOKEN_SECRET: optionalString(),
  MCP_OAUTH_SECRET: optionalString(),
  INTEGRATION_ENCRYPTION_SECRET: optionalString(),
  RESEND_API_KEY: optionalString(),
  RESEND_FROM_EMAIL: optionalString(),
});

export type ValidatedEnv = z.infer<typeof envBaseSchema>;

export interface EnvValidationResult {
  ok: boolean;
  isStrict: boolean;
  env: ValidatedEnv | null;
  errors: string[];
  warnings: string[];
}

export function validateEnv(
  rawEnv: NodeJS.ProcessEnv = process.env,
  options?: { strict?: boolean }
): EnvValidationResult {
  const isStrict = Boolean(options?.strict ?? rawEnv.NODE_ENV === 'production');
  const parsed = envBaseSchema.safeParse(rawEnv);

  const errors: string[] = [];
  const warnings: string[] = [];

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'ENV';
      // Evita incluir valores crudos de secretos en los mensajes
      errors.push(`[${key}] ${issue.message}`);
    }
    return { ok: false, isStrict, env: null, errors, warnings };
  }

  const data = parsed.data;

  // Reglas estrictas de producción
  if (isStrict) {
    if (!data.DATABASE_URL) {
      errors.push('[DATABASE_URL] Obligatoria en producción.');
    }
    if (!data.VITE_SUPABASE_URL || data.VITE_SUPABASE_URL.includes('placeholder')) {
      errors.push('[VITE_SUPABASE_URL] Obligatoria en producción.');
    }
    if (
      !data.VITE_SUPABASE_PUBLISHABLE_KEY ||
      data.VITE_SUPABASE_PUBLISHABLE_KEY === 'placeholder-key'
    ) {
      errors.push('[VITE_SUPABASE_PUBLISHABLE_KEY] Obligatoria en producción.');
    }
    if (!data.PRIVATE_MEDIA_SECRET || data.PRIVATE_MEDIA_SECRET.length < 32) {
      errors.push(
        `[PRIVATE_MEDIA_SECRET] Obligatoria en producción con al menos 32 caracteres (actual: ${data.PRIVATE_MEDIA_SECRET?.length ?? 0}).`
      );
    }
    if (!data.MP_TOKEN_ENCRYPTION_SECRET || data.MP_TOKEN_ENCRYPTION_SECRET.length < 32) {
      errors.push(
        `[MP_TOKEN_ENCRYPTION_SECRET] Obligatoria en producción con al menos 32 caracteres (actual: ${data.MP_TOKEN_ENCRYPTION_SECRET?.length ?? 0}).`
      );
    }
  } else {
    if (data.PRIVATE_MEDIA_SECRET && data.PRIVATE_MEDIA_SECRET.length < 32) {
      warnings.push(
        `[PRIVATE_MEDIA_SECRET] Tiene menos de 32 caracteres (${data.PRIVATE_MEDIA_SECRET.length}); en desarrollo usará clave temporal.`
      );
    }
    if (data.MP_TOKEN_ENCRYPTION_SECRET && data.MP_TOKEN_ENCRYPTION_SECRET.length < 32) {
      warnings.push(
        `[MP_TOKEN_ENCRYPTION_SECRET] Tiene menos de 32 caracteres (${data.MP_TOKEN_ENCRYPTION_SECRET.length}); en desarrollo usará clave temporal.`
      );
    }
  }

  if (data.PRIVATE_MEDIA_SECRET_PREVIOUS && data.PRIVATE_MEDIA_SECRET_PREVIOUS.length < 32) {
    warnings.push('[PRIVATE_MEDIA_SECRET_PREVIOUS] Tiene menos de 32 caracteres.');
  }
  if (
    data.MP_TOKEN_ENCRYPTION_SECRET_PREVIOUS &&
    data.MP_TOKEN_ENCRYPTION_SECRET_PREVIOUS.length < 32
  ) {
    warnings.push('[MP_TOKEN_ENCRYPTION_SECRET_PREVIOUS] Tiene menos de 32 caracteres.');
  }
  if (data.CUSTOMER_JWT_SECRET && data.CUSTOMER_JWT_SECRET.length < 32) {
    warnings.push(
      `[CUSTOMER_JWT_SECRET] Tiene menos de 32 caracteres (${data.CUSTOMER_JWT_SECRET.length}); se ignorará y usará PRIVATE_MEDIA_SECRET.`
    );
  }
  if (data.INVITE_TOKEN_SECRET && data.INVITE_TOKEN_SECRET.length < 16) {
    warnings.push(
      `[INVITE_TOKEN_SECRET] Tiene menos de 16 caracteres (${data.INVITE_TOKEN_SECRET.length}); se ignorará y usará PRIVATE_MEDIA_SECRET.`
    );
  }
  if (data.MCP_OAUTH_SECRET && data.MCP_OAUTH_SECRET.length < 32) {
    warnings.push(
      `[MCP_OAUTH_SECRET] Tiene menos de 32 caracteres (${data.MCP_OAUTH_SECRET.length}); recomendamos al menos 32 caracteres.`
    );
  }
  if (data.INTEGRATION_ENCRYPTION_SECRET && data.INTEGRATION_ENCRYPTION_SECRET.length < 32) {
    warnings.push(
      `[INTEGRATION_ENCRYPTION_SECRET] Tiene menos de 32 caracteres (${data.INTEGRATION_ENCRYPTION_SECRET.length}); recomendamos al menos 32 caracteres.`
    );
  }

  // Validaciones cruzadas de integraciones parcialmente configuradas
  if (data.AI_PROVIDER) {
    const effectiveAiKey =
      data.AI_API_KEY ||
      (data.AI_PROVIDER === 'gemini' ? data.GEMINI_API_KEY || data.GOOGLE_API_KEY : undefined);
    if (!effectiveAiKey) {
      errors.push('[AI_API_KEY] Obligatoria cuando AI_PROVIDER está configurado.');
    }
    if (!data.AI_MODEL) {
      errors.push('[AI_MODEL] Obligatorio cuando AI_PROVIDER está configurado.');
    }
    if (data.AI_PROVIDER === 'gemini' && (data.GEMINI_API_KEY || data.GOOGLE_API_KEY) && data.AI_API_KEY) {
      warnings.push(
        '[GEMINI_API_KEY/GOOGLE_API_KEY] Redundantes: AI_API_KEY ya está configurada y tiene prioridad.'
      );
    }
  }

  if (data.EVOLUTION_GO_URL || data.EVOLUTION_GO_API_KEY) {
    if (!data.EVOLUTION_GO_URL) {
      errors.push('[EVOLUTION_GO_URL] Obligatoria cuando EVOLUTION_GO_API_KEY está configurada.');
    }
    if (!data.EVOLUTION_GO_API_KEY) {
      errors.push('[EVOLUTION_GO_API_KEY] Obligatoria cuando EVOLUTION_GO_URL está configurada.');
    }
    if (!data.EVOLUTION_GO_WEBHOOK_SECRET) {
      errors.push(
        '[EVOLUTION_GO_WEBHOOK_SECRET] Obligatoria cuando Evolution Go está habilitado (sin ella el webhook responde 503).'
      );
    }
  }

  if (data.EVOLUTION_SYSTEM_INSTANCE) {
    const inst = data.EVOLUTION_SYSTEM_INSTANCE;
    if (inst.includes('://') || inst.includes('.') || inst.includes('/')) {
      warnings.push(
        '[EVOLUTION_SYSTEM_INSTANCE] Parece una URL o dominio; debe ser el nombre exacto de la instancia en Evolution Go (ej. "lidini_system").'
      );
    }
  }

  if (Boolean(data.CLOUD_API_ACCESS_TOKEN) !== Boolean(data.WA_PHONE_NUMBER_ID)) {
    warnings.push(
      '[CLOUD_API_ACCESS_TOKEN/WA_PHONE_NUMBER_ID] Configura ambos juntos si usarás Meta Cloud API global desde variables de entorno.'
    );
  }
  if (data.M4D_APP_SECRET && data.M4D_APP_SECRET.length < 16) {
    warnings.push('[M4D_APP_SECRET] El App Secret de Meta parece demasiado corto.');
  }
  if (Boolean(data.M4D_APP_ID) !== Boolean(data.M4D_APP_SECRET)) {
    warnings.push(
      '[M4D_APP_ID/M4D_APP_SECRET] Configura ambos juntos para habilitar Meta Embedded Signup (Coexistence) y validación de webhooks.'
    );
  }
  if (
    isStrict &&
    (data.CLOUD_API_ACCESS_TOKEN || data.WEBHOOK_VERIFICATION_TOKEN) &&
    !data.M4D_APP_SECRET
  ) {
    warnings.push(
      '[M4D_APP_SECRET] Recomendado en producción para validar firmas X-Hub-Signature-256 en webhooks de Meta.'
    );
  }

  if (data.WEBHOOK_BASE_URL && /\/api\/chatbot\/webhook/i.test(data.WEBHOOK_BASE_URL)) {
    warnings.push(
      '[WEBHOOK_BASE_URL] Incluye "/api/chatbot/webhook"; define solo el origen base HTTPS (ej. https://app.tu-dominio.com).'
    );
  }

  if (data.MP_CLIENT_ID || data.MP_CLIENT_SECRET) {
    if (!data.MP_CLIENT_ID) {
      errors.push('[MP_CLIENT_ID] Obligatoria cuando MP_CLIENT_SECRET está configurado.');
    }
    if (!data.MP_CLIENT_SECRET) {
      errors.push('[MP_CLIENT_SECRET] Obligatorio cuando MP_CLIENT_ID está configurado.');
    }
    if (!data.MP_WEBHOOK_SECRET) {
      errors.push('[MP_WEBHOOK_SECRET] Obligatorio cuando Mercado Pago OAuth está habilitado.');
    }
  }

  if (Boolean(data.GOOGLE_CLIENT_ID) !== Boolean(data.GOOGLE_CLIENT_SECRET)) {
    warnings.push(
      '[GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET] Deben configurarse juntos para activar Google OAuth directo; mientras falte alguno se usará el flujo estándar de Supabase.'
    );
  }

  if (Boolean(data.CLOUDFLARE_API_TOKEN) !== Boolean(data.CLOUDFLARE_ZONE_ID)) {
    warnings.push(
      '[CLOUDFLARE_*] CLOUDFLARE_API_TOKEN y CLOUDFLARE_ZONE_ID deben definirse juntos para conectar dominios propios con Cloudflare for SaaS.'
    );
  }

  const r2CredCount = [data.R2_ACCOUNT_ID, data.R2_ACCESS_KEY_ID, data.R2_SECRET_ACCESS_KEY].filter(
    Boolean
  ).length;
  if (r2CredCount > 0 && r2CredCount < 3) {
    errors.push(
      '[R2_*] Si configuras Cloudflare R2 debes definir R2_ACCOUNT_ID, R2_ACCESS_KEY_ID y R2_SECRET_ACCESS_KEY juntos.'
    );
  }

  if (Boolean(data.VAPID_PUBLIC_KEY) !== Boolean(data.VAPID_PRIVATE_KEY)) {
    errors.push('[VAPID_*] VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY deben definirse juntas.');
  }

  if (isStrict && !data.DIRECT_URL && data.DATABASE_URL) {
    warnings.push(
      '[DIRECT_URL] No configurada; necesaria si ejecutas migraciones Prisma contra Supabase sin PgBouncer.'
    );
  }

  return {
    ok: errors.length === 0,
    isStrict,
    env: data,
    errors,
    warnings,
  };
}

export function validateEnvOrThrow(
  rawEnv: NodeJS.ProcessEnv = process.env,
  options?: { strict?: boolean }
): ValidatedEnv {
  const result = validateEnv(rawEnv, options);
  for (const w of result.warnings) {
    console.warn(`[ENV WARNING] ${w}`);
  }
  if (!result.ok || !result.env) {
    for (const e of result.errors) {
      console.error(`[ENV ERROR] ${e}`);
    }
    throw new Error(
      `Configuración de entorno inválida (${result.errors.length} error(es)). Ejecuta "npm run check:env" para ver detalles.`
    );
  }
  return result.env;
}
