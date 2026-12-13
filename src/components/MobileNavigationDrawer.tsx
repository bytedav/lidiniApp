import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { formatPriceNumber } from '../utils/formatMoney';
import {
  IoAddOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoCookieOutline,
  IoDownloadOutline,
  IoEllipsisHorizontal,
  IoFlaskOutline,
  IoGiftOutline,
  IoHeadsetOutline,
  IoHelpBuoyOutline,
  IoKeyOutline,
  IoLogOutOutline,
  IoNewspaperOutline,
  IoSchoolOutline,
  IoSearchOutline,
  IoSettingsOutline,
  IoSparklesOutline,
  IoSwapHorizontalOutline,
  IoWalletOutline,
  MenuAsesoriasIcon,
  MenuOpinionIcon,
  MenuPromocionesIcon,
} from './Icons';
import { TeamModulesConfig } from '../types';
import { isPlainLeftClick, pathFromState } from '../routing/dashboardRoutes';
import { resolveStorePermissions, StoreAccessRole } from '../utils/rolePermissions';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Collapsible, CollapsibleContent } from './ui/collapsible';
import { Input } from './ui/input';
import { Avatar, AvatarFallback } from './ui/avatar';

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
  storeName?: string;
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
  onSwitchBusiness?: () => void;
  onOpenCookiePreferences?: () => void;
  onLogout: () => void;
  onComingSoon: (label: string) => void;
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  onInstallApp: () => Promise<boolean | void>;
  accessRole?: StoreAccessRole;
}

const renderProntoBadge = (text = 'Pronto') => (
  <Badge
    variant="primary"
    appearance="light"
    size="xs"
    className="px-2 py-0.5 rounded-full text-xs leading-none shrink-0"
  >
    {text}
  </Badge>
);

