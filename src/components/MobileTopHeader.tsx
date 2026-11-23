import React from 'react';
import { Bell, Menu } from 'lucide-react';
import { IoChevronForwardOutline } from './Icons';
import { PWAInstallButton } from './PWAInstallButton';
import { isPlainLeftClick, pathFromState } from '../routing/dashboardRoutes';

export interface HeaderBreadcrumbInfo {
  parent?: string;
  mobileParentShort?: string;
  title: string;
  expandSubmenuKey?: string;
}

export interface MobileTopHeaderProps {
  isAgentFlowsSubTab: boolean;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  headerBreadcrumb: HeaderBreadcrumbInfo;
  isMobileDrawerOpen: boolean;
  onOpenMobileDrawer: () => void;
  onOpenPlans?: () => void;
  onNavigateToPlans: () => void;
  isNotificationsOpen: boolean;
  notifAnchor: 'sidebar' | 'topbar';
  onToggleNotifications: () => void;
  topNotificationsTriggerRef: React.RefObject<HTMLButtonElement | null>;
  mobileMenuTriggerRef: React.RefObject<HTMLButtonElement | null>;
  totalNotifCount: number;
  hasStoreSpecificUnread: boolean;
}

const DesktopSidebarToggleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <line x1="9" y1="4" x2="9" y2="20" />
  </svg>
);

export const MobileTopHeader: React.FC<MobileTopHeaderProps> = ({
  isAgentFlowsSubTab,
  sidebarCollapsed,
  onToggleSidebar,
  headerBreadcrumb,
  isMobileDrawerOpen,
  onOpenMobileDrawer,
  onOpenPlans,
  onNavigateToPlans,
  isNotificationsOpen,
  notifAnchor,
  onToggleNotifications,
  topNotificationsTriggerRef,
  mobileMenuTriggerRef,
  totalNotifCount,
  hasStoreSpecificUnread,
}) => {
  const plansHref = pathFromState({ tab: 'planes' });

  const handlePlansClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    if (onOpenPlans) {
      onOpenPlans();
    } else {
      onNavigateToPlans();
    }
  };

  return (
    <header
      className={`${
        isAgentFlowsSubTab ? 'hidden md:block' : 'block'
      } sticky top-0 z-30 bg-white border-b border-slate-100 shadow-[0_1px_2px_rgba(15,23,42,0.04)] pt-[env(safe-area-inset-top)] md:pt-0 shrink-0`}
    >
      {/* Mobile Native Top Bar (< md): 56px height, 16px horizontal padding */}
      <div className="md:hidden h-14 px-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {/* Left: Hamburger Menu Button (min 44x44 touch target) */}
        <div className="flex items-center justify-start">
          <button
            ref={mobileMenuTriggerRef}
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Abrir menú"
            aria-expanded={isMobileDrawerOpen}
            aria-controls="mobile-navigation-drawer"
            className="w-11 h-11 min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200/80 active:scale-95 active:opacity-80 transition-all duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43] focus-visible:ring-offset-1"
          >
            <Menu className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Center: Primary "Planes y precios" dark green bold pill */}
        <div className="flex items-center justify-center">
          <a
            href={plansHref}
            onClick={handlePlansClick}
            className="inline-flex items-center justify-center px-4 py-2 min-h-[36px] rounded-full bg-[#164e43] hover:bg-[#123e35] active:bg-[#0f332c] active:scale-[0.97] active:opacity-90 text-white text-[13px] font-bold leading-none whitespace-nowrap shadow-xs transition-all duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43] focus-visible:ring-offset-2"
          >
            Planes y precios
          </a>
        </div>

        {/* Right: Notifications Bell Button with optional red unread badge (min 44x44 touch target) */}
        <div className="flex items-center justify-end">
          <button
            ref={topNotificationsTriggerRef}
            type="button"
            onClick={onToggleNotifications}
            aria-label="Notificaciones"
            aria-expanded={isNotificationsOpen && notifAnchor === 'topbar'}
            aria-controls="header-notifications-panel"
            className={`relative w-11 h-11 min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center transition-all duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43] focus-visible:ring-offset-1 ${
              isNotificationsOpen && notifAnchor === 'topbar'
                ? 'bg-slate-100 text-[#164e43]'
                : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200/80 active:scale-95 active:opacity-80'
            }`}
          >
            <Bell className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
            {totalNotifCount > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className={`absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white tabular-nums ${
                    hasStoreSpecificUnread ? 'animate-pulse' : ''
                  }`}
                >
                  {totalNotifCount > 99 ? '99+' : totalNotifCount}
                </span>
                <span className="sr-only">({totalNotifCount} sin leer)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Desktop Top Header (>= md) */}
      <div className="hidden md:flex h-12 px-5 items-center justify-between gap-2">
        {/* Left: Sidebar Toggle + Breadcrumb / Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onToggleSidebar}
            title={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
            aria-label={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
            className="inline-flex items-center justify-center p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100/80 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]"
          >
            <DesktopSidebarToggleIcon className="w-[18px] h-[18px]" />
          </button>

          {headerBreadcrumb.parent ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[13.5px] font-medium text-slate-400 truncate">
                {headerBreadcrumb.parent}
              </span>
              <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span className="text-[14px] font-semibold text-slate-900 truncate">
                {headerBreadcrumb.title}
              </span>
            </div>
          ) : (
            <span className="text-[14.5px] font-semibold text-slate-900 truncate">
              {headerBreadcrumb.title}
            </span>
          )}
        </div>

        {/* Right: PWA Install + Planes y precios */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center empty:hidden">
            <PWAInstallButton variant="header" />
          </div>

          <a
            href={plansHref}
            onClick={handlePlansClick}
            className="px-3.5 py-1.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43] focus-visible:ring-offset-2"
          >
            Planes y precios
          </a>
        </div>
      </div>
    </header>
  );
};
