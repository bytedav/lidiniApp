import React, { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  IoAddOutline,
  IoCheckmarkOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoLogOutOutline,
  IoRefreshOutline,
  IoSearchOutline,
  IoShieldCheckmarkOutline,
} from '../components/Icons';
import { AuthFramedStage } from '../components/AuthFramedStage';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Spinner } from '../components/ui/spinner';
import type { AccessibleBusinessSummary, StoreCreationQuota } from '../types';

interface BusinessesViewProps {
  businesses: AccessibleBusinessSummary[];
  userEmail?: string;
  isAdmin?: boolean;
  isLoading?: boolean;
  loadError?: string | null;
  storeCreationQuota?: StoreCreationQuota | null;
  onSelectBusiness: (slug: string) => Promise<boolean> | boolean | void;
  onRespondInvitation?: (memberId: string, action: 'accept' | 'reject') => Promise<boolean | void> | void;
  onCreateBusiness: () => void;
  onRetryLoad?: () => Promise<void> | void;
  onOpenAdmin?: () => void;
  onLogout: () => Promise<void> | void;
}

const getAccessRoleBadge = (biz: AccessibleBusinessSummary) => {
  const role = biz.accessRole || (biz.accessType === 'member' ? 'Usuario' : 'Propietario');
  if (role === 'Propietario') {
    return (
      <Badge
        variant="primary"
        appearance="light"
        size="xs"
        className="rounded-full bg-[#ecfdf5] text-[#164e43] border border-emerald-200/80 font-semibold"
      >
        Propietario
      </Badge>
    );
  }
  if (role === 'Admin') {
    return (
      <Badge
        variant="secondary"
        size="xs"
        className="rounded-full bg-slate-100 text-slate-700 border border-slate-200/80 font-semibold"
      >
        Admin
      </Badge>
    );
  }
  return (
    <Badge
      variant="secondary"
      size="xs"
      className="rounded-full bg-slate-100 text-slate-600 border border-slate-200/80 font-medium"
    >
      Usuario
    </Badge>
  );
};

