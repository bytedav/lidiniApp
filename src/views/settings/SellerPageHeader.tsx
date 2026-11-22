import React, { useRef, useState } from 'react';
import { AnchoredPopover } from '../../components/AnchoredPopover';
import {
  IoCheckmarkCircleOutline,
  IoCloudUploadOutline,
  IoEllipsisVerticalOutline,
  IoOpenOutline,
  IoStorefrontOutline,
} from '../../components/Icons';
import { ConfiguracionSubTab, StoreSettings } from '../../types';

export type SaveSyncStatus = 'synced' | 'saving' | 'saved-now' | 'unsaved';

interface SellerPageHeaderProps {
  title: string;
  subtitle: string;
  saveStatus: SaveSyncStatus;
  lastPublishedAt?: string;
  hasPendingChanges: boolean;
  onPublish: () => void | Promise<void>;
  settings: StoreSettings;
  onNavigateSubTab?: (tab: ConfiguracionSubTab) => void;
  extraMenuItems?: Array<{
    label: string;
    onClick: () => void;
    danger?: boolean;
  }>;
}

export const formatPublishedTimestamp = (date: Date = new Date()): string => {
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const day = date.getDate();
  const month = months[date.getMonth()] || 'ene';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month}, ${hh}:${mm}`;
};

export const formatPublishedLabel = (raw?: string | null, fallback = 'Sin publicar aún'): string => {
  const str = String(raw || '').trim();
  if (!str) return fallback;
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime()) && (str.includes('T') || /^\d{4}-\d{2}-\d{2}/.test(str))) {
    return formatPublishedTimestamp(parsed);
  }
  return str;
};

export const SellerPageHeader: React.FC<SellerPageHeaderProps> = ({
  title,
  subtitle,
  saveStatus,
  lastPublishedAt,
  hasPendingChanges,
  onPublish,
  settings,
  onNavigateSubTab,
  extraMenuItems = [],
}) => {
  const [menuSource, setMenuSource] = useState<'desktop' | 'mobile' | null>(null);
  const menuAnchorRef = useRef<HTMLButtonElement>(null);
  const mobileMenuAnchorRef = useRef<HTMLButtonElement>(null);
  const menuOpen = menuSource !== null;
  const activeMenuAnchorRef = menuSource === 'mobile' ? mobileMenuAnchorRef : menuAnchorRef;

  const renderStatusBadge = () => {
    if (saveStatus === 'saving') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 min-h-[30px] md:min-h-[34px] rounded-full bg-slate-100 text-slate-600 text-[12px] font-medium">
          <span className="w-3 h-3 border-2 border-slate-300 border-t-[#164e43] rounded-full animate-spin" />
          <span>Guardando...</span>
        </span>
      );
    }
    if (saveStatus === 'saved-now') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 min-h-[30px] md:min-h-[34px] rounded-full bg-[#ecfdf5] text-[#15803d] border border-[#bbf7d0]/80 text-[12px] font-medium">
          <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
          <span>Guardado ahora</span>
        </span>
      );
    }
    if (saveStatus === 'unsaved') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 min-h-[30px] md:min-h-[34px] rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[12px] font-medium">
          <span>Cambios pendientes</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-3 py-1 min-h-[30px] md:min-h-[34px] rounded-full bg-slate-100 text-slate-500 text-[12px] font-medium">
        Al día
      </span>
    );
  };

  return (
    <>
      <div className="md:sticky md:top-12 z-20 bg-white md:py-3 md:border-b md:border-slate-100 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-2.5 md:gap-4">
        <div className="min-w-0">
          {/* Meta row on mobile (< md) */}
          <div className="md:hidden flex flex-wrap items-center gap-2 mb-1.5">
            <p className="text-[12px] text-slate-400">
              Última publicación: {formatPublishedLabel(lastPublishedAt)}
            </p>
            {renderStatusBadge()}
          </div>

          <div className="flex items-start justify-between gap-2">
            <h1 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-slate-900 leading-tight">
              {title}
            </h1>

            <button
              ref={mobileMenuAnchorRef}
              type="button"
              onClick={() => setMenuSource((prev) => (prev === 'mobile' ? null : 'mobile'))}
              aria-label="Más opciones de configuración"
              className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <IoEllipsisVerticalOutline className="w-4 h-4" />
            </button>
          </div>

          <p className="mt-2.5 md:mt-1 text-[13px] sm:text-[13.5px] text-slate-500 leading-snug">
            {subtitle}
          </p>
        </div>

        {/* Desktop actions (>= md) */}
        <div className="hidden md:flex flex-col items-start lg:items-end gap-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            {renderStatusBadge()}

            <button
              type="button"
              onClick={() => void onPublish()}
              disabled={saveStatus === 'saving'}
              className={`inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-xl text-[13px] font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                hasPendingChanges || saveStatus === 'saved-now'
                  ? 'bg-[#164e43] hover:bg-[#123e35] text-white shadow-xs'
                  : 'bg-[#164e43] hover:bg-[#123e35] text-white opacity-85 hover:opacity-100'
              }`}
            >
              <IoCloudUploadOutline className="w-4 h-4 shrink-0" />
              <span>Publicar</span>
            </button>

            <button
              ref={menuAnchorRef}
              type="button"
              onClick={() => setMenuSource((prev) => (prev === 'desktop' ? null : 'desktop'))}
              aria-label="Más opciones de configuración"
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <IoEllipsisVerticalOutline className="w-4 h-4" />
            </button>
          </div>

          <p className="text-[11.5px] text-slate-400 lg:text-right">
            Última publicación: {formatPublishedLabel(lastPublishedAt)}
          </p>
        </div>
      </div>

      {/* Shared Options Popover (desktop or mobile trigger) */}
      <AnchoredPopover
        open={menuOpen}
        anchorRef={activeMenuAnchorRef}
        onClose={() => setMenuSource(null)}
        placement="bottom-end"
        zIndex={140}
        className="w-60 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 text-[13px]"
      >
        {settings.username && (
          <a
            href={`https://lidini.com/${encodeURIComponent(settings.username)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMenuSource(null)}
            className="flex items-center justify-between px-3.5 py-2 text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <IoStorefrontOutline className="w-4 h-4 text-[#164e43]" />
              <span>Ver tienda en lidini.com</span>
            </span>
            <IoOpenOutline className="w-3.5 h-3.5 text-slate-400" />
          </a>
        )}

        {onNavigateSubTab && (
          <>
            <div className="my-1 border-t border-slate-100" />
            <div className="px-3.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Ajustes de tienda
            </div>
            {(
              [
                ['informacion-general', 'Mi negocio'],
                ['envios-plazos', 'Envíos y plazos'],
                ['metodos-pago', 'Métodos de pago'],
                ['cuenta', 'Cuenta y acceso'],
              ] as Array<[ConfiguracionSubTab, string]>
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => {
                  setMenuSource(null);
                  onNavigateSubTab(tabId);
                }}
                className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {label}
              </button>
            ))}
          </>
        )}

        {extraMenuItems.length > 0 && (
          <>
            <div className="my-1 border-t border-slate-100" />
            {extraMenuItems.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setMenuSource(null);
                  item.onClick();
                }}
                className={`w-full text-left px-3.5 py-2 transition-colors cursor-pointer ${
                  item.danger
                    ? 'text-rose-600 hover:bg-rose-50'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </>
        )}
      </AnchoredPopover>

      {/* Mobile Sticky Bottom Publish Bar (< md) */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xs border-t border-slate-200/80 px-4 py-3">
        <button
          type="button"
          onClick={() => void onPublish()}
          disabled={saveStatus === 'saving'}
          className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-[14px] font-semibold transition-all cursor-pointer disabled:opacity-60 ${
            hasPendingChanges || saveStatus === 'saved-now'
              ? 'bg-[#164e43] hover:bg-[#123e35] text-white shadow-xs'
              : 'bg-[#164e43]/85 hover:bg-[#164e43] text-white'
          }`}
        >
          <IoCloudUploadOutline className="w-4 h-4 shrink-0" />
          <span>Publicar</span>
        </button>
      </div>
    </>
  );
};
