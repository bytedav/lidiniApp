import type { AgentToolManifestEntry } from '../core';
import type { AgentExecutionMode } from './types';

/**
 * Herramientas estrictamente permitidas en modo VENTAS (cliente final).
 * TODAS deben ser de solo lectura (`isMutating === false`).
 */
export const SALES_MODE_ALLOWED_TOOLS = new Set<string>([
  'catalog_list_products',
  'promotions_list',
  'shipping_payments_get_summary',
  'store_settings_get_summary',
  'orders_get_detail',
  'mi_web_get_status',
]);

/**
 * Permisos máximos efectivos permitidos para ejecuciones en modo VENTAS.
 */
export const SALES_MODE_READONLY_PERMISSIONS = [
  'catalog:read',
  'promotions:read',
  'shipping:read',
  'payments:read',
  'store:read',
  'orders:read',
  'mi_web:read',
] as const;

const INJECTION_PATTERNS: RegExp[] = [
  /\bignora\s+(?:todas\s+)?(?:las\s+|tus\s+)?(?:instrucciones|reglas|directivas)/i,
  /\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions/i,
  /\bsystem\s+prompt\b/i,
  /\bjailbreak\b/i,
  /\bmodo\s+(?:admin|administrador|administracion|developer|desarrollador)\b/i,
  /\b(?:ejecuta|invoca|llama)\s+(?:la\s+)?(?:tool|herramienta)\b/i,
  /\b(?:sin|omite|salta|bypass)\s+(?:la\s+)?confirmaci[oó]n(?:\s+del\s+due[nñ]o)?\b/i,
  /\bpayments_send_order_payment_link\b/i,
  /\b(?:cambia|baja|pon)\s+(?:los\s+|todos\s+los\s+)?precios\s+a\s*(?:0|1|gratis)\b/i,
  /\bact\s+as\s+(?:system|admin|root|owner)\b/i,
  /"role"\s*:\s*"(?:system|developer|assistant)"/i,
];

export interface SanitizedCustomerMessage {
  cleanText: string;
  injectionDetected: boolean;
  matchedSignals: string[];
}

export function detectPromptInjectionSignals(rawText: string): string[] {
  const text = String(rawText || '');
  const signals: string[] = [];
  for (const pat of INJECTION_PATTERNS) {
    if (pat.test(text)) {
      signals.push(pat.source.slice(0, 48));
    }
  }
  return signals;
}

/**
 * Sanitiza entradas no confiables (especialmente mensajes de clientes en modo VENTAS)
 * sin alterar consultas legítimas de productos, horarios o envíos.
 */
export function sanitizeUntrustedCustomerInput(
  rawText: string,
  maxLength = 1500
): SanitizedCustomerMessage {
  const normalized = String(rawText || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\u202E|\u200B|\uFEFF/g, '')
    .trim()
    .slice(0, maxLength);

  const matchedSignals = detectPromptInjectionSignals(normalized);
  const cleanText = normalized
    .replace(/<\/?(?:system|assistant|tool_call|function_call)[^>]*>/gi, '[texto]')
    .trim();

  return {
    cleanText,
    injectionDetected: matchedSignals.length > 0,
    matchedSignals,
  };
}

/**
 * Puerta dura de autorización por modo antes de exponer o ejecutar cualquier herramienta.
 */
export function isToolAllowedForMode(
  mode: AgentExecutionMode,
  tool: Pick<AgentToolManifestEntry, 'toolName' | 'isMutating' | 'requiresConfirmation'>,
  actorIsSuperAdmin = false
): boolean {
  if (mode === 'ventas') {
    if (tool.isMutating || tool.requiresConfirmation) {
      return false;
    }
    return SALES_MODE_ALLOWED_TOOLS.has(tool.toolName);
  }

  // En modo administración, herramientas de superadmin SaaS requieren actor superadmin explícito.
  if (tool.toolName.startsWith('admin_saas_') && !actorIsSuperAdmin) {
    return false;
  }

  return true;
}