export const BusinessesView: React.FC<BusinessesViewProps> = ({
  businesses,
  userEmail = '',
  isAdmin = false,
  isLoading = false,
  loadError = null,
  storeCreationQuota = null,
  onSelectBusiness,
  onRespondInvitation,
  onCreateBusiness,
  onRetryLoad,
  onOpenAdmin,
  onLogout,
}) => {
  const [selectingSlug, setSelectingSlug] = useState<string | null>(null);
  const [respondingMemberId, setRespondingMemberId] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pendingInvites = useMemo(
    () => businesses.filter((b) => b.membershipStatus === 'pending' && Boolean(b.memberId)),
    [businesses]
  );

  const activeBusinesses = useMemo(
    () => businesses.filter((b) => b.membershipStatus !== 'pending'),
    [businesses]
  );

  const filteredBusinesses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeBusinesses;
    return activeBusinesses.filter(
      (b) =>
        b.businessName.toLowerCase().includes(q) ||
        b.username.toLowerCase().includes(q) ||
        (b.category || '').toLowerCase().includes(q)
    );
  }, [activeBusinesses, searchQuery]);

  const businessesScrollRef = useRef<HTMLDivElement | null>(null);
  const shouldVirtualizeBusinesses = filteredBusinesses.length > 10;
  const businessesVirtualizer = useVirtualizer({
    count: shouldVirtualizeBusinesses ? filteredBusinesses.length : 0,
    getScrollElement: () => businessesScrollRef.current,
    estimateSize: () => 62,
    gap: 8,
    overscan: 5,
    getItemKey: (idx) => filteredBusinesses[idx]?.id || filteredBusinesses[idx]?.username || idx,
  });
  const businessVirtualItems = shouldVirtualizeBusinesses
    ? businessesVirtualizer.getVirtualItems()
    : [];

  const hasOwnedBusiness = useMemo(
    () =>
      businesses.some(
        (b) => b.accessType === 'owner' || b.accessRole === 'Propietario'
      ) || Boolean(storeCreationQuota && storeCreationQuota.ownedStoreCount > 0),
    [businesses, storeCreationQuota]
  );
  const canCreateOwnBusiness = storeCreationQuota
    ? storeCreationQuota.canCreateStore
    : !hasOwnedBusiness;

  const handleSelect = async (slug: string) => {
    if (selectingSlug || isLoggingOut || respondingMemberId) return;
    setErrorMessage(null);
    setSelectingSlug(slug);
    try {
      const ok = await onSelectBusiness(slug);
      if (ok === false) {
        setErrorMessage('No se pudo cargar este negocio. Inténtalo nuevamente.');
        setSelectingSlug(null);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error al abrir el negocio.');
      setSelectingSlug(null);
    }
  };

  const handleInvitationAction = async (memberId: string, action: 'accept' | 'reject') => {
    if (!onRespondInvitation || selectingSlug || isLoggingOut || respondingMemberId) return;
    setErrorMessage(null);
    setRespondingMemberId(memberId);
    try {
      const ok = await onRespondInvitation(memberId, action);
      if (ok === false) {
        setErrorMessage('No se pudo responder a la invitación. Inténtalo nuevamente.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error al responder a la invitación.');
    } finally {
      setRespondingMemberId(null);
    }
  };

  const handleLogoutClick = async () => {
    if (isLoggingOut || selectingSlug || respondingMemberId) return;
    setIsLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleRetryClick = async () => {
    if (!onRetryLoad || isRetrying || isLoading || isLoggingOut) return;
    setErrorMessage(null);
    setIsRetrying(true);
    try {
      await onRetryLoad();
    } finally {
      setIsRetrying(false);
    }
  };

  const topRightLogout = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isLoggingOut || Boolean(selectingSlug) || Boolean(respondingMemberId)}
      onClick={handleLogoutClick}
      className="h-11 md:h-8 px-3.5 md:px-3 rounded-xl md:rounded-lg border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium shadow-none gap-1.5 select-none active:scale-[0.98]"
    >
      <IoLogOutOutline className="w-4 h-4 md:w-3.5 md:h-3.5 text-slate-500" />
      <span>{isLoggingOut ? 'Saliendo...' : 'Cerrar sesión'}</span>
    </Button>
  );

  return (
    <AuthFramedStage topRightAction={topRightLogout}>
      <Card className="w-full max-w-[27.5rem] bg-white rounded-2xl border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.45)] p-5 gap-0">
        <div>
          <h1 className="text-[1.375rem] md:text-2xl font-bold tracking-tight text-slate-900 leading-[1.2]">
            Selecciona una cuenta
          </h1>
        </div>

        {errorMessage && (
          <Alert
            variant="destructive"
            className="mt-3 p-3 bg-rose-50 border-rose-200 text-rose-700 rounded-xl"
          >
            <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] font-medium text-rose-700">
              {errorMessage}
            </AlertDescription>
          </Alert>
        )}

        {pendingInvites.length > 0 && onRespondInvitation && (
          <div className="mt-3 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Invitaciones pendientes ({pendingInvites.length})
            </div>
            <div className="space-y-2">
              {pendingInvites.map((inv) => {
                const displayName = inv.businessName?.trim() || inv.username;
                const initial = displayName.charAt(0).toUpperCase() || 'N';
                const isBusy = respondingMemberId === inv.memberId;
                return (
                  <div
                    key={inv.memberId || inv.id || inv.username}
                    className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-9 h-9 md:w-8 md:h-8 rounded-full shrink-0 overflow-hidden flex items-center justify-center bg-[#164e43] text-white font-bold text-xs">
                        {inv.logoUrl ? (
                          <img
                            src={inv.logoUrl}
                            alt={displayName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span>{initial}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm md:text-[0.8125rem] font-semibold text-slate-900 truncate">
                            {displayName}
                          </span>
                          {getAccessRoleBadge(inv)}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          /{inv.username}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="xs"
                        disabled={Boolean(respondingMemberId) || Boolean(selectingSlug) || isLoggingOut}
                        onClick={() => inv.memberId && void handleInvitationAction(inv.memberId, 'accept')}
                        className="flex-1 sm:flex-initial h-11 md:h-7 px-3 md:px-2.5 rounded-xl md:rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold gap-1 select-none active:scale-[0.98]"
                      >
                        {isBusy ? (
                          <Spinner className="w-3.5 h-3.5" />
                        ) : (
                          <IoCheckmarkOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                        )}
                        <span>Aceptar</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={Boolean(respondingMemberId) || Boolean(selectingSlug) || isLoggingOut}
                        onClick={() => inv.memberId && void handleInvitationAction(inv.memberId, 'reject')}
                        className="h-11 w-11 md:w-auto md:h-7 px-2.5 md:px-2 rounded-xl md:rounded-lg border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 text-xs select-none active:scale-[0.98]"
                        title="Rechazar invitación"
                      >
                        <IoCloseOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                        <span className="sr-only sm:not-sr-only">Rechazar</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeBusinesses.length > 5 && (
          <div className="relative mt-4">
            <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar negocio..."
              className="h-11 md:h-9 pl-9 pr-3 rounded-xl border-slate-200 bg-slate-50/70 focus-visible:bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm shadow-none"
            />
          </div>
        )}

        {filteredBusinesses.length > 0 ? (
          <div ref={businessesScrollRef} className="mt-3.5 max-h-[21.25rem] overflow-y-auto pr-0.5">
            {shouldVirtualizeBusinesses && businessVirtualItems.length > 0 ? (
              <div
                style={{
                  height: `${businessesVirtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {businessVirtualItems.map((vi) => {
                  const biz = filteredBusinesses[vi.index];
                  if (!biz) return null;
                  const displayName = biz.businessName?.trim() || biz.username;
                  const initial = displayName.charAt(0).toUpperCase() || 'N';
                  const isSelected = selectingSlug === biz.username;

                  return (
                    <div
                      key={biz.id || biz.username}
                      data-index={vi.index}
                      ref={businessesVirtualizer.measureElement}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${vi.start}px)`,
                      }}
                    >
                      <button
                        type="button"
                        disabled={Boolean(selectingSlug) || Boolean(respondingMemberId) || isLoggingOut}
                        onClick={() => handleSelect(biz.username)}
                        className="w-full min-h-[3.75rem] md:min-h-0 flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-slate-200/90 bg-white hover:border-[#164e43]/45 hover:bg-slate-50/80 transition-all text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25 cursor-pointer disabled:opacity-65 disabled:cursor-wait select-none active:scale-[0.98]"
                      >
                        <div className="w-9 h-9 rounded-full shrink-0 overflow-hidden flex items-center justify-center bg-[#ecfdf5] text-[#164e43] font-bold text-sm border border-[#164e43]/15">
                          {biz.logoUrl ? (
                            <img
                              src={biz.logoUrl}
                              alt={displayName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>{initial}</span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {displayName}
                            </span>
                            {getAccessRoleBadge(biz)}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            <span>/{biz.username}</span>
                            {biz.category ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{biz.category}</span>
                              </>
                            ) : null}
                            {biz.isDisabled ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="text-amber-700 font-medium">Pausada</span>
                              </>
                            ) : null}
                          </div>
                        </div>

                        <span className="shrink-0 text-slate-400 group-hover:text-[#164e43] transition-colors">
                          {isSelected ? (
                            <Spinner className="w-4 h-4 text-[#164e43]" />
                          ) : (
                            <IoChevronForwardOutline className="w-4 h-4" />
                          )}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredBusinesses.map((biz) => {
                  const displayName = biz.businessName?.trim() || biz.username;
                  const initial = displayName.charAt(0).toUpperCase() || 'N';
                  const isSelected = selectingSlug === biz.username;

                  return (
                    <button
                      key={biz.id || biz.username}
                      type="button"
                      disabled={Boolean(selectingSlug) || Boolean(respondingMemberId) || isLoggingOut}
                      onClick={() => handleSelect(biz.username)}
                      className="w-full min-h-[3.75rem] md:min-h-0 flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-slate-200/90 bg-white hover:border-[#164e43]/45 hover:bg-slate-50/80 transition-all text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25 cursor-pointer disabled:opacity-65 disabled:cursor-wait select-none active:scale-[0.98]"
                    >
                      <div className="w-9 h-9 rounded-full shrink-0 overflow-hidden flex items-center justify-center bg-[#ecfdf5] text-[#164e43] font-bold text-sm border border-[#164e43]/15">
                        {biz.logoUrl ? (
                          <img
                            src={biz.logoUrl}
                            alt={displayName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span>{initial}</span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {displayName}
                          </span>
                          {getAccessRoleBadge(biz)}
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          <span>/{biz.username}</span>
                          {biz.category ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{biz.category}</span>
                            </>
                          ) : null}
                          {biz.isDisabled ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-amber-700 font-medium">Pausada</span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <span className="shrink-0 text-slate-400 group-hover:text-[#164e43] transition-colors">
                        {isSelected ? (
                          <Spinner className="w-4 h-4 text-[#164e43]" />
                        ) : (
                          <IoChevronForwardOutline className="w-4 h-4" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeBusinesses.length === 0 && (isLoading || isRetrying) ? (
          <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-5 text-center flex flex-col items-center gap-2">
            <Spinner className="w-5 h-5 text-[#164e43]" />
            <p className="text-sm md:text-[0.84375rem] font-medium text-slate-600">
              Cargando tus negocios...
            </p>
          </div>
        ) : activeBusinesses.length === 0 && loadError ? (
          <div className="mt-3.5 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3 py-4 text-center space-y-2.5">
            <p className="text-sm md:text-[0.84375rem] font-medium text-slate-700">
              {loadError}
            </p>
            {onRetryLoad && (
              <Button
                type="button"
                onClick={() => void handleRetryClick()}
                disabled={isRetrying || isLoggingOut}
                className="h-11 md:h-9 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold shadow-none gap-1.5 select-none active:scale-[0.98]"
              >
                <IoRefreshOutline className="w-4 h-4" />
                <span>Reintentar</span>
              </Button>
            )}
          </div>
        ) : (
          <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-4 text-center space-y-2.5">
            <p className="text-sm md:text-[0.84375rem] font-medium text-slate-700">
              {activeBusinesses.length === 0
                ? 'Aún no tienes un negocio activo en esta cuenta.'
                : 'No encontramos negocios que coincidan con tu búsqueda.'}
            </p>
            {activeBusinesses.length === 0 && canCreateOwnBusiness && (
              <Button
                type="button"
                onClick={onCreateBusiness}
                className="h-11 md:h-9 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold shadow-none select-none active:scale-[0.98]"
              >
                Crear mi primer negocio
              </Button>
            )}
          </div>
        )}

        {isAdmin && onOpenAdmin && (
          <button
            type="button"
            disabled={Boolean(selectingSlug) || Boolean(respondingMemberId) || isLoggingOut}
            onClick={onOpenAdmin}
            className="mt-2.5 w-full min-h-[3.5rem] md:min-h-0 flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200/80 bg-slate-50/60 hover:border-[#164e43]/40 hover:bg-slate-50 transition-all text-left group cursor-pointer disabled:opacity-60 select-none active:scale-[0.98]"
          >
            <div className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center bg-slate-900 text-white">
              <IoShieldCheckmarkOutline className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm md:text-[0.84375rem] font-semibold text-slate-900 truncate">
                Panel de Administración
              </div>
              <div className="text-xs text-slate-500 truncate">
                Gestión global de la plataforma
              </div>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 group-hover:text-[#164e43] shrink-0" />
          </button>
        )}

        <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400 truncate">
            {userEmail || 'Sesión activa'}
          </span>
          {canCreateOwnBusiness && !loadError && !(activeBusinesses.length === 0 && (isLoading || isRetrying)) && (
            <Button
              type="button"
              variant="link"
              disabled={Boolean(selectingSlug) || Boolean(respondingMemberId) || isLoggingOut}
              onClick={onCreateBusiness}
              title="Crear mi negocio"
              className="relative h-11 md:h-auto px-2 md:p-0 text-sm md:text-[0.78125rem] font-semibold text-[#164e43] hover:text-[#123e35] shrink-0 gap-1 select-none"
            >
              <IoAddOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
              <span>Crear negocio</span>
            </Button>
          )}
        </div>
      </Card>
    </AuthFramedStage>
  );
};

