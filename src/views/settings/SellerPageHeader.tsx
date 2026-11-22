import React, { useRef, useState } from 'react';
import { AnchoredPopover } from '../../components/AnchoredPopover';
import {
  IoCalendarOutline,
  IoCheckmarkCircleOutline,
  IoCloudUploadOutline,
  IoEllipsisVerticalOutline,
  IoOpenOutline,
  IoSparklesOutline,
  IoCloseOutline,
  IoCheckmarkOutline,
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
  productsCount?: number;
  onNavigateSubTab?: (tab: ConfiguracionSubTab) => void;
  hideWebinar?: boolean;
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
  productsCount = 0,
  onNavigateSubTab,
  hideWebinar = false,
  extraMenuItems = [],
}) => {
  const [menuSource, setMenuSource] = useState<'desktop' | 'mobile' | null>(null);
  const [webinarModalOpen, setWebinarModalOpen] = useState(false);
  const [webinarBooked, setWebinarBooked] = useState(false);
  const [scoreModalOpen, setScoreModalOpen] = useState(false);
  const menuAnchorRef = useRef<HTMLButtonElement>(null);
  const mobileMenuAnchorRef = useRef<HTMLButtonElement>(null);
  const menuOpen = menuSource !== null;
  const activeMenuAnchorRef = menuSource === 'mobile' ? mobileMenuAnchorRef : menuAnchorRef;

  const readinessChecks = [
    {
      id: 'name',
      label: 'Nombre e identidad de la tienda',
      points: 20,
      done: Boolean((settings.businessName || '').trim()),
      targetTab: 'informacion-general' as ConfiguracionSubTab,
    },
    {
      id: 'desc',
      label: 'Descripción clara del negocio y público objetivo',
      points: 20,
      done: Boolean((settings.description || '').trim().length >= 15 && (settings.targetAudience || '').trim()),
      targetTab: 'informacion-general' as ConfiguracionSubTab,
    },
    {
      id: 'zones',
      label: 'Al menos una zona y opción de envío activa',
      points: 25,
      done: Boolean(
        (settings.shippingZones || []).some(
          (z) => z.isActive && z.deliveryTypes.length > 0 && z.regions.length > 0
        )
      ),
      targetTab: 'envios-plazos' as ConfiguracionSubTab,
    },
    {
      id: 'payments',
      label: 'Métodos de pago configurados',
      points: 20,
      done: Boolean(
        settings.paymentConfig?.onlinePaymentEnabled ||
          settings.paymentConfig?.mercadoPagoConnected ||
          (settings.paymentConfig?.manualMethods || []).some((m) => m.isActive)
      ),
      targetTab: 'metodos-pago' as ConfiguracionSubTab,
    },
    {
      id: 'catalog',
      label: 'Catálogo con productos publicados',
      points: 15,
      done: productsCount > 0,
      targetTab: 'informacion-general' as ConfiguracionSubTab,
    },
  ];

  const totalScore = readinessChecks.reduce((acc, item) => acc + (item.done ? item.points : 0), 0);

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

          {/* Mobile pills (< md) */}
          <div className="md:hidden flex flex-wrap items-center gap-2 mt-2.5">
            {!hideWebinar && (
              <button
                type="button"
                onClick={() => setWebinarModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#164e43] border border-[#bbf7d0]/80 text-[12.5px] font-medium transition-colors cursor-pointer"
              >
                <IoCalendarOutline className="w-4 h-4 shrink-0" />
                <span>Webinar en vivo</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setScoreModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-[#18181b] hover:bg-[#27272a] text-white text-[12.5px] font-semibold transition-colors cursor-pointer"
            >
              <IoSparklesOutline className="w-4 h-4 shrink-0" />
              <span>Descubre tu puntaje</span>
            </button>
          </div>

          <p className="mt-2.5 md:mt-1 text-[13px] sm:text-[13.5px] text-slate-500 leading-snug">
            {subtitle}
          </p>
        </div>

        {/* Desktop actions (>= md) */}
        <div className="hidden md:flex flex-col items-start lg:items-end gap-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            {!hideWebinar && (
              <button
                type="button"
                onClick={() => setWebinarModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#164e43] border border-[#bbf7d0]/80 text-[12.5px] sm:text-[13px] font-medium transition-colors cursor-pointer"
              >
                <IoCalendarOutline className="w-4 h-4 shrink-0" />
                <span>Webinar en vivo</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setScoreModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl bg-[#18181b] hover:bg-[#27272a] text-white text-[12.5px] sm:text-[13px] font-semibold transition-colors cursor-pointer"
            >
              <IoSparklesOutline className="w-4 h-4 shrink-0" />
              <span>Descubre tu puntaje</span>
            </button>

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

      {/* Modal Webinar en vivo */}
      {webinarModalOpen && (
        <div
          className="fixed inset-0 z-[160] bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setWebinarModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-semibold">
                  <IoCalendarOutline className="w-3.5 h-3.5" />
                  Sesión guiada en vivo
                </span>
                <h3 className="mt-2 text-lg font-bold text-slate-900">
                  Webinar en vivo con Maya
                </h3>
                <p className="mt-1 text-[13px] text-slate-500">
                  Aprende a configurar las zonas de envío, reglas de pago y respuestas comerciales de Maya en 20 minutos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWebinarModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5 text-[13px] text-slate-700">
              <div className="flex justify-between">
                <span className="text-slate-500">Horario:</span>
                <span className="font-semibold text-slate-900">Martes y Jueves · 5:00 pm (PE)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Modalidad:</span>
                <span className="font-semibold text-slate-900">Demostración + Q&amp;A en vivo</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setWebinarModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-[13px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => setWebinarBooked(true)}
                className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                {webinarBooked ? (
                  <>
                    <IoCheckmarkOutline className="w-4 h-4" />
                    <span>Cupo reservado</span>
                  </>
                ) : (
                  <span>Reservar mi lugar</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Descubre tu puntaje */}
      {scoreModalOpen && (
        <div
          className="fixed inset-0 z-[160] bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setScoreModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-semibold">
                  <IoSparklesOutline className="w-3.5 h-3.5" />
                  Diagnóstico de Maya
                </span>
                <h3 className="mt-2 text-lg font-bold text-slate-900">
                  Puntaje de configuración
                </h3>
                <p className="mt-0.5 text-[13px] text-slate-500">
                  Evaluado con los datos reales guardados en tu tienda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScoreModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] p-4 flex items-center justify-between">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-wider text-[#164e43]">
                  Nivel actual
                </p>
                <p className="text-2xl font-bold text-[#164e43] mt-0.5">{totalScore} / 100 pts</p>
              </div>
              <div className="w-14 h-14 rounded-full bg-white border-2 border-[#164e43] flex items-center justify-center text-sm font-bold text-[#164e43]">
                {totalScore}%
              </div>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {readinessChecks.map((check) => (
                <div
                  key={check.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-slate-200/80 bg-white text-[13px]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                        check.done
                          ? 'bg-[#164e43] text-white'
                          : 'bg-slate-100 text-slate-400 border border-slate-200'
                      }`}
                    >
                      {check.done ? <IoCheckmarkOutline className="w-3.5 h-3.5" /> : <span className="text-[10px]">•</span>}
                    </span>
                    <span className={check.done ? 'text-slate-800 font-medium' : 'text-slate-600'}>
                      {check.label}
                    </span>
                  </div>
                  {!check.done && onNavigateSubTab ? (
                    <button
                      type="button"
                      onClick={() => {
                        setScoreModalOpen(false);
                        onNavigateSubTab(check.targetTab);
                      }}
                      className="text-[12px] font-semibold text-[#164e43] hover:underline shrink-0 cursor-pointer"
                    >
                      Completar
                    </button>
                  ) : (
                    <span className="text-[11.5px] font-semibold text-slate-400 shrink-0">
                      +{check.points}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
