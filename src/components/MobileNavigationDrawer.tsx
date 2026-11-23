import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import {
  IoAddOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoDownloadOutline,
  IoEllipsisHorizontal,
  IoFlaskOutline,
  IoGiftOutline,
  IoHeadsetOutline,
  IoHelpBuoyOutline,
  IoKeyOutline,
  IoLogOutOutline,
  IoOpenOutline,
  IoSchoolOutline,
  IoSearchOutline,
  IoSettingsOutline,
  IoSparklesOutline,
  IoWalletOutline,
  MenuAsesoriasIcon,
  MenuOpinionIcon,
  MenuPromocionesIcon,
} from './Icons';
import { TeamModulesConfig } from '../types';
import { adminPathFromTab, isPlainLeftClick, pathFromState } from '../routing/dashboardRoutes';

export interface DrawerSubEntry {
  id: string;
  label: string;
  href?: string;
  icon?: React.ReactNode;
  badge?: number;
  badgeText?: string;
  comingSoon?: boolean;
  isActive?: boolean;
  rightDotColor?: string;
  onClick?: () => void;
  subItems?: DrawerSubEntry[];
}

export interface DrawerEntry {
  id: string;
  label: string;
  href?: string;
  icon: React.ReactNode;
  badge?: number;
  badgeText?: string;
  comingSoon?: boolean;
  isActive?: boolean;
  rightIcon?: React.ReactNode;
  onClick?: () => void;
  subItems?: DrawerSubEntry[];
}

export interface DrawerSearchItem {
  id: string;
  label: string;
  href?: string;
  group?: string;
  icon?: React.ReactNode;
  comingSoon?: boolean;
  badgeText?: string;
  onSelect: () => void;
}

export interface MobileNavigationDrawerProps {
  open: boolean;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
  logo: React.ReactNode;
  storeSlug?: string;
  balance: number;
  storeMenuGroups: {
    top: DrawerEntry[];
    equipo: DrawerEntry[];
    negocio: DrawerEntry[];
  };
  searchableItems: DrawerSearchItem[];
  expandedSubmenus: Record<string, boolean>;
  setExpandedSubmenus: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  effectiveTeamModules: TeamModulesConfig;
  onToggleTeamModule: (key: keyof TeamModulesConfig, nextVal: boolean, label?: string) => void;
  onNavigateTo: (tab: string, subTab?: string) => void;
  onOpenPlans?: () => void;
  onOpenHelp?: () => void;
  onOpenFeedback?: () => void;
  onOpenBalance?: () => void;
  onNavigateToAdmin?: () => void;
  onLogout: () => void;
  onComingSoon: (label: string) => void;
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  onInstallApp: () => Promise<boolean | void>;
}

const renderProntoBadge = (text = 'Pronto') => (
  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80 leading-none shrink-0">
    {text}
  </span>
);

