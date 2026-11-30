import React from 'react';
import {
  IoCheckmarkCircleOutline,
  IoCloudUploadOutline,
  IoEllipsisVerticalOutline,
  IoOpenOutline,
  IoStorefrontOutline,
} from '../../components/Icons';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Spinner } from '../../components/ui/spinner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { ConfiguracionSubTab, StoreSettings } from '../../types';
import { usePrimaryStoreLink } from '../../services/domainService';
import { resolveStorePermissions } from '../../utils/rolePermissions';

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
  hideMobileStickyPublish?: boolean;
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
  hideMobileStickyPublish = false,
  extraMenuItems = [],
}) => {
  const perms = resolveStorePermissions(settings);
  const canEdit = perms.canEditStoreSettings;
  const primaryStoreLink = usePrimaryStoreLink(settings.username);

  const renderStatusBadge = () => {
    if (saveStatus === 'saving') {
      return (
        <Badge
          variant="secondary"
          className="inline-flex items-center gap-1.5 px-3 py-1 min-h-[1.875rem] md:min-h-[2.125rem] rounded-full bg-slate-100 text-slate-600 text-xs font-medium border-transparent"
        >
          <Spinner className="size-3 text-[#164e43]" />
          <span>Guardando...</span>
        </Badge>
      );
    }
    if (saveStatus === 'saved-now') {
      return (
        <Badge
          variant="outline"
          className="inline-flex items-center gap-1.5 px-3 py-1 min-h-[1.875rem] md:min-h-[2.125rem] rounded-full bg-[#ecfdf5] text-[#15803d] border-[#bbf7d0]/80 text-xs font-medium"
        >
          <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
          <span>Guardado ahora</span>
        </Badge>
      );
    }
    if (saveStatus === 'unsaved') {
      return (
        <Badge
          variant="outline"
          className="inline-flex items-center gap-1.5 px-3 py-1 min-h-[1.875rem] md:min-h-[2.125rem] rounded-full bg-amber-50 text-amber-800 border-amber-200 text-xs font-medium"
        >
          <span>Cambios pendientes</span>
        </Badge>
      );
    }
    return (
      <Badge
        variant="secondary"
        className="inline-flex items-center px-3 py-1 min-h-[1.875rem] md:min-h-[2.125rem] rounded-full bg-slate-100 text-slate-500 text-xs font-medium border-transparent"
      >
        Al día
      </Badge>
    );
  };

  const renderOptionsMenu = (trigger: React.ReactNode) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-xl p-1.5 text-sm md:text-[0.8125rem]">
        {settings.username && (
          <DropdownMenuItem asChild className="rounded-lg px-2.5 py-2.5 md:py-2 min-h-11 md:min-h-0 cursor-pointer">
            <a
              href={primaryStoreLink.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between w-full text-slate-700"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <IoStorefrontOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                <span className="truncate">Ver tienda</span>
              </span>
              <IoOpenOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </a>
          </DropdownMenuItem>
        )}

        {onNavigateSubTab && (
          <>
            {settings.username && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="px-2.5 py-1 text-xs md:text-[0.6875rem] font-semibold uppercase tracking-wider text-slate-400">
              Ajustes de tienda
            </DropdownMenuLabel>
            {(
              [
                ['informacion-general', 'Mi negocio'],
                ['envios-plazos', 'Envíos y plazos'],
                ['metodos-pago', 'Métodos de pago'],
                ['cuenta', 'Cuenta y acceso'],
              ] as Array<[ConfiguracionSubTab, string]>
            ).map(([tabId, label]) => (
              <DropdownMenuItem
                key={tabId}
                onSelect={() => onNavigateSubTab(tabId)}
                className="rounded-lg px-2.5 py-2.5 md:py-2 min-h-11 md:min-h-0 text-sm md:text-[0.8125rem] text-slate-700 cursor-pointer"
              >
                {label}
              </DropdownMenuItem>
            ))}
          </>
        )}

        {canEdit && extraMenuItems.length > 0 && (
          <>
            <DropdownMenuSeparator />
            {extraMenuItems.map((item, idx) => (
              <DropdownMenuItem
                key={idx}
                onSelect={() => item.onClick()}
                className={`rounded-lg px-2.5 py-2.5 md:py-2 min-h-11 md:min-h-0 text-sm md:text-[0.8125rem] cursor-pointer ${
                  item.danger ? 'text-rose-600 focus:text-rose-600 focus:bg-rose-50' : 'text-slate-700'
                }`}
              >
                {item.label}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <>
      <div className="md:sticky md:top-10 z-20 bg-background md:py-1.5 md:border-b md:border-slate-200/80 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-1.5 md:gap-3">
        <div className="min-w-0">
          {/* Meta row on mobile (< md) */}
          <div className="md:hidden flex flex-wrap items-center gap-1.5 mb-1">
            <p className="text-xs text-slate-400">
              Última publicación: {formatPublishedLabel(lastPublishedAt)}
            </p>
            {renderStatusBadge()}
          </div>

          <div className="flex items-start justify-between gap-2">
            <h1 className="text-[1.375rem] md:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
              {title}
            </h1>

            {renderOptionsMenu(
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Más opciones de configuración"
                className="md:hidden h-11 w-11 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 shrink-0"
              >
                <IoEllipsisVerticalOutline className="w-5 h-5" />
              </Button>
            )}
          </div>

          <p className="mt-1 text-sm md:text-[0.8125rem] text-slate-500 leading-snug">
            {subtitle}
          </p>
        </div>

        {/* Desktop actions (>= md) */}
        <div className="hidden md:flex flex-col items-start lg:items-end gap-1 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto">
            {canEdit ? (
              <>
                {renderStatusBadge()}

                <Button
                  type="button"
                  onClick={() => void onPublish()}
                  disabled={saveStatus === 'saving'}
                  className={`px-3.5 py-1.5 min-h-[2.125rem] rounded-xl text-[0.78125rem] font-semibold gap-1.5 ${
                    hasPendingChanges || saveStatus === 'saved-now'
                      ? 'bg-[#164e43] hover:bg-[#123e35] text-white shadow-xs'
                      : 'bg-[#164e43] hover:bg-[#123e35] text-white opacity-85 hover:opacity-100'
                  }`}
                >
                  <IoCloudUploadOutline className="w-3.5 h-3.5 shrink-0" />
                  <span>Publicar</span>
                </Button>
              </>
            ) : (
              <Badge
                variant="outline"
                className="inline-flex items-center px-2.5 py-0.5 min-h-7 rounded-full bg-amber-50 text-amber-800 border-amber-200 text-[0.71875rem] font-medium"
              >
                Solo lectura · Rol Usuario
              </Badge>
            )}

            {renderOptionsMenu(
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Más opciones de configuración"
                className="h-11 w-11 md:h-8 md:w-8 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              >
                <IoEllipsisVerticalOutline className="w-4 h-4" />
              </Button>
            )}
          </div>

          <p className="text-[0.6875rem] text-slate-400 lg:text-right">
            Última publicación: {formatPublishedLabel(lastPublishedAt)}
          </p>
        </div>
      </div>

      {!canEdit && (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
          Tienes rol <strong>Usuario</strong>. Puedes revisar esta configuración en modo solo lectura; solo propietarios o administradores pueden editar o publicar cambios.
        </div>
      )}

      {/* Mobile Sticky Bottom Publish Bar (< md) */}
      {canEdit && !hideMobileStickyPublish && (
        <div className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-200/80 px-3 py-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
          <Button
            type="button"
            onClick={() => void onPublish()}
            disabled={saveStatus === 'saving'}
            className={`w-full h-12 rounded-xl text-sm font-semibold gap-1.5 ${
              hasPendingChanges || saveStatus === 'saved-now'
                ? 'bg-[#164e43] hover:bg-[#123e35] text-white shadow-xs'
                : 'bg-[#164e43]/85 hover:bg-[#164e43] text-white'
            }`}
          >
            <IoCloudUploadOutline className="w-4 h-4 shrink-0" />
            <span>Publicar</span>
          </Button>
        </div>
      )}
    </>
  );
};
