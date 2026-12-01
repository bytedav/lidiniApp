export interface CookiePreferences {
  essential: true;
  functional: boolean;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
}

export const COOKIE_PREFERENCES_KEY = 'lidini_cookie_prefs';
export const COOKIE_PREFS_CHANGED_EVENT = 'lidini:cookie-prefs-changed';

export const DEFAULT_COOKIE_PREFERENCES: CookiePreferences = {
  essential: true,
  functional: true,
  analytics: true,
  marketing: false,
  updatedAt: '',
};

function parseCookiePreferences(raw: string | null | undefined): CookiePreferences | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      essential: true,
      functional:
        typeof parsed.functional === 'boolean'
          ? parsed.functional
          : DEFAULT_COOKIE_PREFERENCES.functional,
      analytics:
        typeof parsed.analytics === 'boolean'
          ? parsed.analytics
          : DEFAULT_COOKIE_PREFERENCES.analytics,
      marketing:
        typeof parsed.marketing === 'boolean'
          ? parsed.marketing
          : DEFAULT_COOKIE_PREFERENCES.marketing,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
}

function readCookieValue(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const encoded = trimmed.slice(prefix.length);
      try {
        return decodeURIComponent(encoded);
      } catch {
        return encoded;
      }
    }
  }
  return null;
}

export function loadCookiePreferences(): CookiePreferences {
  const fromCookie = parseCookiePreferences(readCookieValue(COOKIE_PREFERENCES_KEY));
  if (fromCookie) return fromCookie;

  if (typeof window !== 'undefined') {
    try {
      const fromStorage = parseCookiePreferences(
        window.localStorage.getItem(COOKIE_PREFERENCES_KEY)
      );
      if (fromStorage) return fromStorage;
    } catch {
      // Ignore storage access errors
    }
  }

  return { ...DEFAULT_COOKIE_PREFERENCES };
}

export function saveCookiePreferences(
  prefs: Pick<CookiePreferences, 'functional' | 'analytics' | 'marketing'>
): CookiePreferences {
  const saved: CookiePreferences = {
    essential: true,
    functional: Boolean(prefs.functional),
    analytics: Boolean(prefs.analytics),
    marketing: Boolean(prefs.marketing),
    updatedAt: new Date().toISOString(),
  };

  const serialized = JSON.stringify(saved);

  if (typeof document !== 'undefined') {
    try {
      const secureFlag =
        typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${COOKIE_PREFERENCES_KEY}=${encodeURIComponent(serialized)}; path=/; max-age=31536000; SameSite=Lax${secureFlag}`;
    } catch {
      // Ignore cookie write errors
    }
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(COOKIE_PREFERENCES_KEY, serialized);
    } catch {
      // Ignore storage write errors
    }
    window.dispatchEvent(new CustomEvent(COOKIE_PREFS_CHANGED_EVENT, { detail: saved }));
  }

  return saved;
}
