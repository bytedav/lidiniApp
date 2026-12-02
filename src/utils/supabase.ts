import { createBrowserClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
  (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_URL) ||
  'https://placeholder.supabase.co';

const supabaseKey =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
  (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
  'placeholder-key';

const isBrowserHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
const MIRROR_STORAGE_KEY = 'sb-cookie-mirror';

const memoryCookieMirror = new Map<string, string>();

function readMirrorSnapshot(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage?.getItem(MIRROR_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string>;
    }
  } catch {}
  return {};
}

function writeMirrorSnapshot(): void {
  if (typeof window === 'undefined') return;
  try {
    if (memoryCookieMirror.size === 0) {
      window.sessionStorage?.removeItem(MIRROR_STORAGE_KEY);
    } else {
      window.sessionStorage?.setItem(
        MIRROR_STORAGE_KEY,
        JSON.stringify(Object.fromEntries(memoryCookieMirror.entries()))
      );
    }
  } catch {}
}

export function clearSupabaseCookieMirror(): void {
  memoryCookieMirror.clear();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage?.removeItem(MIRROR_STORAGE_KEY);
    } catch {}
  }
}

function readDocumentCookies(): Map<string, string> {
  const result = new Map<string, string>();
  if (typeof document === 'undefined' || !document.cookie) return result;
  for (const part of document.cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const rawName = part.slice(0, eq).trim();
    const rawVal = part.slice(eq + 1).trim();
    if (!rawName) continue;
    try {
      result.set(decodeURIComponent(rawName), decodeURIComponent(rawVal));
    } catch {
      result.set(rawName, rawVal);
    }
  }
  return result;
}

function serializeDocumentCookie(
  name: string,
  value: string,
  opts?: {
    path?: string;
    domain?: string;
    maxAge?: number;
    expires?: Date;
    sameSite?: string | boolean;
    secure?: boolean;
  }
): string {
  let str = `${encodeURIComponent(name)}=${encodeURIComponent(value)}`;
  const path = opts?.path || '/';
  str += `; Path=${path}`;
  if (opts?.domain) str += `; Domain=${opts.domain}`;
  if (typeof opts?.maxAge === 'number') str += `; Max-Age=${Math.floor(opts.maxAge)}`;
  if (opts?.expires instanceof Date && !Number.isNaN(opts.expires.getTime())) {
    str += `; Expires=${opts.expires.toUTCString()}`;
  }
  const sameSite =
    typeof opts?.sameSite === 'string'
      ? opts.sameSite
      : isBrowserHttps
        ? 'None'
        : 'Lax';
  if (sameSite) {
    str += `; SameSite=${sameSite.charAt(0).toUpperCase()}${sameSite.slice(1)}`;
  }
  if (opts?.secure ?? isBrowserHttps) {
    str += '; Secure';
  }
  return str;
}

export function createEphemeralOAuthSupabaseClient() {
  const mem = new Map<string, string>();
  return createClient(supabaseUrl, supabaseKey, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: false,
      persistSession: true,
      autoRefreshToken: false,
      storageKey: 'lidini-customer-oauth-ephemeral',
      storage: {
        getItem: (key) => mem.get(key) ?? null,
        setItem: (key, value) => {
          mem.set(key, value);
        },
        removeItem: (key) => {
          mem.delete(key);
        },
      },
    },
  });
}

export const supabase = createBrowserClient(supabaseUrl, supabaseKey, {
  cookieOptions: {
    sameSite: isBrowserHttps ? 'none' : 'lax',
    secure: isBrowserHttps,
  },
  cookies: {
    getAll() {
      const merged = new Map<string, string>();
      const snapshot = readMirrorSnapshot();
      for (const [k, v] of Object.entries(snapshot)) {
        if (!memoryCookieMirror.has(k)) {
          memoryCookieMirror.set(k, v);
        }
      }
      for (const [k, v] of memoryCookieMirror.entries()) {
        merged.set(k, v);
      }
      for (const [k, v] of readDocumentCookies().entries()) {
        merged.set(k, v);
      }
      return Array.from(merged.entries()).map(([name, value]) => ({ name, value }));
    },
    setAll(cookiesToSet) {
      let mirrorDirty = false;
      for (const { name, value, options } of cookiesToSet) {
        const isExpired =
          value === '' ||
          options?.maxAge === 0 ||
          (options?.expires instanceof Date && options.expires.getTime() <= Date.now());
        if (isExpired) {
          memoryCookieMirror.delete(name);
        } else {
          memoryCookieMirror.set(name, value);
        }
        mirrorDirty = true;
        if (typeof document !== 'undefined') {
          try {
            document.cookie = serializeDocumentCookie(name, value, {
              ...options,
              sameSite: isBrowserHttps ? 'none' : 'lax',
              secure: isBrowserHttps,
            });
          } catch {}
        }
      }
      if (mirrorDirty) {
        writeMirrorSnapshot();
      }
    },
  },
});