export const MobileNavigationDrawer: React.FC<MobileNavigationDrawerProps> = ({
  open,
  onClose,
  returnFocusRef,
  logo,
  storeSlug,
  storeName,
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
  onSwitchBusiness,
  onOpenCookiePreferences,
  onLogout,
  onComingSoon,
  isInstalled,
  isInstallable,
  isIOS,
  onInstallApp,
  accessRole,
}) => {
  const perms = resolveStorePermissions(
    accessRole ? { currentUserAccessRole: accessRole } : null
  );
  const [shouldRender, setShouldRender] = useState(open);
  const [isVisible, setIsVisible] = useState(false);

  const [moreSubmenuOpen, setMoreSubmenuOpen] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [businessMenuOpen, setBusinessMenuOpen] = useState(false);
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
        setBusinessMenuOpen(false);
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
      <div key={entry.id} className="space-y-0">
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
              className="flex-1 flex items-center gap-3 px-3 py-2 min-h-12 text-[0.9375rem] text-left min-w-0 cursor-pointer select-none"
            >
              {entryInner}
            </a>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={handleEntryClick}
              className="flex-1 h-auto rounded-none justify-start gap-3 px-3 py-2 min-h-12 text-[0.9375rem] text-left min-w-0 font-inherit hover:bg-transparent select-none"
            >
              {entryInner}
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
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
            className="h-auto rounded-none pl-1.5 pr-3 py-2 min-h-12 min-w-11 flex items-center gap-2 shrink-0 hover:bg-transparent select-none"
          >
            {typeof entry.badge === 'number' && entry.badge > 0 && (
              <Badge
                variant="primary"
                appearance="light"
                size="xs"
                className="px-2 py-0.5 text-xs font-bold rounded-full leading-none tabular-nums"
              >
                {entry.badge}
              </Badge>
            )}
            {entry.badgeText && renderProntoBadge(entry.badgeText)}
            {entry.rightIcon}
            {hasSubItems &&
              (isSubOpen ? (
                <IoChevronDownOutline className="size-4 text-slate-400" />
              ) : (
                <IoChevronForwardOutline className="size-4 text-slate-400" />
              ))}
          </Button>
        </div>

        {isSubOpen && entry.subItems && (
          <div className="ml-5 pl-2.5 py-0.5 border-l border-slate-200 space-y-0">
            {entry.subItems.map((sub) => {
              const hasNested = Boolean(sub.subItems && sub.subItems.length > 0);
              const isNestedOpen = hasNested && Boolean(expandedSubmenus[sub.id]);
              const subCls = `w-full flex items-center justify-between gap-2 px-2.5 py-1.5 min-h-11 rounded-xl text-sm text-left cursor-pointer transition-colors select-none ${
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
                      <Badge variant="warning" appearance="solid" size="xs" className="rounded-full">
                        {sub.badge}
                      </Badge>
                    )}
                    {sub.badgeText && renderProntoBadge(sub.badgeText)}
                    {hasNested &&
                      (isNestedOpen ? (
                        <IoChevronDownOutline className="size-4 text-slate-400" />
                      ) : (
                        <IoChevronForwardOutline className="size-4 text-slate-400" />
                      ))}
                  </span>
                </>
              );

              return (
                <div key={sub.id} className="space-y-0">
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
                    <Button
                      type="button"
                      variant="ghost"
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
                      className={`${subCls} h-auto`}
                    >
                      {subInner}
                    </Button>
                  )}

                  {isNestedOpen && sub.subItems && (
                    <div className="ml-4 pl-2.5 py-0 border-l border-slate-200 space-y-0">
                      {sub.subItems.map((nested) => {
                        const nestedCls = `w-full flex items-center justify-between gap-2 px-2.5 py-1.5 min-h-11 rounded-xl text-sm text-left cursor-pointer transition-colors select-none ${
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
                          <Button
                            key={nested.id}
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              if (nested.comingSoon || !nested.onClick) {
                                onComingSoon(nested.label);
                                return;
                              }
                              nested.onClick();
                              onClose();
                            }}
                            className={`${nestedCls} h-auto`}
                          >
                            {nestedInner}
                          </Button>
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
        className={`fixed inset-0 bg-slate-950/75 backdrop-blur-[2px] transition-opacity duration-200 ease-out ${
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
        className={`relative z-10 h-full w-[85vw] max-w-80 bg-white shadow-2xl flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${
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
            <div className="px-4 h-13 border-b border-slate-100 flex items-center justify-between shrink-0">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setMoreSubmenuOpen(false)}
                className="h-auto px-0 py-2 min-h-11 inline-flex items-center gap-2 text-[0.9375rem] font-semibold text-slate-900 hover:bg-transparent hover:text-[#164e43] select-none"
              >
                <IoChevronBackOutline className="size-5 text-slate-700" />
                <span>Más</span>
              </Button>
            </div>

            {/* "< Más" Scrollable Sections */}
            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
              {(perms.canAccessAccountSettings || perms.canManageApiKeys || perms.canManageBilling) && (
                <>
                  <div className="space-y-0">
                    {perms.canAccessAccountSettings && (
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
                        className="w-full flex items-center gap-3 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left select-none"
                      >
                        <IoSettingsOutline className="size-[1.375rem] text-slate-500 shrink-0" />
                        <span>Configuración</span>
                      </a>
                    )}

                    {perms.canManageApiKeys && (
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
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left select-none"
                      >
                        <span className="flex items-center gap-3">
                          <IoKeyOutline className="size-[1.375rem] text-slate-500 shrink-0" />
                          <span>Claves API</span>
                        </span>
                      </a>
                    )}

                    {perms.canManageBilling && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          onClose();
                          if (onOpenBalance) {
                            onOpenBalance();
                          } else {
                            onComingSoon('Saldo y Recargas');
                          }
                        }}
                        className="w-full h-auto justify-between gap-2 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-800 hover:bg-slate-50 text-left select-none"
                      >
                        <span className="flex items-center gap-3">
                          <IoWalletOutline className="size-[1.375rem] text-slate-500 shrink-0" />
                          <span>Saldo y Recargas</span>
                        </span>
                        <span className="text-xs font-bold text-[#164e43] tabular-nums">
                          S/ {formatPriceNumber(balance)}
                        </span>
                      </Button>
                    )}
                  </div>

                  <div className="my-1.5 border-t border-slate-100" />
                </>
              )}

              {perms.canAccessHelpSupport && (
                <div className="px-3 pt-1 pb-0.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                  AYUDA
                </div>
              )}
              <div className="space-y-0">
                {perms.canAccessHelpSupport && (
                  <>
                    <a
                      href={pathFromState({ tab: 'tutoriales' })}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onClose();
                        onNavigateTo('tutoriales');
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left select-none"
                    >
                      <IoSchoolOutline className="size-[1.375rem] text-slate-500 shrink-0" />
                      <span>Tutoriales</span>
                    </a>

                    <a
                      href={pathFromState({ tab: 'blog' })}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onClose();
                        onNavigateTo('blog');
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left select-none"
                    >
                      <IoNewspaperOutline className="size-[1.375rem] text-slate-500 shrink-0" />
                      <span>Blog</span>
                    </a>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => onComingSoon('Asesorías con expertos')}
                      className="w-full h-auto justify-between gap-2 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-700 hover:bg-slate-50 text-left select-none"
                    >
                      <span className="flex items-center gap-3">
                        <MenuAsesoriasIcon className="size-[1.375rem] text-slate-400 shrink-0" />
                        <span>Asesorías con expertos</span>
                      </span>
                      {renderProntoBadge()}
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        onClose();
                        if (onOpenHelp) {
                          onOpenHelp();
                        } else {
                          onComingSoon('Centro de ayuda');
                        }
                      }}
                      className="w-full h-auto justify-start gap-3 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-800 hover:bg-slate-50 text-left select-none"
                    >
                      <IoHeadsetOutline className="size-[1.375rem] text-slate-500 shrink-0" />
                      <span>Centro de ayuda</span>
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => onComingSoon('Mis tickets')}
                      className="w-full h-auto justify-between gap-2 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-700 hover:bg-slate-50 text-left select-none"
                    >
                      <span className="flex items-center gap-3">
                        <IoHelpBuoyOutline className="size-[1.375rem] text-slate-400 shrink-0" />
                        <span>Mis tickets</span>
                      </span>
                      {renderProntoBadge()}
                    </Button>
                  </>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    onClose();
                    if (onOpenFeedback) {
                      onOpenFeedback();
                    } else {
                      onComingSoon('Danos tu opinión');
                    }
                  }}
                  className="w-full h-auto justify-start gap-3 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-800 hover:bg-slate-50 text-left select-none"
                >
                  <MenuOpinionIcon className="size-[1.375rem] text-slate-500 shrink-0" />
                  <span>Danos tu opinión</span>
                </Button>
              </div>

              {perms.canAccessHelpSupport && (
                <>
                  <div className="my-1.5 border-t border-slate-100" />
                  <div className="px-3 pt-1 pb-0.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                    BENEFICIOS
                  </div>
                  <div className="space-y-0 pb-3">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => onComingSoon('Beneficios para ti')}
                      className="w-full h-auto justify-between gap-2 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-700 hover:bg-slate-50 text-left select-none"
                    >
                      <span className="flex items-center gap-3">
                        <IoSparklesOutline className="size-[1.375rem] text-slate-400 shrink-0" />
                        <span>Beneficios para ti</span>
                      </span>
                      {renderProntoBadge()}
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => onComingSoon('Programa de referidos')}
                      className="w-full h-auto justify-between gap-2 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-700 hover:bg-slate-50 text-left select-none"
                    >
                      <span className="flex items-center gap-3">
                        <IoGiftOutline className="size-[1.375rem] text-slate-400 shrink-0" />
                        <span>Programa de referidos</span>
                      </span>
                      {renderProntoBadge()}
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => onComingSoon('Acceso anticipado')}
                      className="w-full h-auto justify-between gap-2 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-700 hover:bg-slate-50 text-left select-none"
                    >
                      <span className="flex items-center gap-3">
                        <IoFlaskOutline className="size-[1.375rem] text-slate-400 shrink-0" />
                        <span>Acceso anticipado</span>
                      </span>
                      {renderProntoBadge()}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Drawer Top Header */}
            <div className="px-4 h-13 border-b border-slate-100 flex items-center justify-between shrink-0">
              {logo}
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setSearchOpen((v) => !v)}
                  aria-label="Buscar en el menú"
                  className={`size-11 -mr-1.5 rounded-full ${
                    searchOpen
                      ? 'bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                      : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200/80'
                  }`}
                >
                  <IoSearchOutline className="size-[1.375rem]" />
                </Button>
              </div>
            </div>

            {/* Business Switcher Pill */}
            <div className="px-4 pt-2.5 pb-1 shrink-0 relative">
              {(() => {
                const displayBusinessName =
                  storeName?.trim() || storeSlug?.trim() || 'Mi negocio';
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => setBusinessMenuOpen((v) => !v)}
                      aria-expanded={businessMenuOpen}
                      aria-label="Cambiar negocio"
                      className="flex items-center justify-between gap-2 w-full min-h-11 px-4 py-2 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-800 transition-colors cursor-pointer select-none"
                    >
                      <span className="text-sm font-medium text-slate-800 truncate">
                        {displayBusinessName}
                      </span>
                      <IoChevronDownOutline
                        className={`size-4 text-slate-500 shrink-0 transition-transform ${
                          businessMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {businessMenuOpen && (
                      <div className="mt-1.5 rounded-2xl border border-slate-200/90 bg-white shadow-lg overflow-hidden">
                        <div className="px-3.5 py-2.5 border-b border-slate-100">
                          <div className="text-sm font-bold text-slate-900 truncate">
                            {displayBusinessName}
                          </div>
                        </div>
                        <div className="p-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setBusinessMenuOpen(false);
                              if (onSwitchBusiness) {
                                onClose();
                                onSwitchBusiness();
                              } else {
                                onComingSoon('Cambiar negocio');
                              }
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 min-h-11 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 active:bg-slate-100 cursor-pointer text-left transition-colors select-none"
                          >
                            <IoSwapHorizontalOutline className="size-[1.125rem] text-slate-500 shrink-0" />
                            <span className="truncate">Cambiar negocio</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            {/* Optional inline search input */}
            {searchOpen && (
              <div className="px-4 pt-2 pb-1 shrink-0">
                <div className="flex items-center gap-2 min-h-11 px-3 py-1.5 rounded-xl bg-slate-50 border border-[#164e43]/40">
                  <IoSearchOutline className="size-[1.125rem] text-slate-400 shrink-0" />
                  <Input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar en el menú..."
                    className="flex-1 h-auto min-h-0 border-0 shadow-none bg-transparent px-0 py-0 text-base text-slate-800 placeholder:text-slate-400 focus-visible:ring-0"
                  />
                  {searchQuery && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Limpiar búsqueda"
                      onClick={() => setSearchQuery('')}
                      className="relative size-8 rounded-full text-slate-400 hover:text-slate-600 after:content-[''] after:absolute after:-inset-1.5"
                    >
                      <IoCloseOutline className="size-4" />
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Shortcut / App Install Banner */}
            {!isInstalled && !searchQuery.trim() && (
              <Card className="mx-4 mt-2 p-3 rounded-2xl bg-[#ecfdf5] border-[#bbf7d0] shrink-0 shadow-none">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-9 rounded-xl bg-[#164e43] text-white flex items-center justify-center shrink-0">
                      <IoDownloadOutline className="size-[1.125rem]" />
                    </div>
                    <p className="text-xs font-semibold text-[#164e43] leading-snug">
                      ¡Crea tu acceso directo a LIDINI!
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      if (isInstallable) {
                        void onInstallApp();
                      } else {
                        setShortcutStepsOpen((v) => !v);
                      }
                    }}
                    className="relative px-3.5 py-2 min-h-9 h-auto rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold shrink-0 after:content-[''] after:absolute after:-inset-y-1 after:inset-x-0"
                  >
                    Ver pasos
                  </Button>
                </div>

                <Collapsible open={shortcutStepsOpen} onOpenChange={setShortcutStepsOpen}>
                  <CollapsibleContent>
                    <p className="mt-2 pt-2 border-t border-[#bbf7d0] text-xs text-[#164e43] leading-relaxed">
                      {isIOS
                        ? 'En Safari toca Compartir y selecciona "Agregar a inicio".'
                        : 'En el menú de tu navegador (⋮) toca "Instalar aplicación" o "Agregar a pantalla principal".'}
                    </p>
                  </CollapsibleContent>
                </Collapsible>
              </Card>
            )}

            {/* Scrollable Full Menu Tree */}
            <nav aria-label="Menú lateral" className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
              {searchQuery.trim() ? (
                (() => {
                  const q = searchQuery.trim().toLowerCase();
                  const results = searchableItems.filter(
                    (it) =>
                      it.label.toLowerCase().includes(q) ||
                      (it.group && it.group.toLowerCase().includes(q))
                  );
                  return results.length > 0 ? (
                    <div className="space-y-0">
                      {results.map((item) => {
                        const searchCls = `w-full flex items-center justify-between gap-2 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] text-left cursor-pointer select-none ${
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
                          <Button
                            key={item.id}
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              item.onSelect();
                              if (!item.comingSoon) onClose();
                            }}
                            className={`${searchCls} h-auto`}
                          >
                            {searchInner}
                          </Button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-sm text-slate-400">
                      Sin resultados en el menú
                    </p>
                  );
                })()
              ) : (
                <>
                  <div className="space-y-0">{storeMenuGroups.top.map(renderDrawerEntry)}</div>

                  {(storeMenuGroups.equipo.length > 0 || perms.canEditStoreSettings) && (
                    <div className="pt-2 space-y-0.5">
                      <div className="px-3 pb-1 flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          MI EQUIPO
                        </span>
                        {perms.canEditStoreSettings && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setTeamModalOpen((v) => !v)}
                            aria-label="Gestionar tu equipo"
                            className={`relative size-7 rounded-lg after:content-[''] after:absolute after:-inset-2 ${
                              teamModalOpen
                                ? 'bg-[#164e43] text-white hover:bg-[#164e43] hover:text-white'
                                : 'bg-[#ecfdf5] text-[#164e43] hover:bg-[#d1fae5] hover:text-[#164e43]'
                            }`}
                          >
                            <IoAddOutline className="size-4" />
                          </Button>
                        )}
                      </div>

                      {perms.canEditStoreSettings && teamModalOpen && (
                        <Card className="mx-1.5 mb-2 p-3 rounded-2xl bg-slate-50/90 border-slate-200/90 space-y-2.5 animate-scale-in shadow-none">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                              TU EQUIPO
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Cerrar panel de equipo"
                              onClick={() => setTeamModalOpen(false)}
                              className="relative size-7 rounded-full text-slate-400 hover:text-slate-600 p-0.5 after:content-[''] after:absolute after:-inset-2"
                            >
                              <IoCloseOutline className="size-4" />
                            </Button>
                          </div>

                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Avatar className="size-9">
                                  <AvatarFallback
                                    className={`text-white text-xs font-bold transition-colors ${
                                      effectiveTeamModules.sellerActive
                                        ? 'bg-[#164e43]'
                                        : 'bg-amber-600'
                                    }`}
                                  >
                                    IA
                                  </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-slate-900 truncate">
                                    Vendedor
                                  </div>
                                  <div
                                    className={`text-xs ${
                                      effectiveTeamModules.sellerActive
                                        ? 'text-slate-500'
                                        : 'text-amber-700 font-semibold'
                                    }`}
                                  >
                                    {effectiveTeamModules.sellerActive ? 'Activo' : 'Pausado'}
                                  </div>
                                </div>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant={effectiveTeamModules.sellerActive ? 'outline' : 'default'}
                                onClick={() =>
                                  onToggleTeamModule(
                                    'sellerActive',
                                    !effectiveTeamModules.sellerActive
                                  )
                                }
                                className={`relative px-3.5 py-1.5 min-h-9 h-auto rounded-full text-xs font-semibold after:content-[''] after:absolute after:-inset-y-1 after:inset-x-0 ${
                                  effectiveTeamModules.sellerActive
                                    ? 'bg-white border-slate-200 text-slate-700'
                                    : 'bg-[#164e43] text-white hover:bg-[#123e35]'
                                }`}
                              >
                                {effectiveTeamModules.sellerActive ? 'Pausar' : 'Activar'}
                              </Button>
                            </div>

                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Avatar className="size-9">
                                  <AvatarFallback className="bg-[#ecfdf5] text-[#164e43] text-xs font-bold">
                                    W
                                  </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-slate-900 truncate">
                                    Mi web
                                  </div>
                                  <div className="text-xs text-slate-500 truncate">
                                    Tu catálogo en un link
                                  </div>
                                </div>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant={effectiveTeamModules.showMiWebModule ? 'soft' : 'default'}
                                onClick={() =>
                                  onToggleTeamModule(
                                    'showMiWebModule',
                                    !effectiveTeamModules.showMiWebModule,
                                    'Mi web'
                                  )
                                }
                                className={`relative px-3.5 py-1.5 min-h-9 h-auto rounded-full text-xs font-semibold after:content-[''] after:absolute after:-inset-y-1 after:inset-x-0 ${
                                  effectiveTeamModules.showMiWebModule
                                    ? 'bg-[#ecfdf5] border border-emerald-200 text-[#164e43]'
                                    : 'bg-[#164e43] text-white hover:bg-[#123e35]'
                                }`}
                              >
                                {effectiveTeamModules.showMiWebModule ? 'Quitar' : 'Sumar'}
                              </Button>
                            </div>
                          </div>
                        </Card>
                      )}

                      {storeMenuGroups.equipo.map(renderDrawerEntry)}
                    </div>
                  )}

                  <div className="pt-2 space-y-0.5">
                    <div className="px-3 pb-1">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        MI NEGOCIO
                      </span>
                    </div>
                    {storeMenuGroups.negocio.map(renderDrawerEntry)}

                    {/* Ayuda (movido desde la barra superior al menú lateral) */}
                    {perms.canAccessHelpSupport && onOpenHelp && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          onClose();
                          onOpenHelp();
                        }}
                        className="w-full h-auto justify-start gap-3 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 text-left select-none"
                      >
                        <HelpCircle
                          className="size-[1.375rem] text-slate-500 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Ayuda y soporte</span>
                      </Button>
                    )}

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setMoreSubmenuOpen(true)}
                      className="w-full h-auto justify-between gap-2 px-3 py-2 min-h-12 rounded-xl text-[0.9375rem] font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 select-none"
                    >
                      <span className="flex items-center gap-3">
                        <IoEllipsisHorizontal className="size-[1.375rem] text-slate-500 shrink-0" />
                        <span>Más</span>
                      </span>
                      <IoChevronForwardOutline className="size-4 text-slate-400" />
                    </Button>
                  </div>
                </>
              )}
            </nav>

            {/* Bottom Sticky Footer */}
            <div className="border-t border-slate-100 bg-white px-4 py-2 space-y-1.5 shrink-0">
              {perms.canManageBilling && (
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
                    className="w-full flex items-center gap-3 min-h-11 py-1.5 text-[0.9375rem] font-medium text-slate-800 cursor-pointer select-none"
                  >
                    <MenuPromocionesIcon className="size-[1.375rem] text-slate-500 shrink-0" />
                    <span>Planes y precios</span>
                  </a>
                </div>
              )}

              <Collapsible open={accountExpanded} onOpenChange={setAccountExpanded}>
                <CollapsibleContent>
                  <Card className="rounded-2xl bg-slate-50 border-slate-200/80 p-1.5 space-y-0.5 text-sm shadow-none mb-2">
                    {perms.canAccessAccountSettings && (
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
                        className="w-full min-h-11 px-3 py-2 rounded-xl text-left font-medium text-slate-700 hover:bg-white flex items-center gap-2.5 cursor-pointer select-none"
                      >
                        <IoSettingsOutline className="size-[1.125rem] text-slate-500" />
                        <span>Cuenta y tienda</span>
                      </a>
                    )}
                    {perms.canAccessHelpSupport && onOpenHelp && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          onClose();
                          onOpenHelp();
                        }}
                        className="w-full h-auto min-h-11 justify-start gap-2.5 px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-700 hover:bg-white select-none"
                      >
                        <IoHeadsetOutline className="size-[1.125rem] text-slate-500" />
                        <span>Centro de ayuda</span>
                      </Button>
                    )}
                    {onSwitchBusiness && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          onClose();
                          onSwitchBusiness();
                        }}
                        className="w-full h-auto min-h-11 justify-start gap-2.5 px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-700 hover:bg-white select-none"
                      >
                        <IoSwapHorizontalOutline className="size-[1.125rem] text-slate-500" />
                        <span>Cambiar negocio</span>
                      </Button>
                    )}
                    {onOpenCookiePreferences && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          onClose();
                          onOpenCookiePreferences();
                        }}
                        className="w-full h-auto min-h-11 justify-start gap-2.5 px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-700 hover:bg-white select-none"
                      >
                        <IoCookieOutline className="size-[1.125rem] text-slate-500" />
                        <span>Preferencias de cookies</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        onClose();
                        onLogout();
                      }}
                      className="w-full h-auto min-h-11 justify-start gap-2.5 px-3 py-2 rounded-xl text-left text-sm font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700 select-none"
                    >
                      <IoLogOutOutline className="size-[1.125rem]" />
                      <span>Cerrar sesión</span>
                    </Button>
                  </Card>
                </CollapsibleContent>
              </Collapsible>

              <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setAccountExpanded((v) => !v)}
                  className="h-auto min-h-11 px-0 py-1 justify-start gap-2.5 min-w-0 flex-1 text-left hover:bg-transparent select-none"
                >
                  <Avatar className="size-9 border border-slate-200">
                    <AvatarFallback className="bg-slate-100 text-slate-800 text-xs font-extrabold uppercase">
                      {(storeSlug?.[0] || 'L').toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {storeSlug || 'Mi tienda'}
                  </span>
                  <IoChevronDownOutline
                    className={`size-4 text-slate-400 shrink-0 transition-transform ${
                      accountExpanded ? 'rotate-0' : 'rotate-180'
                    }`}
                  />
                </Button>

                {perms.canManageBilling ? (
                  <>
                    <div className="h-7 w-px bg-slate-200 shrink-0" />

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        onClose();
                        onOpenBalance?.();
                      }}
                      className="h-auto min-h-11 pl-2 pr-1 py-1 text-right shrink-0 flex-col items-end justify-center gap-0 hover:bg-transparent select-none"
                    >
                      <div className="text-xs font-medium text-slate-400 leading-tight">
                        Saldo
                      </div>
                      <div className="flex items-center justify-end gap-1.5 text-xs font-extrabold text-slate-900 tabular-nums">
                        <span>S/ {formatPriceNumber(balance)}</span>
                        <span className="size-2 rounded-full bg-[#10b981]" />
                      </div>
                    </Button>
                  </>
                ) : (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-xs font-semibold shrink-0">
                    Usuario
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* External Close (X) button over the dark backdrop on the right */}
      <div
        className={`relative z-10 flex-1 flex justify-center pt-[calc(env(safe-area-inset-top)+0.25rem)] pointer-events-none transition-opacity duration-200 ease-out ${
          isVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <Button
          ref={closeButtonRef}
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Cerrar menú"
          className="pointer-events-auto size-11 rounded-full bg-white/15 hover:bg-white/25 active:bg-white/30 text-white border border-white/20 backdrop-blur-xs shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <X className="size-[1.375rem]" strokeWidth={2} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
};
