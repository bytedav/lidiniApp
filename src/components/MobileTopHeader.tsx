import React from 'react';
import { Bell, Menu } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { Button } from './ui/button';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from './ui/breadcrumb';
import { isPlainLeftClick, pathFromState } from '../routing/dashboardRoutes';

export interface HeaderBreadcrumbInfo {
  parent?: string;
  mobileParentShort?: string;
  title: string;
  expandSubmenuKey?: string;
}

export interface MobileTopHeaderProps {
  isAgentFlowsSubTab: boolean;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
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
  canViewPlans?: boolean;
}

export const MobileTopHeader: React.FC<MobileTopHeaderProps> = ({
  isAgentFlowsSubTab,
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
  canViewPlans = true,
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
      } sticky top-0 z-30 bg-background border-b border-slate-200/70 pt-[env(safe-area-inset-top)] md:pt-0 shrink-0`}
    >
      {/* Mobile Native Top Bar (< md): compact 48px height, 12px horizontal padding */}
      <div className="md:hidden h-12 px-3 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
        {/* Left: Hamburger Menu Button */}
        <div className="flex items-center justify-start">
          <Button
            ref={mobileMenuTriggerRef}
            type="button"
            variant="ghost"
            size="icon"
            onClick={onOpenMobileDrawer}
            aria-label="Abrir menú"
            aria-expanded={isMobileDrawerOpen}
            aria-controls="mobile-navigation-drawer"
            className="w-10 h-10 min-w-[40px] min-h-[40px] -ml-1.5 rounded-full text-slate-700 hover:bg-slate-200/60 active:bg-slate-200/80 active:scale-95 active:opacity-80 focus-visible:ring-[#164e43] focus-visible:ring-offset-1"
          >
            <Menu className="w-[22px] h-[22px] size-[22px]" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </div>

        {/* Center: Primary "Planes y precios" dark green bold pill */}
        <div className="flex items-center justify-center">
          {canViewPlans && (
            <Button
              asChild
              size="sm"
              className="px-3.5 py-1.5 min-h-[32px] h-auto rounded-full bg-[#164e43] hover:bg-[#123e35] active:bg-[#0f332c] text-white text-[12.5px] font-bold leading-none whitespace-nowrap shadow-xs focus-visible:ring-[#164e43] focus-visible:ring-offset-2"
            >
              <a href={plansHref} onClick={handlePlansClick}>
                Planes y precios
              </a>
            </Button>
          )}
        </div>

        {/* Right: Notifications Bell Button */}
        <div className="flex items-center justify-end">
          <Button
            ref={topNotificationsTriggerRef}
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleNotifications}
            aria-label="Notificaciones"
            aria-expanded={isNotificationsOpen && notifAnchor === 'topbar'}
            aria-controls="header-notifications-panel"
            className={`relative w-10 h-10 min-w-[40px] min-h-[40px] -mr-1.5 rounded-full active:bg-slate-200/80 active:scale-95 active:opacity-80 focus-visible:ring-[#164e43] focus-visible:ring-offset-1 ${
              isNotificationsOpen && notifAnchor === 'topbar'
                ? 'bg-slate-200/70 text-[#164e43] hover:text-[#164e43]'
                : 'text-slate-700 hover:bg-slate-200/60'
            }`}
          >
            <Bell className="w-[22px] h-[22px] size-[22px]" strokeWidth={1.75} aria-hidden="true" />
            {totalNotifCount > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className={`absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[9.5px] font-bold leading-none flex items-center justify-center ring-2 ring-background tabular-nums ${
                    hasStoreSpecificUnread ? 'animate-pulse' : ''
                  }`}
                >
                  {totalNotifCount > 99 ? '99+' : totalNotifCount}
                </span>
                <span className="sr-only">({totalNotifCount} sin leer)</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Desktop Top Header (>= md) */}
      <div className="hidden md:flex h-10 px-4 items-center justify-between gap-2">
        {/* Left: Breadcrumb / Title */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap gap-1.5 sm:gap-1.5">
              {headerBreadcrumb.parent && (
                <>
                  <BreadcrumbItem className="min-w-0">
                    <span className="text-[13px] font-medium text-slate-400 truncate">
                      {headerBreadcrumb.parent}
                    </span>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="text-slate-300 [&>svg]:size-3.5" />
                </>
              )}
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="text-[13.5px] sm:text-[14px] font-semibold text-slate-900 truncate">
                  {headerBreadcrumb.title}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </div>

        {/* Right: PWA Install + Planes y precios */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center empty:hidden">
            <PWAInstallButton variant="header" />
          </div>

          {canViewPlans && (
            <Button
              asChild
              size="xs"
              className="px-3 py-1 h-auto rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[11.5px] font-bold whitespace-nowrap shrink-0 shadow-2xs focus-visible:ring-[#164e43] focus-visible:ring-offset-2"
            >
              <a href={plansHref} onClick={handlePlansClick}>
                Planes y precios
              </a>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
};
