import { NewsBadge } from '../types';

export const DEFAULT_NEWS_BADGES: NewsBadge[] = [
  'NUEVO',
  'MEJORA',
  'ACTUALIZACION',
  'AVISO',
  'IMPORTANTE',
  'MANTENIMIENTO',
  'PROMO',
];

export const NEWS_BADGE_CONFIG: Record<
  string,
  { label: string; bg: string; text: string; border: string; desc: string }
> = {
  NUEVO: {
    label: 'NUEVO',
    bg: 'bg-emerald-100',
    text: 'text-emerald-800',
    border: 'border-emerald-200',
    desc: 'Nuevas funciones o lanzamientos',
  },
  MEJORA: {
    label: 'MEJORA',
    bg: 'bg-sky-100',
    text: 'text-sky-800',
    border: 'border-sky-200',
    desc: 'Optimizaciones y correcciones',
  },
  ACTUALIZACION: {
    label: 'ACTUALIZACIÓN',
    bg: 'bg-indigo-100',
    text: 'text-indigo-800',
    border: 'border-indigo-200',
    desc: 'Cambios en la plataforma',
  },
  AVISO: {
    label: 'AVISO',
    bg: 'bg-purple-100',
    text: 'text-purple-800',
    border: 'border-purple-200',
    desc: 'Comunicados informativos',
  },
  IMPORTANTE: {
    label: 'IMPORTANTE',
    bg: 'bg-amber-100',
    text: 'text-amber-800',
    border: 'border-amber-200',
    desc: 'Atención requerida',
  },
  MANTENIMIENTO: {
    label: 'MANTENIMIENTO',
    bg: 'bg-rose-100',
    text: 'text-rose-800',
    border: 'border-rose-200',
    desc: 'Ventanas de servicio técnico',
  },
  PROMO: {
    label: 'PROMO',
    bg: 'bg-fuchsia-100',
    text: 'text-fuchsia-800',
    border: 'border-fuchsia-200',
    desc: 'Ofertas y promociones especiales',
  },
};

export interface SaasRechargeTier {
  amount: number;
  bonus: number;
  label: string;
  isPopular?: boolean;
}

export interface SaasConfig {
  id: string;
  welcomeBonusPEN: number;
  yapeHolderName: string;
  yapePhone: string;
  yapeEnabled: boolean;
  bankName: string;
  bankAccountTitle: string;
  bankAccountNumber: string;
  bankCci: string;
  bankCurrencyLabel: string;
  transferEnabled: boolean;
  rechargeTiers: SaasRechargeTier[];
  customTier50Bonus: number;
  customTier100Pct: number;
  supportWhatsapp: string;
  updatedAt?: string;
}

let saasConfigClientCache: { data: SaasConfig; expiresAt: number } | null = null;
let saasConfigInFlight: Promise<SaasConfig | null> | null = null;

export function clearSaasConfigCache(): void {
  saasConfigClientCache = null;
}

export async function fetchSaasConfig(forceFresh: boolean = false): Promise<SaasConfig | null> {
  if (!forceFresh && saasConfigClientCache && saasConfigClientCache.expiresAt > Date.now()) {
    return saasConfigClientCache.data;
  }
  if (!forceFresh && saasConfigInFlight) {
    return saasConfigInFlight;
  }

  const run = (async () => {
    try {
      const res = await fetch(forceFresh ? '/api/saas/config?fresh=1' : '/api/saas/config', {
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && json.config) {
          saasConfigClientCache = { data: json.config, expiresAt: Date.now() + 20_000 };
          return json.config;
        }
      }
    } catch (err) {
      console.warn('Error fetching /api/saas/config:', err);
    }
    return saasConfigClientCache?.data || null;
  })();

  if (!forceFresh) saasConfigInFlight = run;
  try {
    return await run;
  } finally {
    if (saasConfigInFlight === run) saasConfigInFlight = null;
  }
}

let publicPlansClientCache: { data: any[]; expiresAt: number } | null = null;
let publicPlansInFlight: Promise<any[]> | null = null;

export function clearPublicPlansCache(): void {
  publicPlansClientCache = null;
}

export async function fetchPublicPlans(forceFresh: boolean = false): Promise<any[]> {
  if (!forceFresh && publicPlansClientCache && publicPlansClientCache.expiresAt > Date.now()) {
    return publicPlansClientCache.data;
  }
  if (!forceFresh && publicPlansInFlight) {
    return publicPlansInFlight;
  }

  const run = (async () => {
    try {
      const res = await fetch(forceFresh ? '/api/plans?fresh=1' : '/api/plans', {
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (Array.isArray(json?.plans)) {
          publicPlansClientCache = { data: json.plans, expiresAt: Date.now() + 20_000 };
          return json.plans;
        }
      }
    } catch (err) {
      console.warn('Error fetching /api/plans:', err);
    }
    return publicPlansClientCache?.data || [];
  })();

  if (!forceFresh) publicPlansInFlight = run;
  try {
    return await run;
  } finally {
    if (publicPlansInFlight === run) publicPlansInFlight = null;
  }
}

export interface PublicBlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverImageUrl?: string | null;
  category: string;
  tags: string[];
  authorName: string;
  isPublished: boolean;
  publishedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface PublicTutorialItem {
  id: string;
  title: string;
  description: string;
  category: string;
  videoUrl: string;
  thumbnailUrl?: string | null;
  durationLabel?: string | null;
  level: string;
  sortOrder: number;
  isPublished: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export async function fetchPublicBlogPosts(forceFresh: boolean = false): Promise<PublicBlogPost[]> {
  try {
    const res = await fetch(forceFresh ? '/api/blog?fresh=1' : '/api/blog', {
      credentials: 'include',
      ...(forceFresh ? { cache: 'no-store' as const } : {}),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.success && Array.isArray(json.posts)) {
        return json.posts;
      }
    }
  } catch (err) {
    console.warn('Error fetching /api/blog:', err);
  }
  return [];
}

export async function fetchPublicBlogPostBySlug(slug: string): Promise<PublicBlogPost | null> {
  try {
    const res = await fetch(`/api/blog/${encodeURIComponent(slug)}`, {
      credentials: 'include',
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.success && json.post) {
        return json.post;
      }
    }
  } catch (err) {
    console.warn('Error fetching /api/blog/:slug:', err);
  }
  return null;
}

export async function fetchPublicTutorials(forceFresh: boolean = false): Promise<PublicTutorialItem[]> {
  try {
    const res = await fetch(forceFresh ? '/api/tutorials?fresh=1' : '/api/tutorials', {
      credentials: 'include',
      ...(forceFresh ? { cache: 'no-store' as const } : {}),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.success && Array.isArray(json.tutorials)) {
        return json.tutorials;
      }
    }
  } catch (err) {
    console.warn('Error fetching /api/tutorials:', err);
  }
  return [];
}

