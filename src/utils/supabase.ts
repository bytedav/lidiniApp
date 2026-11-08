import { createBrowserClient } from '@supabase/ssr';

const supabaseUrl = 
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
  (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_URL) ||
  'https://placeholder.supabase.co';

const supabaseKey = 
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
  (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
  'placeholder-key';

const isBrowserHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';

export const supabase = createBrowserClient(supabaseUrl, supabaseKey, {
  cookieOptions: {
    sameSite: isBrowserHttps ? 'none' : 'lax',
    secure: isBrowserHttps,
  },
});