export const MobileNavigationDrawer: React.FC<MobileNavigationDrawerProps> = ({
  open,
  onClose,
  returnFocusRef,
  logo,
  storeSlug,
  balance,
  storeMenuGroups,
  searchableItems,
  expandedSubmenus,
  setExpandedSubmenus,
  effectiveTeamModules,
  onToggleTeamModule,
  onNavigateTo,
  onOpenPlans,
  onOpenHelp,
  onOpenFeedback,
  onOpenBalance,
  onNavigateToAdmin,
  onLogout,
  onComingSoon,
  isInstalled,
  isInstallable,
  isIOS,
  onInstallApp,
}) => {
  const [shouldRender, setShouldRender] = useState(open);
  const [isVisible, setIsVisible] = useState(false);

  const [moreSubmenuOpen, setMoreSubmenuOpen] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [accountExpanded, setAccountExpanded] = useState(false);
  const [shortcutStepsOpen, setShortcutStepsOpen] = useState(false);

  // Touch swipe-left-to-close state
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number; time: number; locked: 'h' | 'v' | null } | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      setShouldRender(true);
      setDragOffset(0);
      setIsDragging(false);
      const raf = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setIsVisible(true));
      });
      return () => window.cancelAnimationFrame(raf);
    } else {
      setIsVisible(false);
      setDragOffset(0);
      setIsDragging(false);
      const timer = window.setTimeout(() => {
        setShouldRender(false);
        setMoreSubmenuOpen(false);
        setTeamModalOpen(false);
        setSearchOpen(false);
        setSearchQuery('');
        setAccountExpanded(false);
      }, 200);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  // Body scroll lock & focus management
  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        returnFocusRef?.current?.focus?.();
      }
      return;
    }
    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 60);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, returnFocusRef]);

  if (!shouldRender) return null;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), locked: null };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) && dx < 0) {
        start.locked = 'h';
        setIsDragging(true);
      } else {
        start.locked = 'v';
        return;
      }
    }

    if (start.locked === 'h') {
      setDragOffset(Math.min(0, dx));
    }
  };

  const handleTouchEnd = () => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.locked !== 'h') {
      setIsDragging(false);
      setDragOffset(0);
      return;
    }
    const elapsed = Math.max(1, Date.now() - start.time);
    const velocity = dragOffset / elapsed; // px/ms
    setIsDragging(false);
    if (dragOffset < -72 || velocity < -0.45) {
      setDragOffset(0);
      onClose();
    } else {
      setDragOffset(0);
    }
  };

  const renderDrawerEntry = (entry: DrawerEntry) => {
    const hasSubItems = Boolean(entry.subItems && entry.subItems.length > 0);
    const isSubOpen = hasSubItems && Boolean(expandedSubmenus[entry.id]);
    const entryInner = (
      <>
        <span
          className={`shrink-0 ${
            entry.isActive
              ? 'text-[#164e43]'
              : entry.comingSoon
                ? 'text-slate-400'
                : 'text-slate-500'
          }`}
        >
          {entry.icon}
        </span>
        <span className="truncate">{entry.label}</span>
      </>
    );

    const handleEntryClick = () => {
      if (entry.comingSoon) {
        onComingSoon(entry.label);
        return;
      }
      if (hasSubItems) {
        setExpandedSubmenus((prev) =>
          entry.onClick && !entry.isActive
            ? { [entry.id]: true }
            : prev[entry.id]
              ? {}
              : { [entry.id]: true }
        );
        if (entry.onClick) {
          entry.onClick();
          onClose();
        }
        return;
      }
      setExpandedSubmenus({});
      entry.onClick?.();
      onClose();
    };

    return (
      <div key={entry.id} className="space-y-0.5">
        <div
          className={`w-full flex items-center justify-between gap-2 rounded-xl transition-colors duration-150 ${
            entry.isActive
              ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
              : entry.comingSoon
                ? 'text-slate-400'
                : 'text-slate-800 hover:bg-slate-50 active:bg-slate-100 font-medium'
          }`}
        >
          {entry.href && !entry.comingSoon ? (
            <a
              href={entry.href}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                handleEntryClick();
              }}
              className="flex-1 flex items-center gap-3 px-3 py-2.5 min-h-[44px] text-sm text-left min-w-0 cursor-pointer"
            >
              {entryInner}
            </a>
          ) : (
            <button
              type="button"
              onClick={handleEntryClick}
              className="flex-1 flex items-center gap-3 px-3 py-2.5 min-h-[44px] text-sm text-left min-w-0 cursor-pointer"
            >
              {entryInner}
            </button>
          )}

          <button
            type="button"
            aria-label={hasSubItems ? `Expandir ${entry.label}` : entry.label}
            onClick={() => {
              if (entry.comingSoon) {
                onComingSoon(entry.label);
                return;
              }
              if (hasSubItems) {
                setExpandedSubmenus((prev) => (prev[entry.id] ? {} : { [entry.id]: true }));
              } else {
                setExpandedSubmenus({});
                entry.onClick?.();
                onClose();
              }
            }}
            className="pr-3 py-2.5 min-h-[44px] flex items-center gap-2 shrink-0 cursor-pointer"
          >
            {typeof entry.badge === 'number' && entry.badge > 0 && (
              <span className="px-2 py-0.5 text-[11px] font-bold bg-[#ecfdf5] text-[#164e43] rounded-full leading-none tabular-nums">
                {entry.badge}
              </span>
            )}
            {entry.badgeText && renderProntoBadge(entry.badgeText)}
            {entry.rightIcon}
            {hasSubItems &&
              (isSubOpen ? (
                <IoChevronDownOutline className="w-4 h-4 text-slate-400" />
              ) : (
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              ))}
          </button>
        </div>

        {isSubOpen && entry.subItems && (
          <div className="ml-5 pl-3 py-1 border-l border-slate-200 space-y-1">
            {entry.subItems.map((sub) => {
              const hasNested = Boolean(sub.subItems && sub.subItems.length > 0);
              const isNestedOpen = hasNested && Boolean(expandedSubmenus[sub.id]);
              const subCls = `w-full flex items-center justify-between gap-2 px-3 py-2 min-h-[40px] rounded-xl text-[13.5px] text-left cursor-pointer transition-colors ${
                sub.isActive
                  ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                  : sub.comingSoon
                    ? 'text-slate-400'
                    : 'text-slate-700 hover:bg-slate-50 active:bg-slate-100 font-medium'
              }`;
              const subInner = (
                <>
                  <span className="flex items-center gap-2.5 min-w-0">
                    {sub.icon && (
                      <span
                        className={`shrink-0 ${
                          sub.isActive ? 'text-[#164e43]' : 'text-slate-500'
                        }`}
                      >
                        {sub.icon}
                      </span>
                    )}
                    <span className="truncate">{sub.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {typeof sub.badge === 'number' && sub.badge > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-500 text-white rounded-full">
                        {sub.badge}
                      </span>
                    )}
                    {sub.badgeText && renderProntoBadge(sub.badgeText)}
                    {hasNested &&
                      (isNestedOpen ? (
                        <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400" />
                      ))}
                  </span>
                </>
              );

              return (
                <div key={sub.id} className="space-y-1">
                  {!hasNested && sub.href && !sub.comingSoon ? (
                    <a
                      href={sub.href}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        sub.onClick?.();
                        onClose();
                      }}
                      className={subCls}
                    >
                      {subInner}
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (hasNested) {
                          setExpandedSubmenus((prev) => ({
                            [entry.id]: true,
                            [sub.id]: !prev[sub.id],
                          }));
                          return;
                        }
                        if (sub.comingSoon || !sub.onClick) {
                          onComingSoon(sub.label);
                          return;
                        }
                        sub.onClick();
                        onClose();
                      }}
                      className={subCls}
                    >
                      {subInner}
                    </button>
                  )}

                  {isNestedOpen && sub.subItems && (
                    <div className="ml-4 pl-2.5 py-0.5 border-l border-slate-200 space-y-1">
                      {sub.subItems.map((nested) => {
                        const nestedCls = `w-full flex items-center justify-between gap-2 px-3 py-1.5 min-h-[38px] rounded-xl text-[13px] text-left cursor-pointer transition-colors ${
                          nested.isActive
                            ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                            : nested.comingSoon
                              ? 'text-slate-400'
                              : 'text-slate-700 hover:bg-slate-50 active:bg-slate-100 font-medium'
                        }`;
                        const nestedInner = (
                          <>
                            <span className="truncate">{nested.label}</span>
                            {nested.badgeText && renderProntoBadge(nested.badgeText)}
                          </>
                        );
                        return nested.href && !nested.comingSoon ? (
                          <a
                            key={nested.id}
                            href={nested.href}
                            onClick={(e) => {
                              if (!isPlainLeftClick(e)) return;
                              e.preventDefault();
                              nested.onClick?.();
                              onClose();
                            }}
                            className={nestedCls}
                          >
                            {nestedInner}
                          </a>
                        ) : (
                          <button
                            key={nested.id}
                            type="button"
                            onClick={() => {
                              if (nested.comingSoon || !nested.onClick) {
                                onComingSoon(nested.label);
                                return;
                              }
                              nested.onClick();
                              onClose();
                            }}
                            className={nestedCls}
                          >
                            {nestedInner}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="md:hidden fixed inset-0 z-[80] flex"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Semi-transparent dark backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 bg-slate-950/50 backdrop-blur-[1px] transition-opacity duration-200 ease-out ${
          isVisible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Left Navigation Drawer */}
      <div
        id="mobile-navigation-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Menú de navegación"
        style={isDragging ? { transform: `translateX(${dragOffset}px)` } : undefined}
        className={`relative z-10 h-full w-full bg-white flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${
          isDragging
            ? 'transition-none'
            : `transition-transform duration-200 ease-out ${
                isVisible ? 'translate-x-0' : '-translate-x-full'
              }`
        }`}
      >
        {moreSubmenuOpen ? (
          <>
            {/* "< Más" Submenu Header */}
            <div className="px-4 h-14 border-b border-slate-100 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => setMoreSubmenuOpen(false)}
                className="inline-flex items-center gap-2 text-[15px] font-semibold text-slate-900 hover:text-[#164e43] cursor-pointer py-2 min-h-[44px]"
              >
                <IoChevronBackOutline className="w-5 h-5 text-slate-700" />
                <span>Más</span>
              </button>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Cerrar menú"
                className="w-11 h-11 min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 active:bg-slate-200/80 transition-all duration-150 cursor-pointer"
              >
                <X className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            {/* "< Más" Scrollable Sections */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              <div className="space-y-0.5">
                <a
                  href={pathFromState({
                    tab: 'configuracion',
                    subtab: 'cuenta',
                    businessConfigTab: 'cuenta',
                  })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onClose();
                    onNavigateTo('configuracion', 'cuenta');
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <IoSettingsOutline className="w-5 h-5 text-slate-500 shrink-0" />
                  <span>Configuración</span>
                </a>

                <a
                  href={pathFromState({
                    tab: 'configuracion',
                    subtab: 'cuenta-api-keys',
                    businessConfigTab: 'api_keys',
                  })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onClose();
                    onNavigateTo('configuracion', 'cuenta-api-keys');
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3">
                    <IoKeyOutline className="w-5 h-5 text-slate-500 shrink-0" />
                    <span>Claves API</span>
                  </span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenBalance) {
                      onOpenBalance();
                    } else {
                      onComingSoon('Saldo y Recargas');
                    }
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3">
                    <IoWalletOutline className="w-5 h-5 text-slate-500 shrink-0" />
                    <span>Saldo y Recargas</span>
                  </span>
                  <span className="text-xs font-bold text-[#164e43] tabular-nums">
                    S/ {balance.toFixed(2)}
                  </span>
                </button>
              </div>

              <div className="my-2 border-t border-slate-100" />
              <div className="px-3 pt-1 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                AYUDA
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => onComingSoon('Tutoriales')}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3">
                    <IoSchoolOutline className="w-5 h-5 text-slate-400 shrink-0" />
                    <span>Tutoriales</span>
                  </span>
                  {renderProntoBadge()}
                </button>

                <button
                  type="button"
                  onClick={() => onComingSoon('Asesorías con expertos')}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3">
                    <MenuAsesoriasIcon className="w-5 h-5 text-slate-400 shrink-0" />
                    <span>Asesorías con expertos</span>
                  </span>
                  {renderProntoBadge()}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenHelp) {
                      onOpenHelp();
                    } else {
                      onComingSoon('Centro de ayuda');
                    }
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <IoHeadsetOutline className="w-5 h-5 text-slate-500 shrink-0" />
                  <span>Centro de ayuda</span>
                </button>

                <button
                  type="button"
                  onClick={() => onComingSoon('Mis tickets')}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3">
                    <IoHelpBuoyOutline className="w-5 h-5 text-slate-400 shrink-0" />
                    <span>Mis tickets</span>
                  </span>
                  {renderProntoBadge()}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenFeedback) {
                      onOpenFeedback();
                    } else {
                      onComingSoon('Danos tu opinión');
                    }
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <MenuOpinionIcon className="w-5 h-5 text-slate-500 shrink-0" />
                  <span>Danos tu opinión</span>
                </button>
              </div>

              <div className="my-2 border-t border-slate-100" />
              <div className="px-3 pt-1 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                BENEFICIOS
              </div>
              <div className="space-y-0.5 pb-4">
                <button
                  type="button"
                  onClick={() => onComingSoon('Beneficios para ti')}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3">
                    <IoSparklesOutline className="w-5 h-5 text-slate-400 shrink-0" />
                    <span>Beneficios para ti</span>
                  </span>
                  {renderProntoBadge()}
                </button>

                <button
                  type="button"
                  onClick={() => onComingSoon('Programa de referidos')}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3">
                    <IoGiftOutline className="w-5 h-5 text-slate-400 shrink-0" />
                    <span>Programa de referidos</span>
                  </span>
                  {renderProntoBadge()}
                </button>

                <button
                  type="button"
                  onClick={() => onComingSoon('Acceso anticipado')}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3">
                    <IoFlaskOutline className="w-5 h-5 text-slate-400 shrink-0" />
                    <span>Acceso anticipado</span>
                  </span>
                  {renderProntoBadge()}
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Drawer Top Header */}
            <div className="px-4 h-14 border-b border-slate-100 flex items-center justify-between shrink-0">
              {logo}
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setSearchOpen((v) => !v)}
                  aria-label="Buscar en el menú"
                  className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer ${
                    searchOpen
                      ? 'bg-[#ecfdf5] text-[#164e43]'
                      : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200/80'
                  }`}
                >
                  <IoSearchOutline className="w-5 h-5" />
                </button>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={onClose}
                  aria-label="Cerrar menú"
                  className="w-11 h-11 min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200/80 transition-all duration-150 cursor-pointer"
                >
                  <X className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Store Link Pill */}
            <div className="px-4 pt-3 pb-1 shrink-0">
              <a
                href={
                  storeSlug
                    ? `https://lidini.com/${encodeURIComponent(storeSlug)}`
                    : 'https://lidini.com'
                }
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 w-full px-3 py-2 rounded-xl border border-slate-200/90 bg-slate-50/70 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer"
              >
                <span className="text-[13px] font-semibold text-slate-800 truncate">
                  {storeSlug || 'Mi tienda'}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 shrink-0">
                  <span>VER TIENDA</span>
                  <IoOpenOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </span>
              </a>
            </div>

            {/* Optional inline search input */}
            {searchOpen && (
              <div className="px-4 pt-2 pb-1 shrink-0">
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-[#164e43]/40">
                  <IoSearchOutline className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar en el menú..."
                    className="flex-1 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      aria-label="Limpiar búsqueda"
                      onClick={() => setSearchQuery('')}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <IoCloseOutline className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Shortcut / App Install Banner */}
            {!isInstalled && !searchQuery.trim() && (
              <div className="mx-4 mt-2.5 p-3 rounded-2xl bg-[#ecfdf5] border border-[#bbf7d0] shrink-0">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#164e43] text-white flex items-center justify-center shrink-0">
                      <IoDownloadOutline className="w-4 h-4" />
                    </div>
                    <p className="text-xs font-semibold text-[#164e43] leading-snug">
                      ¡Crea tu acceso directo a LIDINI!
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (isInstallable) {
                        void onInstallApp();
                      } else {
                        setShortcutStepsOpen((v) => !v);
                      }
                    }}
                    className="px-3 py-1.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
                  >
                    Ver pasos
                  </button>
                </div>

                {shortcutStepsOpen && (
                  <p className="mt-2 pt-2 border-t border-[#bbf7d0] text-[11px] text-[#164e43] leading-relaxed">
                    {isIOS
                      ? 'En Safari toca Compartir y selecciona "Agregar a inicio".'
                      : 'En el menú de tu navegador (⋮) toca "Instalar aplicación" o "Agregar a pantalla principal".'}
                  </p>
                )}
              </div>
            )}

            {/* Scrollable Full Menu Tree */}
            <nav aria-label="Menú lateral" className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              {searchQuery.trim() ? (
                (() => {
                  const q = searchQuery.trim().toLowerCase();
                  const results = searchableItems.filter(
                    (it) =>
                      it.label.toLowerCase().includes(q) ||
                      (it.group && it.group.toLowerCase().includes(q))
                  );
                  return results.length > 0 ? (
                    <div className="space-y-1">
                      {results.map((item) => {
                        const searchCls = `w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-sm text-left cursor-pointer ${
                          item.comingSoon
                            ? 'text-slate-400'
                            : 'text-slate-800 hover:bg-slate-50 font-medium'
                        }`;
                        const searchInner = (
                          <>
                            <span className="flex items-center gap-3 min-w-0">
                              {item.icon && (
                                <span className="text-slate-500 shrink-0">{item.icon}</span>
                              )}
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.badgeText && renderProntoBadge(item.badgeText)}
                          </>
                        );
                        return item.href && !item.comingSoon ? (
                          <a
                            key={item.id}
                            href={item.href}
                            onClick={(e) => {
                              if (!isPlainLeftClick(e)) return;
                              e.preventDefault();
                              item.onSelect();
                              onClose();
                            }}
                            className={searchCls}
                          >
                            {searchInner}
                          </a>
                        ) : (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              item.onSelect();
                              if (!item.comingSoon) onClose();
                            }}
                            className={searchCls}
                          >
                            {searchInner}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-xs text-slate-400">
                      Sin resultados en el menú
                    </p>
                  );
                })()
              ) : (
                <>
                  <div className="space-y-0.5">{storeMenuGroups.top.map(renderDrawerEntry)}</div>

                  <div className="pt-3 space-y-0.5">
                    <div className="px-3 pb-1 flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        MI EQUIPO
                      </span>
                      <button
                        type="button"
                        onClick={() => setTeamModalOpen((v) => !v)}
                        aria-label="Gestionar tu equipo"
                        className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                          teamModalOpen
                            ? 'bg-[#164e43] text-white'
                            : 'bg-[#ecfdf5] text-[#164e43]'
                        }`}
                      >
                        <IoAddOutline className="w-4 h-4" />
                      </button>
                    </div>

                    {teamModalOpen && (
                      <div className="mx-1.5 mb-2 p-3 rounded-2xl bg-slate-50/90 border border-slate-200/90 space-y-3 animate-scale-in">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                            TU EQUIPO
                          </span>
                          <button
                            type="button"
                            aria-label="Cerrar panel de equipo"
                            onClick={() => setTeamModalOpen(false)}
                            className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                          >
                            <IoCloseOutline className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0 transition-colors ${
                                  effectiveTeamModules.sellerActive
                                    ? 'bg-[#164e43]'
                                    : 'bg-amber-600'
                                }`}
                              >
                                IA
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  Vendedor
                                </div>
                                <div
                                  className={`text-[11px] ${
                                    effectiveTeamModules.sellerActive
                                      ? 'text-slate-500'
                                      : 'text-amber-700 font-semibold'
                                  }`}
                                >
                                  {effectiveTeamModules.sellerActive ? 'Activo' : 'Pausado'}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onToggleTeamModule(
                                  'sellerActive',
                                  !effectiveTeamModules.sellerActive
                                )
                              }
                              className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                effectiveTeamModules.sellerActive
                                  ? 'bg-white border border-slate-200 text-slate-700'
                                  : 'bg-[#164e43] text-white'
                              }`}
                            >
                              {effectiveTeamModules.sellerActive ? 'Pausar' : 'Activar'}
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-bold flex items-center justify-center shrink-0">
                                W
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  Mi web
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  Tu catálogo en un link
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onToggleTeamModule(
                                  'showMiWebModule',
                                  !effectiveTeamModules.showMiWebModule,
                                  'Mi web'
                                )
                              }
                              className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                effectiveTeamModules.showMiWebModule
                                  ? 'bg-[#ecfdf5] border border-emerald-200 text-[#164e43]'
                                  : 'bg-[#164e43] text-white'
                              }`}
                            >
                              {effectiveTeamModules.showMiWebModule ? 'Quitar' : 'Sumar'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {storeMenuGroups.equipo.map(renderDrawerEntry)}
                  </div>

                  <div className="pt-3 space-y-0.5">
                    <div className="px-3 pb-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        MI NEGOCIO
                      </span>
                    </div>
                    {storeMenuGroups.negocio.map(renderDrawerEntry)}

                    {/* Ayuda (movido desde la barra superior al menú lateral) */}
                    {onOpenHelp && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenHelp();
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 cursor-pointer text-left transition-colors"
                      >
                        <HelpCircle
                          className="w-[21px] h-[21px] text-slate-500 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Ayuda y soporte</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setMoreSubmenuOpen(true)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-3">
                        <IoEllipsisHorizontal className="w-[21px] h-[21px] text-slate-500 shrink-0" />
                        <span>Más</span>
                      </span>
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                    </button>
                  </div>
                </>
              )}
            </nav>

            {/* Bottom Sticky Footer */}
            <div className="border-t border-slate-100 bg-white px-4 py-2.5 space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <a
                  href={pathFromState({ tab: 'planes' })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onClose();
                    if (onOpenPlans) {
                      onOpenPlans();
                    } else {
                      onNavigateTo('planes');
                    }
                  }}
                  className="flex items-center gap-2.5 py-1.5 text-sm font-medium text-slate-800 cursor-pointer"
                >
                  <MenuPromocionesIcon className="w-[20px] h-[20px] text-slate-500 shrink-0" />
                  <span>Planes y precios</span>
                </a>

                {onNavigateToAdmin && (
                  <a
                    href={adminPathFromTab('resumen')}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onClose();
                      onNavigateToAdmin();
                    }}
                    className="px-3 py-1 rounded-lg bg-[#164e43] text-white text-[11px] font-bold tracking-wider cursor-pointer"
                  >
                    ADMIN
                  </a>
                )}
              </div>

              {accountExpanded && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-2 space-y-1 text-xs">
                  <a
                    href={pathFromState({
                      tab: 'configuracion',
                      subtab: 'cuenta',
                      businessConfigTab: 'cuenta',
                    })}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onClose();
                      onNavigateTo('configuracion', 'cuenta');
                    }}
                    className="w-full px-3 py-2 rounded-xl text-left font-medium text-slate-700 hover:bg-white flex items-center gap-2 cursor-pointer"
                  >
                    <IoSettingsOutline className="w-4 h-4 text-slate-500" />
                    <span>Cuenta y tienda</span>
                  </a>
                  {onOpenHelp && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenHelp();
                      }}
                      className="w-full px-3 py-2 rounded-xl text-left font-medium text-slate-700 hover:bg-white flex items-center gap-2 cursor-pointer"
                    >
                      <IoHeadsetOutline className="w-4 h-4 text-slate-500" />
                      <span>Centro de ayuda</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                    className="w-full px-3 py-2 rounded-xl text-left font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                  >
                    <IoLogOutOutline className="w-4 h-4" />
                    <span>Cerrar sesión</span>
                  </button>
                </div>
              )}

              <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setAccountExpanded((v) => !v)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer py-1"
                >
                  <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 text-slate-800 text-xs font-extrabold flex items-center justify-center shrink-0 uppercase">
                    {(storeSlug?.[0] || 'L').toUpperCase()}
                  </div>
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {storeSlug || 'Mi tienda'}
                  </span>
                  <IoChevronDownOutline
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      accountExpanded ? 'rotate-0' : 'rotate-180'
                    }`}
                  />
                </button>

                <div className="h-7 w-px bg-slate-200 shrink-0" />

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBalance?.();
                  }}
                  className="pl-2 pr-1 py-1 text-right shrink-0 cursor-pointer"
                >
                  <div className="text-[11px] font-medium text-slate-400 leading-tight">
                    Saldo
                  </div>
                  <div className="flex items-center justify-end gap-1.5 text-xs font-extrabold text-slate-900 tabular-nums">
                    <span>S/ {balance.toFixed(2)}</span>
                    <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                  </div>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
