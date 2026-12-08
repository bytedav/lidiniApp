import dotenv from 'dotenv';
import { validateEnv } from '../server/config/env';

dotenv.config();

const args = new Set(process.argv.slice(2));
const strict =
  args.has('--strict') || args.has('--prod') || process.env.NODE_ENV === 'production';

const result = validateEnv(process.env, { strict });

const SECRET_KEYS = new Set([
  'AI_API_KEY',
  'AI_MEDIA_API_KEY',
  'AI_AUDIO_API_KEY',
  'AI_FALLBACK_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'EVOLUTION_GO_API_KEY',
  'EVOLUTION_GO_WEBHOOK_SECRET',
  'DATABASE_URL',
  'DIRECT_URL',
  'REDIS_URL',
  'PRIVATE_MEDIA_SECRET',
  'PRIVATE_MEDIA_SECRET_PREVIOUS',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'VAPID_PRIVATE_KEY',
  'MP_CLIENT_SECRET',
  'MP_WEBHOOK_SECRET',
  'MP_TOKEN_ENCRYPTION_SECRET',
  'MP_TOKEN_ENCRYPTION_SECRET_PREVIOUS',
  'CUSTOMER_JWT_SECRET',
  'INVITE_TOKEN_SECRET',
  'MCP_OAUTH_SECRET',
  'CLOUDFLARE_API_TOKEN',
  'GOOGLE_CLIENT_SECRET',
  'SUPABASE_SERVICE_ROLE_KEY',
  'CLOUD_API_ACCESS_TOKEN',
  'M4D_APP_SECRET',
  'WEBHOOK_VERIFICATION_TOKEN',
]);

const CHECKED_KEYS = [
  'NODE_ENV',
  'PORT',
  'DATABASE_URL',
  'DIRECT_URL',
  'DB_CONNECTION_LIMIT',
  'DB_POOL_TIMEOUT',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'REDIS_URL',
  'APP_URL',
  'PUBLIC_APP_URL',
  'PUBLIC_WEB_URL',
  'PUBLIC_ORDERS_URL',
  'WEBHOOK_BASE_URL',
  'AI_PROVIDER',
  'AI_API_KEY',
  'AI_MODEL',
  'AI_BASE_URL',
  'AI_MAX_RETRIES',
  'AI_TEMPERATURE',
  'AI_TIMEOUT_MS',
  'AI_MEDIA_PROVIDER',
  'AI_MEDIA_API_KEY',
  'AI_MEDIA_MODEL',
  'AI_MEDIA_BASE_URL',
  'AI_AUDIO_PROVIDER',
  'AI_AUDIO_API_KEY',
  'AI_AUDIO_MODEL',
  'AI_AUDIO_BASE_URL',
  'AI_FALLBACK_PROVIDER',
  'AI_FALLBACK_API_KEY',
  'AI_FALLBACK_MODEL',
  'AI_FALLBACK_BASE_URL',
  'EVOLUTION_GO_URL',
  'EVOLUTION_GO_API_KEY',
  'EVOLUTION_GO_WEBHOOK_SECRET',
  'EVOLUTION_SYSTEM_INSTANCE',
  'CHATBOT_INCOMING_DEBOUNCE_MS',
  'CLOUD_API_ACCESS_TOKEN',
  'WA_PHONE_NUMBER_ID',
  'WA_BUSINESS_ACCOUNT_ID',
  'CLOUD_API_VERSION',
  'M4D_APP_ID',
  'M4D_APP_SECRET',
  'M4D_EMBEDDED_SIGNUP_CONFIG_ID',
  'WEBHOOK_VERIFICATION_TOKEN',
  'PRIVATE_MEDIA_KEY_VERSION',
  'PRIVATE_MEDIA_SECRET',
  'PRIVATE_MEDIA_SECRET_PREVIOUS',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET_NAME',
  'R2_PRIVATE_BUCKET_NAME',
  'R2_PUBLIC_URL',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
  'MP_CLIENT_ID',
  'MP_CLIENT_SECRET',
  'MP_WEBHOOK_SECRET',
  'MP_REDIRECT_URI',
  'MP_TOKEN_ENCRYPTION_KEY_VERSION',
  'MP_TOKEN_ENCRYPTION_SECRET',
  'MP_TOKEN_ENCRYPTION_SECRET_PREVIOUS',
  'CUSTOMER_JWT_SECRET',
  'INVITE_TOKEN_SECRET',
  'MCP_OAUTH_SECRET',
  'CLOUDFLARE_ZONE_ID',
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_FALLBACK_ORIGIN',
  'CLOUDFLARE_CNAME_TARGET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REDIRECT_URI',
  'SLOW_TIMING_THRESHOLD_MS',
];

console.log(
  `\n=== Validación de Entorno Lidini (modo: ${strict ? 'estricto / producción' : 'desarrollo'}) ===\n`
);

for (const key of CHECKED_KEYS) {
  const raw = process.env[key];
  const hasRaw = typeof raw === 'string' && raw.trim().length > 0;
  const resolved = result.env ? (result.env as Record<string, unknown>)[key] : undefined;
  let status: string;

  if (hasRaw) {
    status = SECRET_KEYS.has(key)
      ? `SET (secreto oculto, len=${raw!.trim().length})`
      : `SET (${raw!.trim()})`;
  } else if (resolved !== undefined) {
    status = `DEFAULT (${String(resolved)})`;
  } else {
    status = 'UNSET';
  }
  console.log(`- ${key}: ${status}`);
}

if (result.warnings.length > 0) {
  console.log('\nAdvertencias:');
  for (const w of result.warnings) {
    console.warn(`  ⚠️  ${w}`);
  }
}

if (result.errors.length > 0) {
  console.error('\nErrores:');
  for (const e of result.errors) {
    console.error(`  ❌ ${e}`);
  }
  console.error('\nResultado: INVÁLIDO\n');
  process.exit(1);
}

console.log('\nResultado: OK\n');
