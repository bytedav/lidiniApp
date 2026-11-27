export type CanonicalPlanKey = 'gratuito' | 'inicial' | 'comercial' | 'premium';

export interface CanonicalPlanMeta {
  key: CanonicalPlanKey;
  name: 'PLAN GRATUITO' | 'PLAN INICIAL' | 'PLAN COMERCIAL' | 'PLAN PREMIUM';
  badgeBg: string;
  badgeText: string;
  badgeClass: string;
  hex: string;
  dotClass: string;
}

export const CANONICAL_PLAN_META: Record<CanonicalPlanKey, CanonicalPlanMeta> = {
  gratuito: {
    key: 'gratuito',
    name: 'PLAN GRATUITO',
    badgeBg: 'bg-emerald-100',
    badgeText: 'text-emerald-800',
    badgeClass: 'bg-emerald-100 text-emerald-800',
    hex: '#6ee7b7',
    dotClass: 'bg-emerald-200 border border-emerald-400',
  },
  inicial: {
    key: 'inicial',
    name: 'PLAN INICIAL',
    badgeBg: 'bg-[#86efac]',
    badgeText: 'text-slate-800',
    badgeClass: 'bg-[#86efac] text-slate-800',
    hex: '#86efac',
    dotClass: 'bg-[#86efac]',
  },
  comercial: {
    key: 'comercial',
    name: 'PLAN COMERCIAL',
    badgeBg: 'bg-[#ff7b72]',
    badgeText: 'text-white',
    badgeClass: 'bg-[#ff7b72] text-white',
    hex: '#ff7b72',
    dotClass: 'bg-[#ff7b72]',
  },
  premium: {
    key: 'premium',
    name: 'PLAN PREMIUM',
    badgeBg: 'bg-[#a855f7]',
    badgeText: 'text-white',
    badgeClass: 'bg-[#a855f7] text-white',
    hex: '#a855f7',
    dotClass: 'bg-[#a855f7]',
  },
};

export function resolvePlanKey(rawPlan?: string | null): CanonicalPlanKey {
  const clean = String(rawPlan || '').trim().toLowerCase();
  if (clean.includes('premium')) return 'premium';
  if (clean.includes('comercial')) return 'comercial';
  if (clean.includes('inicial')) return 'inicial';
  return 'gratuito';
}

export function getCanonicalPlanMeta(rawPlan?: string | null): CanonicalPlanMeta {
  return CANONICAL_PLAN_META[resolvePlanKey(rawPlan)];
}
