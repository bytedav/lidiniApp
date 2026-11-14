import { supabase } from '../utils/supabase';
import { primeClientAccessToken } from './storeService';

/**
 * Manejo centralizado de los enlaces de los correos de Supabase Auth
 * (confirmar registro, recuperar contraseña, invitación, cambio de correo, magic link).
 *
 * Cada flujo vuelve a una ruta propia (/auth/...), porque con PKCE el enlace trae solo `?code=`
 * y no indica de qué tipo de correo viene. La ruta es lo que identifica el flujo.
 *
 * Este módulo debe importarse ANTES de que el cliente de Supabase limpie la URL:
 * la captura de parámetros se hace al evaluarse el módulo (síncrono).
 */

export type AuthFlow = 'signup' | 'recovery' | 'invite' | 'email_change' | 'magiclink' | 'unknown';

export const AUTH_REDIRECT_PATHS = {
  signup: '/auth/confirm',
  recovery: '/auth/recovery',
  invite: '/auth/invite',
  email_change: '/auth/email-change',
} as const;

/** URL absoluta a la que Supabase debe redirigir tras el enlace del correo. */
export const authRedirectUrl = (flow: keyof typeof AUTH_REDIRECT_PATHS): string =>
  `${typeof window !== 'undefined' ? window.location.origin : ''}${AUTH_REDIRECT_PATHS[flow]}`;

export interface AuthRedirectOutcome {
  flow: AuthFlow;
  /** false = el enlace falló (vencido, ya usado, otro navegador...). */
  ok: boolean;
  /** Hay sesión activa tras procesar el enlace. */
  hasSession: boolean;
  /** El usuario debe definir una contraseña (recuperación o invitación). */
  needsPassword: boolean;
  /** Texto para mostrar al usuario. */
  message?: string;
}

interface CapturedRedirect {
  isAuthRedirect: boolean;
  flow: AuthFlow;
  code: string;
  tokenHash: string;
  type: string;
  error: string;
  errorCode: string;
  errorDescription: string;
}

const FLOW_BY_PATH: Record<string, AuthFlow> = {
  '/auth/confirm': 'signup',
  '/auth/recovery': 'recovery',
  '/auth/invite': 'invite',
  '/auth/email-change': 'email_change',
};

const FLOW_BY_TYPE: Record<string, AuthFlow> = {
  signup: 'signup',
  email: 'signup',
  recovery: 'recovery',
  invite: 'invite',
  email_change: 'email_change',
  magiclink: 'magiclink',
};

function capture(): CapturedRedirect {
  const empty: CapturedRedirect = {
    isAuthRedirect: false, flow: 'unknown', code: '', tokenHash: '', type: '',
    error: '', errorCode: '', errorDescription: '',
  };
  if (typeof window === 'undefined') return empty;

  const path = (window.location.pathname.replace(/\/+$/, '') || '/').toLowerCase();
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const get = (k: string) => query.get(k) || hash.get(k) || '';

  const code = get('code');
  const tokenHash = get('token_hash');
  const type = get('type');
  const error = get('error');
  const errorCode = get('error_code');
  const errorDescription = get('error_description');
  const hasHashToken = hash.has('access_token');

  const flowFromPath = FLOW_BY_PATH[path];
  const isAuthPath = path.startsWith('/auth/');
  const isAuthRedirect = isAuthPath || Boolean(code || tokenHash || hasHashToken || error);
  if (!isAuthRedirect) return empty;

  return {
    isAuthRedirect,
    flow: FLOW_BY_TYPE[type] || flowFromPath || 'unknown',
    code, tokenHash, type, error, errorCode, errorDescription,
  };
}

const captured: CapturedRedirect = capture();

export const isAuthRedirect = (): boolean => captured.isAuthRedirect;

const EXPIRED_MSG = 'El enlace venció o ya fue usado. Solicita uno nuevo.';

function friendlyError(c: CapturedRedirect, fallback?: string): string {
  const raw = `${c.errorCode} ${c.errorDescription || fallback || ''}`.toLowerCase();
  if (raw.includes('expired') || raw.includes('invalid') || raw.includes('access_denied') || c.error === 'access_denied') {
    return EXPIRED_MSG;
  }
  const desc = (c.errorDescription || fallback || '').replace(/\+/g, ' ').trim();
  return desc || 'No se pudo procesar el enlace del correo. Solicita uno nuevo.';
}

function cleanUrl(): void {
  try {
    window.history.replaceState(null, '', '/');
  } catch { /* noop */ }
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

let pending: Promise<AuthRedirectOutcome | null> | null = null;

/**
 * Procesa el enlace del correo (si la URL actual es uno). Devuelve null si la URL no es una redirección de Auth.
 * Es idempotente: varias llamadas comparten el mismo resultado.
 */
export function processAuthRedirect(): Promise<AuthRedirectOutcome | null> {
  if (!captured.isAuthRedirect) return Promise.resolve(null);
  if (pending) return pending;

  pending = (async (): Promise<AuthRedirectOutcome> => {
    const c = captured;
    const flow = c.flow;
    const needsPasswordFlow = flow === 'recovery' || flow === 'invite';

    // 1) El servidor de Auth ya devolvió un error (enlace vencido, usado, etc.)
    if (c.error || c.errorCode) {
      cleanUrl();
      // En signup/cambio de correo, "ya usado" suele significar que ya quedó confirmado.
      const alreadyUsed = (c.errorCode || '').includes('expired') && (flow === 'signup' || flow === 'email_change');
      return {
        flow, ok: false, hasSession: false, needsPassword: false,
        message: alreadyUsed
          ? 'Este enlace ya no es válido. Si ya confirmaste tu correo, inicia sesión; si no, solicita uno nuevo.'
          : friendlyError(c),
      };
    }

    // 2) Plantilla con token_hash: se verifica directamente (funciona aunque se abra en otro navegador)
    if (c.tokenHash && c.type) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: c.tokenHash, type: c.type as any });
      if (error) {
        cleanUrl();
        return { flow, ok: false, hasSession: false, needsPassword: false, message: friendlyError(c, error.message) };
      }
    }

    // 3) PKCE (?code=) o hash: el cliente de Supabase lo intercambia solo al iniciar; getSession espera a ese proceso.
    const res = await withTimeout(supabase.auth.getSession(), 10000);
    const session = res?.data?.session || null;
    cleanUrl();

    if (session) {
      primeClientAccessToken(session.access_token, session.expires_at, session.refresh_token);
      return { flow, ok: true, hasSession: true, needsPassword: needsPasswordFlow };
    }

    // Sin sesión: normalmente el enlace se abrió en otro navegador/dispositivo (falta el verificador PKCE)
    if (flow === 'signup') {
      return {
        flow, ok: true, hasSession: false, needsPassword: false,
        message: '¡Correo confirmado! Inicia sesión para continuar.',
      };
    }
    if (flow === 'email_change') {
      return {
        flow, ok: true, hasSession: false, needsPassword: false,
        message: 'Correo actualizado. Inicia sesión con tu nuevo correo.',
      };
    }
    return {
      flow, ok: false, hasSession: false, needsPassword: false,
      message: needsPasswordFlow
        ? 'Abre el enlace en el mismo navegador y dispositivo donde lo solicitaste, o solicita uno nuevo.'
        : EXPIRED_MSG,
    };
  })();

  return pending;
}
