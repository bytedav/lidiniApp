import React from 'react';
import { LidiniBrandHeader } from '../../components/AuthFramedStage';

export const ONBOARDING_COUNTRY_CODES = [
  { code: '+51', label: 'PE Perú', short: 'PE', country: 'Perú', currency: 'PEN' },
  { code: '+52', label: 'MX México', short: 'MX', country: 'México', currency: 'MXN' },
  { code: '+57', label: 'CO Colombia', short: 'CO', country: 'Colombia', currency: 'COP' },
  { code: '+56', label: 'CL Chile', short: 'CL', country: 'Chile', currency: 'CLP' },
  { code: '+54', label: 'AR Argentina', short: 'AR', country: 'Argentina', currency: 'ARS' },
  { code: '+593', label: 'EC Ecuador', short: 'EC', country: 'Ecuador', currency: 'USD' },
  { code: '+591', label: 'BO Bolivia', short: 'BO', country: 'Bolivia', currency: 'BOB' },
  { code: '+598', label: 'UY Uruguay', short: 'UY', country: 'Uruguay', currency: 'UYU' },
  { code: '+595', label: 'PY Paraguay', short: 'PY', country: 'Paraguay', currency: 'PYG' },
  { code: '+58', label: 'VE Venezuela', short: 'VE', country: 'Venezuela', currency: 'VES' },
  { code: '+507', label: 'PA Panamá', short: 'PA', country: 'Panamá', currency: 'PAB' },
  { code: '+506', label: 'CR Costa Rica', short: 'CR', country: 'Costa Rica', currency: 'CRC' },
  { code: '+502', label: 'GT Guatemala', short: 'GT', country: 'Guatemala', currency: 'GTQ' },
  { code: '+55', label: 'BR Brasil', short: 'BR', country: 'Brasil', currency: 'BRL' },
] as const;

export const OnboardingLocaleBadge: React.FC = () => (
  <div
    aria-label="Idioma Español"
    className="inline-flex items-center gap-1.5 h-9 md:h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 font-medium select-none whitespace-nowrap shrink-0"
  >
    <span className="text-xs md:text-[0.6875rem] font-bold text-slate-500">ES</span>
    <span>Español</span>
  </div>
);

export const OnboardingCleanStage: React.FC<{
  children: React.ReactNode;
  hideHeader?: boolean;
  topRightAction?: React.ReactNode;
}> = ({ children, hideHeader = false, topRightAction }) => (
  <main className="min-h-dvh flex-1 bg-[#faf9f7] flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
    {!hideHeader && (
      <LidiniBrandHeader topRightAction={topRightAction || <OnboardingLocaleBadge />} />
    )}
    <div className="flex-1 flex flex-col items-center justify-center px-3 py-4 sm:px-4 sm:py-6">
      {children}
    </div>
  </main>
);
