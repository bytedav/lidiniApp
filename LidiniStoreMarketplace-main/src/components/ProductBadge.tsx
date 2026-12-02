import React from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

// Canonical insignias definition matching user specification & screenshot
export interface BadgeConfig {
  label: string;
  emoji: string;
  color?: string; // Optional accent or text color
}

export const KNOWN_BADGES: Record<string, BadgeConfig> = {
  nuevo: { label: 'Nuevo', emoji: '🆕' },
  'más vendido': { label: 'Más vendido', emoji: '🔥' },
  'mas vendido': { label: 'Más vendido', emoji: '🔥' },
  recomendado: { label: 'Recomendado', emoji: '⭐' },
  'edición limitada': { label: 'Edición limitada', emoji: '⏳' },
  'edicion limitada': { label: 'Edición limitada', emoji: '⏳' },
};

// Dynamic state badges generated from product availability/stock/promo flags
const SYSTEM_STATUS_BADGES: Record<string, BadgeConfig> = {
  oferta: { label: 'Oferta', emoji: '🏷️' },
  'sin stock': { label: 'Sin stock', emoji: '❌' },
  agotado: { label: 'Agotado', emoji: '❌' },
  'no disponible': { label: 'No disponible', emoji: '🚫' },
  'a consultar': { label: 'A consultar', emoji: '💬' },
  consultar: { label: 'A consultar', emoji: '💬' },
};

export function getBadgeInfo(rawText: string): BadgeConfig {
  const normalized = rawText.trim().toLowerCase();
  if (KNOWN_BADGES[normalized]) {
    return KNOWN_BADGES[normalized];
  }
  if (SYSTEM_STATUS_BADGES[normalized]) {
    return SYSTEM_STATUS_BADGES[normalized];
  }

  // Check for partial matches
  for (const [key, config] of Object.entries(KNOWN_BADGES)) {
    if (normalized.includes(key)) {
      return { ...config, label: config.label };
    }
  }
  for (const [key, config] of Object.entries(SYSTEM_STATUS_BADGES)) {
    if (normalized.includes(key)) {
      return { ...config, label: rawText.trim() };
    }
  }

  return { label: rawText.trim(), emoji: '🏷️' };
}

interface ProductBadgeProps {
  badge: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const ProductBadge: React.FC<ProductBadgeProps> = React.memo(({
  badge,
  size = 'sm',
  className = '',
}) => {
  const { label, emoji } = getBadgeInfo(badge);

  const sizeStyles = {
    xs: 'h-auto px-2 py-0.5 text-[12px] gap-1',
    sm: 'h-auto px-2.5 py-0.5 text-[13px] gap-1.5',
    md: 'h-auto px-3 py-1 text-xs gap-1.5',
  };

  const isPromoBadge =
    label.toLowerCase().includes('oferta') ||
    label.toLowerCase().includes('promo') ||
    label.includes('%');

  const colorStyles = isPromoBadge
    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-400/90 shadow-xs font-bold'
    : 'bg-white/95 dark:bg-[#2a2a2a]/95 text-slate-800 dark:text-neutral-100 border-slate-200 dark:border-neutral-700 font-semibold';

  return (
    <Badge
      variant={isPromoBadge ? 'default' : 'outline'}
      className={cn(
        'rounded-full shadow-xs select-none backdrop-blur-xs transition-colors',
        sizeStyles[size],
        colorStyles,
        className
      )}
    >
      <span className="shrink-0 text-sm leading-none">{emoji}</span>
      <span className="tracking-tight">{label}</span>
    </Badge>
  );
});
