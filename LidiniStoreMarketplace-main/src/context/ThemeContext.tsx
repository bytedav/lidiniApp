import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';

interface ThemeContextType {
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  setDarkMode: (val: boolean) => void;
  primaryColor: string;
  setPrimaryColor: (color: string) => void;
  brandStyles: {
    primaryBg: { backgroundColor: string };
    primaryText: { color: string };
    primaryBorder: { borderColor: string };
  };
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function hexToRgb(hex: string): string {
  let c = hex.replace('#', '');
  if (c.length === 3) {
    c = c.split('').map((x) => x + x).join('');
  }
  const num = parseInt(c, 16);
  if (isNaN(num)) return '30, 81, 68';
  return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
}

const THEME_STORAGE_PREFIX = 'lidini_theme_v1:';

function readCachedTheme(slug?: string): { isDarkMode?: boolean; primaryColor?: string } | null {
  if (typeof window === 'undefined' || !slug) return null;
  try {
    const raw = window.localStorage.getItem(`${THEME_STORAGE_PREFIX}${slug.toLowerCase()}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export const ThemeProvider: React.FC<{
  storeSlug?: string;
  hostKey?: string;
  initialDarkMode?: boolean;
  initialPrimaryColor?: string;
  hasLiveStore?: boolean;
  children: React.ReactNode;
}> = ({
  storeSlug,
  hostKey,
  initialDarkMode = false,
  initialPrimaryColor = '#1e5144',
  hasLiveStore = false,
  children,
}) => {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (hasLiveStore) return Boolean(initialDarkMode);
    const cached = readCachedTheme(storeSlug);
    return typeof cached?.isDarkMode === 'boolean' ? cached.isDarkMode : Boolean(initialDarkMode);
  });
  const [primaryColor, setPrimaryColor] = useState<string>(() => {
    if (hasLiveStore && initialPrimaryColor) return initialPrimaryColor;
    const cached = readCachedTheme(storeSlug);
    return cached?.primaryColor || initialPrimaryColor || '#1e5144';
  });

  // Sync when switching storeSlug before live store finishes loading, or when store loads
  useEffect(() => {
    if (hasLiveStore) {
      setIsDarkMode(Boolean(initialDarkMode));
      if (initialPrimaryColor) {
        setPrimaryColor(initialPrimaryColor);
      }
      return;
    }
    const cached = readCachedTheme(storeSlug);
    if (cached) {
      if (typeof cached.isDarkMode === 'boolean') {
        setIsDarkMode(cached.isDarkMode);
      }
      if (cached.primaryColor) {
        setPrimaryColor(cached.primaryColor);
      }
    }
  }, [hasLiveStore, storeSlug, initialDarkMode, initialPrimaryColor]);

  // Persist store theme for instant zero-flash reloads
  useEffect(() => {
    if (!hasLiveStore || (!storeSlug && !hostKey)) return;
    const payload = JSON.stringify({
      isDarkMode: Boolean(initialDarkMode),
      primaryColor: initialPrimaryColor || '#1e5144',
    });
    try {
      if (storeSlug) {
        window.localStorage.setItem(
          `${THEME_STORAGE_PREFIX}${storeSlug.toLowerCase()}`,
          payload
        );
      }
      if (hostKey) {
        window.localStorage.setItem(
          `${THEME_STORAGE_PREFIX}host:${hostKey.toLowerCase()}`,
          payload
        );
      }
    } catch {
      // ignore
    }
  }, [hasLiveStore, storeSlug, hostKey, initialDarkMode, initialPrimaryColor]);

  // Sync HTML document class for Tailwind dark mode
  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Inject primary color into CSS root variables
  useEffect(() => {
    const root = document.documentElement;
    const color = primaryColor || '#1e5144';
    const rgb = hexToRgb(color);
    root.style.setProperty('--brand-primary', color);
    root.style.setProperty('--brand-primary-rgb', rgb);
  }, [primaryColor]);

  const toggleDarkMode = useCallback(() => setIsDarkMode((prev) => !prev), []);

  const brandStyles = useMemo(() => {
    const color = primaryColor || '#1e5144';
    return {
      primaryBg: { backgroundColor: color },
      primaryText: { color: color },
      primaryBorder: { borderColor: color },
    };
  }, [primaryColor]);

  const contextValue = useMemo<ThemeContextType>(
    () => ({
      isDarkMode,
      toggleDarkMode,
      setDarkMode: setIsDarkMode,
      primaryColor,
      setPrimaryColor,
      brandStyles,
    }),
    [isDarkMode, toggleDarkMode, primaryColor, brandStyles]
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
