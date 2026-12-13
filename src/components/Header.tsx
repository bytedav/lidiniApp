import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { playNotificationSound } from '../utils/notificationSound';
import { formatPriceNumber } from '../utils/formatMoney';
import {
  PUSH_STATE_CHANGED_EVENT,
  disableStorePushNotifications,
  enableStorePushNotifications,
  getBrowserNotificationPermission,
  getPushStatusSnapshot,
  isPushBlockedByIframe,
  isPushManuallyDisabled,
  isPushNotificationSupported,
  requestBrowserNotificationPermission,
  sendTestPushNotification,
  showOrderNotificationViaSW,
  subscribeBrowserPermissionChanges,
} from '../services/pushNotificationService';
import {
  MenuInicioIcon,
  MenuConversacionesIcon,
  MenuRecordatoriosIcon,
  MenuPedidosIcon,
  MenuCajaIcon,
  MenuProductosIcon,
  MenuVendedorIcon,
  MenuPreguntasIcon,
  MenuMiWebIcon,
  MenuPromocionesIcon,
  MenuContactosIcon,
  MenuMetricasIcon,
  MenuCanalesIcon,
  MenuIntegracionesIcon,
  MenuAsesoriasIcon,
  MenuOpinionIcon,
  IoHelpCircleOutline,
  IoLogOutOutline,
  IoOpenOutline,
  IoWalletOutline,
  IoStorefrontOutline,
  IoChevronForwardOutline,
  IoChevronDownOutline,
  IoShieldCheckmarkOutline,
  IoEllipsisHorizontal,
  IoLogoWhatsapp,
  IoImagesOutline,
  IoCarOutline,
  IoCardOutline,
  IoSparklesOutline,
  IoGridOutline,
  IoSettingsOutline,
  IoKeyOutline,
  IoSchoolOutline,
  IoHeadsetOutline,
  IoHelpBuoyOutline,
  IoGiftOutline,
  IoFlaskOutline,
  IoAddOutline,
  IoNotificationsOutline,
  IoNotificationsOffOutline,
  IoSearchOutline,
  IoVolumeHighOutline,
  IoMoonOutline,
  IoSunnyOutline,
  IoSwapHorizontalOutline,
  IoCookieOutline,
  IoGlobeOutline,
  IoCloseOutline,
  IoRefreshOutline,
  IoNewspaperOutline,
  IoRocketOutline,
  IoMegaphoneOutline,
} from './Icons';
import { MainTabsNav, MainTabItem, defaultMainTabs } from './MainTabsNav';
import { MobileTopHeader } from './MobileTopHeader';
import { MobileNavigationDrawer } from './MobileNavigationDrawer';
import { PushNotificationsModal } from './PushNotificationsModal';
import { CookiePreferencesModal } from './CookiePreferencesModal';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { notifyAction } from './ActionToast';
import { TeamModulesConfig } from '../types';
import {
  adminPathFromTab,
  isPlainLeftClick,
  pathFromState,
} from '../routing/dashboardRoutes';
import { loadWorkspaceConfig, saveWorkspaceConfigSection } from '../services/workspaceConfigService';
import { usePrimaryStoreLink } from '../services/domainService';
import { resolveStorePermissions, StoreAccessRole } from '../utils/rolePermissions';
import { useStoreAnnouncements } from '../hooks/useStoreAnnouncements';
import { NEWS_BADGE_CONFIG } from '../services/saasPublicService';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from './ui/command';
import { Input } from './ui/input';
import { Kbd, KbdGroup } from './ui/kbd';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from './ui/popover';
import { Switch } from './ui/switch';
import { Spinner } from './ui/spinner';

export interface HeaderProps {
  activeTab: any;
  onTabChange: (tab: any) => void;
  getTabHref?: (tabId: string) => string | undefined;
  storeSlug?: string;
  storeName?: string;
  userEmail?: string;
  accountId?: string;
  lastSeenNewsAt?: string | null;
  onNewsSeen?: (seenAt: string) => void;
  onLogout: () => void;
  onOpenHelp?: () => void;
  balance?: number;
  pendingCount?: number;
  pendingOrdersCount?: number;
  pendingValidationCount?: number;
  notifyNewReceiptsEnabled?: boolean;
  onOpenValidationPayments?: () => void;
  onOpenBalance?: () => void;
  onNavigateToAdmin?: () => void;
  isAdminMode?: boolean;
  adminRole?: string;
  onNavigateToCatalog?: () => void;
  tabs?: MainTabItem[];
  className?: string;
  accessRole?: StoreAccessRole;
}

export interface DashboardLayoutProps extends HeaderProps {
  children: React.ReactNode;
  banner?: React.ReactNode;
  activeSubTab?: string;
  onSubTabChange?: (tab: string, subTab: string) => void;
  chatbotFilter?: 'all' | 'unattended' | 'sales';
  onChatbotFilterChange?: (filter: 'all' | 'unattended' | 'sales') => void;
  hideMobileBottomNav?: boolean;
  onOpenPlans?: () => void;
  onOpenFeedback?: () => void;
  onSwitchBusiness?: () => void;
  teamModules?: TeamModulesConfig;
  onUpdateTeamModules?: (patch: Partial<TeamModulesConfig>) => Promise<void> | void;
}

interface SidebarSubEntry {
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
  subItems?: SidebarSubEntry[];
}

interface SidebarEntry {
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
  subItems?: SidebarSubEntry[];
}

export const LidiniLogo: React.FC<{ className?: string; size?: number; showText?: boolean }> = ({
  className = '',
  size = 26,
  showText = true,
}) => {
  return (
    <div className={`flex items-center gap-2 font-black tracking-tight ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="text-[#10b981] shrink-0"
      >
        <path
          d="M5 14V11C5 9.89543 5.89543 9 7 9H25C26.1046 9 27 9.89543 27 11V14C27 15.6569 25.6569 17 24 17C22.3431 17 21 15.6569 21 14C21 15.6569 19.6569 17 18 17C16.3431 17 15 15.6569 15 14C15 15.6569 13.6569 17 12 17C10.3431 17 9 15.6569 9 14C9 15.6569 7.65685 17 6 17C4.34315 17 5 15.6569 5 14Z"
          fill="#10b981"
        />
        <path
          d="M7 17V24C7 25.1046 7.89543 26 9 26H23C24.1046 26 25 25.1046 25 24V17"
          stroke="#10b981"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path d="M13 26V20H19V26" fill="#10b981" />
      </svg>
      {showText && (
        <span className="text-xl sm:text-2xl font-black tracking-tight text-[#10b981]">
          LIDINI
        </span>
      )}
    </div>
  );
};

const SidebarToggleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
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

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  getTabHref,
  storeSlug,
  onLogout,
  onOpenHelp,
  balance = 0,
  pendingCount = 0,
  onOpenBalance,
  onNavigateToAdmin,
  isAdminMode = false,
  adminRole,
  onNavigateToCatalog,
  tabs,
  className = '',
}) => {
  void balance;
  const primaryStoreLink = usePrimaryStoreLink(storeSlug);
  return (
    <header className={`bg-background border-b border-slate-200/80 sticky top-0 z-30 ${className}`}>
      {/* Top utility row (< md mobile) */}
      <div className="max-w-[92.5rem] mx-auto px-3.5 sm:px-5 h-14 sm:h-16 flex items-center justify-between pt-[env(safe-area-inset-top)] md:pt-0">
        <div className="flex items-center gap-2 sm:gap-4">
          <LidiniLogo size={24} />

          {isAdminMode ? (
            <Badge
              variant="primary"
              appearance="light"
              className="px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wider"
            >
              {adminRole ? adminRole.toUpperCase() : 'ADMIN'}
            </Badge>
          ) : (
            <Button
              asChild
              variant="secondary"
              size="sm"
              className="min-h-11 md:min-h-8 h-auto px-3 py-1.5 text-xs sm:text-sm font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md border border-slate-200/80 whitespace-nowrap shrink-0 select-none"
            >
              <a
                href={primaryStoreLink.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>VER TIENDA</span>
                <IoOpenOutline className="size-4 text-slate-500 shrink-0" />
              </a>
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 text-base font-medium text-slate-700">
          {isAdminMode && onNavigateToCatalog && (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="min-h-11 md:min-h-8 h-auto px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs sm:text-sm border-slate-200 select-none"
            >
              <a
                href={pathFromState({ tab: 'inicio', subtab: 'general' })}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onNavigateToCatalog();
                }}
              >
                <IoStorefrontOutline className="size-5 md:size-4 text-[#164e43]" />
                <span className="hidden sm:inline">Mi Catálogo</span>
              </a>
            </Button>
          )}

          {!isAdminMode && (
            <Button
              type="button"
              variant="soft"
              size="sm"
              onClick={onOpenBalance}
              aria-label="Saldo"
              className="min-h-11 md:min-h-8 h-auto px-2.5 sm:px-3 py-1.5 rounded-lg font-bold text-xs sm:text-sm shadow-2xs group relative select-none"
              title={
                pendingCount > 0
                  ? `Tienes ${pendingCount} recarga(s) en proceso de evaluación`
                  : 'Ver saldo y realizar recargas'
              }
            >
              <IoWalletOutline className="size-5 md:size-4 text-emerald-700 group-hover:scale-110 transition-transform shrink-0" />
              <span className="hidden sm:inline font-bold tracking-wider text-xs text-emerald-800">SALDO</span>
              {pendingCount > 0 && (
                <Badge
                  variant="warning"
                  appearance="solid"
                  size="xs"
                  className="min-w-4.5 h-4.5 px-1 rounded-full animate-pulse shadow-xs"
                >
                  {pendingCount}
                </Badge>
              )}
            </Button>
          )}

          {!isAdminMode && onNavigateToAdmin && (
            <Button
              asChild
              size="sm"
              className="min-h-11 md:min-h-8 h-auto px-2.5 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#164034] text-white font-bold text-xs sm:text-sm shadow-xs select-none"
            >
              <a
                href={adminPathFromTab('resumen')}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onNavigateToAdmin();
                }}
                title="Panel Administrativo Central (/admin)"
              >
                <span className="font-bold text-xs tracking-wider">ADMIN</span>
              </a>
            </Button>
          )}

          <PWAInstallButton variant="header" />

          {!isAdminMode && onOpenHelp && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onOpenHelp}
              className="md:w-auto md:px-2 md:h-9 text-slate-700 hover:text-slate-900 select-none"
              title="Ayuda"
              aria-label="Ayuda"
            >
              <IoHelpCircleOutline className="size-5 text-slate-700" />
              <span className="hidden md:inline">Ayuda</span>
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onLogout}
            className="md:w-auto md:px-2 md:h-9 text-slate-700 hover:text-slate-900 select-none"
            title="Salir"
            aria-label="Salir"
          >
            <IoLogOutOutline className="size-5 text-slate-700" />
            <span className="hidden md:inline">Salir</span>
          </Button>
        </div>
      </div>

      <MainTabsNav
        activeTab={activeTab}
        onTabChange={onTabChange}
        getTabHref={getTabHref}
        tabs={tabs}
      />
    </header>
  );
};

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  banner,
  activeTab,
  activeSubTab,
  onTabChange,
  getTabHref,
  onSubTabChange,
  chatbotFilter = 'all',
  onChatbotFilterChange,
  hideMobileBottomNav = false,
  onOpenPlans,
  onOpenFeedback,
  onSwitchBusiness,
  teamModules,
  onUpdateTeamModules,
  storeSlug,
  storeName,
  userEmail,
  accountId,
  lastSeenNewsAt,
  onNewsSeen,
  onLogout,
  onOpenHelp,
  balance = 0,
  pendingCount = 0,
  pendingOrdersCount = 0,
  pendingValidationCount = 0,
  notifyNewReceiptsEnabled = false,
  onOpenValidationPayments,
  onOpenBalance,
  onNavigateToAdmin,
  isAdminMode = false,
  adminRole,
  onNavigateToCatalog,
  tabs,
  accessRole,
}) => {
  const perms = resolveStorePermissions(
    accessRole ? { currentUserAccessRole: accessRole } : null
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('lidini_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const [expandedSubmenus, setExpandedSubmenus] = useState<Record<string, boolean>>(
    (): Record<string, boolean> => {
      if (activeTab === 'configuracion') {
        if (
          activeSubTab === 'agente-personalidad' ||
          activeSubTab === 'agente-mensajes' ||
          activeSubTab === 'agente-flujos'
        ) {
          return { vendedor: true, 'agente-ai': true };
        }
        if (
          activeSubTab === 'informacion-general' ||
          activeSubTab === 'envios-plazos' ||
          activeSubTab === 'metodos-pago' ||
          activeSubTab === 'vendedor-recordatorios' ||
          activeSubTab === 'vendedor-faq'
        ) {
          return { vendedor: true };
        }
      }
      if (activeTab === 'chatbot' && activeSubTab?.startsWith('canal-')) {
        return { canales: true };
      }
      return {};
    }
  );

  const asideRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);

  const [collapsedFlyout, setCollapsedFlyout] = useState<{
    entryId: string;
    left: number;
  } | null>(null);
  const collapsedFlyoutRef = useRef<HTMLDivElement>(null);

  const [collapsedTooltip, setCollapsedTooltip] = useState<{
    label: string;
    top: number;
    left: number;
  } | null>(null);

  const [morePopover, setMorePopover] = useState<{ top: number; left: number } | null>(null);
  const morePopoverRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);

  const [isBusinessMenuOpen, setIsBusinessMenuOpen] = useState(false);

  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifTab, setNotifTab] = useState<'anuncios' | 'novedades'>('anuncios');
  const [notifAnchor, setNotifAnchor] = useState<'sidebar' | 'topbar'>('topbar');
  const notificationsPopoverRef = useRef<HTMLDivElement>(null);
  const notificationsTriggerRef = useRef<HTMLButtonElement>(null);
  const topNotificationsTriggerRef = useRef<HTMLButtonElement>(null);
  const [notificationSoundEnabled, setNotificationSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('lidini_notif_sound');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    'default' | 'granted' | 'denied' | 'unsupported'
  >(() => getBrowserNotificationPermission());
  const [pushSupported] = useState<boolean>(() => isPushNotificationSupported());
  const [pushBlockedByIframe, setPushBlockedByIframe] = useState<boolean>(() =>
    isPushBlockedByIframe()
  );
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(false);
  const [pushStatusLoaded, setPushStatusLoaded] = useState<boolean>(false);
  const [pushBusy, setPushBusy] = useState<boolean>(false);
  const [pushTestBusy, setPushTestBusy] = useState<boolean>(false);
  const [isPushModalOpen, setIsPushModalOpen] = useState<boolean>(false);
  const [isCookieModalOpen, setIsCookieModalOpen] = useState<boolean>(false);
  const hasAutoPromptedPushRef = useRef<boolean>(false);
  const lastSwPushReceivedAtRef = useRef<number>(0);

  const {
    announcements,
    storeAnnouncements,
    softwareUpdates,
    isLoadingAnnouncements,
    isRefreshingAnnouncements,
    unreadAnnouncementsCount,
    unreadStoreAnnouncementsCount,
    unreadSoftwareUpdatesCount,
    hasStoreSpecificUnread,
    loadAnnouncements,
  } = useStoreAnnouncements({
    storeId: accountId,
    storeSlug,
    lastSeenNewsAt,
    enabled: !isAdminMode && Boolean(accountId || storeSlug),
    isOpen: isNotificationsOpen,
    onNewsSeen,
  });

  useEffect(() => {
    if (!isNotificationsOpen) return;
    if (unreadStoreAnnouncementsCount > 0 || hasStoreSpecificUnread) {
      setNotifTab('anuncios');
    } else if (unreadSoftwareUpdatesCount > 0 && unreadStoreAnnouncementsCount === 0) {
      setNotifTab('novedades');
    } else if (storeAnnouncements.length === 0 && softwareUpdates.length > 0) {
      setNotifTab('novedades');
    }
  }, [
    isNotificationsOpen,
    unreadStoreAnnouncementsCount,
    unreadSoftwareUpdatesCount,
    hasStoreSpecificUnread,
    storeAnnouncements.length,
    softwareUpdates.length,
  ]);

  const activeBellItems = notifTab === 'anuncios' ? storeAnnouncements : softwareUpdates;
  const announcementsScrollRef = useRef<HTMLDivElement>(null);
  const shouldVirtualizeAnnouncements = isNotificationsOpen && activeBellItems.length > 10;
  const announcementsVirtualizer = useVirtualizer({
    count: shouldVirtualizeAnnouncements ? activeBellItems.length : 0,
    getScrollElement: () => announcementsScrollRef.current,
    estimateSize: () => 92,
    overscan: 6,
    getItemKey: (index) => activeBellItems[index]?.id ?? `${notifTab}-${index}`,
  });

  useEffect(() => {
    if (!shouldVirtualizeAnnouncements) return;
    const raf = window.requestAnimationFrame(() => announcementsVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [shouldVirtualizeAnnouncements, activeBellItems.length, notifTab, announcementsVirtualizer]);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [menuSearchQuery, setMenuSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);

  const [isTeamPopoverOpen, setIsTeamPopoverOpen] = useState(false);
  const teamTriggerRef = useRef<HTMLButtonElement>(null);

  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [pendingRemoveModule, setPendingRemoveModule] = useState<{
    key: 'showMiWebModule';
    label: string;
  } | null>(null);

  const effectiveTeamModules: TeamModulesConfig = {
    sellerActive: teamModules?.sellerActive ?? true,
    showMiWebModule: teamModules?.showMiWebModule ?? true,
  };

  const applyTeamModuleToggle = (
    key: keyof TeamModulesConfig,
    nextVal: boolean
  ) => {
    if (!perms.canEditStoreSettings) return;
    onUpdateTeamModules?.({ [key]: nextVal });
    if (key === 'showMiWebModule' && !nextVal && activeTab === 'mi-web') {
      navigateTo('inicio', 'general');
    }
  };

  const handleToggleTeamModule = (
    key: keyof TeamModulesConfig,
    nextVal: boolean,
    label?: string
  ) => {
    if (!perms.canEditStoreSettings) return;
    if (!nextVal && key === 'showMiWebModule') {
      setPendingRemoveModule({ key, label: label || 'Mi web' });
      return;
    }
    applyTeamModuleToggle(key, nextVal);
  };

  const triggerComingSoon = (label: string) => {
    notifyAction(`"${label}" estará disponible pronto`, 'pronto');
  };

  useEffect(() => {
    setCollapsedFlyout(null);
    setCollapsedTooltip(null);
    setMorePopover(null);
    setIsBusinessMenuOpen(false);
    setIsAccountMenuOpen(false);
    setIsNotificationsOpen(false);
    setIsTeamPopoverOpen(false);
    setIsMobileSheetOpen(false);
    if (activeTab === 'configuracion') {
      if (
        activeSubTab === 'agente-personalidad' ||
        activeSubTab === 'agente-mensajes' ||
        activeSubTab === 'agente-flujos'
      ) {
        setExpandedSubmenus((prev) =>
          prev.vendedor && prev['agente-ai'] ? prev : { vendedor: true, 'agente-ai': true }
        );
      } else if (
        activeSubTab === 'vendedor-resumen' ||
        activeSubTab === 'informacion-general' ||
        activeSubTab === 'envios-plazos' ||
        activeSubTab === 'metodos-pago' ||
        activeSubTab === 'vendedor-recordatorios' ||
        activeSubTab === 'vendedor-faq'
      ) {
        setExpandedSubmenus((prev) => (prev.vendedor ? prev : { vendedor: true }));
      }
    } else if (activeTab === 'chatbot' && activeSubTab?.startsWith('canal-')) {
      setExpandedSubmenus((prev) => (prev.canales ? prev : { canales: true }));
    }
  }, [activeTab, activeSubTab]);

  useEffect(() => {
    const handleSoundSync = () => {
      try {
        const saved = localStorage.getItem('lidini_notif_sound');
        setNotificationSoundEnabled(saved === null ? true : saved === 'true');
      } catch {
        // ignore
      }
    };
    window.addEventListener('lidini:notif-sound-changed', handleSoundSync);
    return () => window.removeEventListener('lidini:notif-sound-changed', handleSoundSync);
  }, []);

  useEffect(() => {
    if (isSearchOpen) {
      const id = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(id);
    } else {
      setMenuSearchQuery('');
    }
  }, [isSearchOpen]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if ((target as HTMLElement | null)?.closest?.('[data-popover-portal="true"]')) {
        return;
      }
      if (
        morePopoverRef.current &&
        !morePopoverRef.current.contains(target) &&
        moreTriggerRef.current &&
        !moreTriggerRef.current.contains(target)
      ) {
        setMorePopover(null);
      }
      if (
        notificationsPopoverRef.current &&
        !notificationsPopoverRef.current.contains(target) &&
        !(notificationsTriggerRef.current && notificationsTriggerRef.current.contains(target)) &&
        !(topNotificationsTriggerRef.current && topNotificationsTriggerRef.current.contains(target))
      ) {
        setIsNotificationsOpen(false);
      }
      if (
        collapsedFlyoutRef.current &&
        !collapsedFlyoutRef.current.contains(target) &&
        asideRef.current &&
        !asideRef.current.contains(target)
      ) {
        setCollapsedFlyout(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCollapsedFlyout(null);
        setMorePopover(null);
        setIsTeamPopoverOpen(false);
        setIsNotificationsOpen(false);
        setIsBusinessMenuOpen(false);
        setIsAccountMenuOpen(false);
        setIsSearchOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        setCollapsedFlyout(null);
        setCollapsedTooltip(null);
        setMorePopover(null);
        setIsTeamPopoverOpen(false);
        setIsBusinessMenuOpen(false);
        setIsAccountMenuOpen(false);
        setIsNotificationsOpen(false);
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Clamp "Más" popover vertically within viewport based on real rendered height
  useLayoutEffect(() => {
    if (!morePopover || !morePopoverRef.current) return;
    const clampPosition = () => {
      if (!morePopoverRef.current) return;
      const rect = morePopoverRef.current.getBoundingClientRect();
      const margin = 12;
      const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
      const triggerRect = moreTriggerRef.current?.getBoundingClientRect();
      const desiredTop = triggerRect
        ? Math.max(margin, triggerRect.bottom - rect.height)
        : morePopover.top;
      const clampedTop = Math.min(Math.max(margin, desiredTop), maxTop);
      if (Math.abs(clampedTop - morePopover.top) > 1) {
        setMorePopover((prev) => (prev ? { ...prev, top: clampedTop } : null));
      }
    };
    clampPosition();
    window.addEventListener('resize', clampPosition);
    return () => window.removeEventListener('resize', clampPosition);
  }, [morePopover]);

  useLayoutEffect(() => {
    if (sidebarCollapsed && navRef.current) {
      navRef.current.scrollTop = 0;
    }
  }, [sidebarCollapsed]);

  const toggleSidebar = () => {
    setCollapsedFlyout(null);
    setCollapsedTooltip(null);
    setMorePopover(null);
    setIsTeamPopoverOpen(false);
    setIsBusinessMenuOpen(false);
    setIsAccountMenuOpen(false);
    setIsNotificationsOpen(false);
    setIsSearchOpen(false);
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('lidini_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const navigateTo = (tab: string, subTab?: string) => {
    setCollapsedFlyout(null);
    setCollapsedTooltip(null);
    setMorePopover(null);
    setIsTeamPopoverOpen(false);
    setIsNotificationsOpen(false);
    if (subTab && onSubTabChange) {
      onSubTabChange(tab, subTab);
    } else {
      onTabChange(tab);
    }
  };

  const isDefaultStoreNav = !tabs;
  const isSellerConfigSubTab =
    activeSubTab === 'vendedor-resumen' ||
    activeSubTab === 'informacion-general' ||
    activeSubTab === 'envios-plazos' ||
    activeSubTab === 'metodos-pago' ||
    activeSubTab === 'agente-personalidad' ||
    activeSubTab === 'agente-mensajes' ||
    activeSubTab === 'agente-flujos' ||
    activeSubTab === 'vendedor-recordatorios' ||
    activeSubTab === 'vendedor-faq';
  const isAccountConfigSubTab =
    activeSubTab === 'cuenta' || activeSubTab === 'cuenta-api-keys';
  const isExtraChannelSubTab =
    activeTab === 'chatbot' && activeSubTab === 'canal-whatsapp';
  const isCatalogoVisualSubTab =
    activeTab === 'productos' && activeSubTab === 'catalogo-visual';

  const isWhiteSellerCanvas =
    isDefaultStoreNav &&
    activeTab === 'configuracion' &&
    (isSellerConfigSubTab || isAccountConfigSubTab);
  const isAgentFlowsSubTab =
    isDefaultStoreNav &&
    activeTab === 'configuracion' &&
    activeSubTab === 'agente-flujos';

  const sellerMobileLabel =
    activeSubTab === 'vendedor-resumen'
      ? 'Vendedor'
      : activeSubTab === 'informacion-general'
        ? 'Tu negocio'
        : activeSubTab === 'envios-plazos'
          ? 'Envíos y plazos'
          : activeSubTab === 'metodos-pago'
            ? 'Métodos de pago'
            : activeSubTab === 'agente-personalidad'
              ? 'Personalidad'
              : activeSubTab === 'agente-mensajes'
                ? 'Mensajes'
                : activeSubTab === 'agente-flujos'
                  ? 'Flujos y Reglas'
                  : activeSubTab === 'vendedor-recordatorios'
                    ? 'Recordatorios'
                    : 'Preguntas frecuentes';

  const hideUnifiedHeader =
    (activeTab === 'chatbot' && !isExtraChannelSubTab) ||
    (activeTab === 'inicio' && activeSubTab === 'pedidos') ||
    (activeTab === 'productos' && !isCatalogoVisualSubTab) ||
    activeTab === 'caja' ||
    activeTab === 'contactos';

  const headerBreadcrumb: {
    parent?: string;
    mobileParentShort?: string;
    title: string;
    expandSubmenuKey?: string;
  } = (() => {
    if (isDefaultStoreNav && activeTab === 'configuracion') {
      if (
        activeSubTab === 'agente-personalidad' ||
        activeSubTab === 'agente-mensajes' ||
        activeSubTab === 'agente-flujos'
      ) {
        return {
          parent: 'Vendedor · Agente AI',
          mobileParentShort: 'AI...',
          title: sellerMobileLabel,
          expandSubmenuKey: 'vendedor',
        };
      }
      if (activeSubTab === 'vendedor-resumen') {
        return {
          title: 'Vendedor',
          expandSubmenuKey: 'vendedor',
        };
      }
      if (isSellerConfigSubTab) {
        return {
          parent: 'Vendedor',
          mobileParentShort: 'Ve...',
          title: sellerMobileLabel,
          expandSubmenuKey: 'vendedor',
        };
      }
      if (activeSubTab === 'cuenta-api-keys') {
        return {
          parent: 'Más',
          mobileParentShort: 'Más',
          title: 'Claves API',
        };
      }
      if (activeSubTab === 'cuenta') {
        return {
          parent: 'Más',
          mobileParentShort: 'Más',
          title: 'Configuración',
        };
      }
    }
    if (isExtraChannelSubTab) {
      return {
        parent: 'Canales',
        mobileParentShort: 'Can...',
        title: 'WhatsApp',
        expandSubmenuKey: 'canales',
      };
    }
    if (isCatalogoVisualSubTab) {
      return {
        parent: 'Productos',
        mobileParentShort: 'Prod...',
        title: 'Catálogo visual',
        expandSubmenuKey: 'productos',
      };
    }
    if (activeTab === 'inicio' && activeSubTab === 'pedidos') {
      return { title: 'Pedidos' };
    }
    if (activeTab === 'inicio') return { title: 'Inicio' };
    if (activeTab === 'chatbot') return { title: 'Conversaciones' };
    if (activeTab === 'productos') return { title: 'Productos' };
    if (activeTab === 'promociones') return { title: 'Promociones' };
    if (activeTab === 'contactos') return { title: 'Contactos' };
    if (activeTab === 'reportes') return { title: 'Métricas' };
    if (activeTab === 'integraciones') return { title: 'Integraciones' };
    if (activeTab === 'planes') return { title: 'Planes y precios' };
    if (activeTab === 'promocionar') return { title: 'Promocionar' };
    return { title: 'Inicio' };
  })();

  const storeMenuGroups: {
    top: SidebarEntry[];
    equipo: SidebarEntry[];
    negocio: SidebarEntry[];
  } = {
    top: [
      {
        id: 'inicio',
        label: 'Inicio',
        href: pathFromState({ tab: 'inicio', subtab: 'general' }),
        icon: <MenuInicioIcon className="size-[1.375rem] md:size-[1.125rem]" />,
        isActive: activeTab === 'inicio' && activeSubTab !== 'pedidos',
        onClick: () => navigateTo('inicio', 'general'),
      },
      {
        id: 'conversaciones',
        label: 'Conversaciones',
        icon: <MenuConversacionesIcon className="size-[1.375rem] md:size-[1.125rem]" />,
        isActive: activeTab === 'chatbot' && !isExtraChannelSubTab,
        subItems: [
          {
            id: 'conv-todas',
            label: 'Todas',
            href: pathFromState({ tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' }),
            isActive:
              activeTab === 'chatbot' && !isExtraChannelSubTab && chatbotFilter === 'all',
            onClick: () => {
              onChatbotFilterChange?.('all');
              navigateTo('chatbot', 'inbox');
            },
          },
          {
            id: 'conv-no-atendidas',
            label: 'No atendidas',
            href: pathFromState({
              tab: 'chatbot',
              subtab: 'inbox',
              chatbotFilter: 'unattended',
            }),
            isActive:
              activeTab === 'chatbot' &&
              !isExtraChannelSubTab &&
              chatbotFilter === 'unattended',
            onClick: () => {
              onChatbotFilterChange?.('unattended');
              navigateTo('chatbot', 'inbox');
            },
          },
          {
            id: 'conv-ventas',
            label: 'Ventas',
            href: pathFromState({ tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'sales' }),
            isActive:
              activeTab === 'chatbot' &&
              !isExtraChannelSubTab &&
              chatbotFilter === 'sales',
            onClick: () => {
              onChatbotFilterChange?.('sales');
              navigateTo('chatbot', 'inbox');
            },
          },
        ],
      },
      {
        id: 'pedidos',
        label: 'Pedidos',
        icon: <MenuPedidosIcon className="size-[1.375rem] md:size-[1.125rem]" />,
        badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
        isActive: (activeTab === 'inicio' && activeSubTab === 'pedidos') || activeTab === 'caja',
        subItems: [
          {
            id: 'todos-pedidos',
            label: 'Todos los pedidos',
            href: pathFromState({ tab: 'inicio', subtab: 'pedidos' }),
            icon: <MenuPedidosIcon className="size-4" />,
            badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
            isActive: activeTab === 'inicio' && activeSubTab === 'pedidos',
            onClick: () => navigateTo('inicio', 'pedidos'),
          },
          {
            id: 'caja',
            label: 'Caja',
            href: pathFromState({ tab: 'caja' }),
            icon: <MenuCajaIcon className="size-4" />,
            isActive: activeTab === 'caja',
            onClick: () => navigateTo('caja'),
          },
        ],
      },
      {
        id: 'productos',
        label: 'Productos',
        icon: <MenuProductosIcon className="size-[1.375rem] md:size-[1.125rem]" />,
        isActive: activeTab === 'productos',
        subItems: [
          {
            id: 'mis-productos',
            label: 'Mis productos',
            href: pathFromState({ tab: 'productos', subtab: 'mis-productos' }),
            icon: <MenuProductosIcon className="size-4" />,
            isActive: activeTab === 'productos' && !isCatalogoVisualSubTab,
            onClick: () => navigateTo('productos', 'mis-productos'),
          },
          {
            id: 'catalogo-visual',
            label: 'Catálogo visual',
            href: pathFromState({ tab: 'productos', subtab: 'catalogo-visual' }),
            icon: <IoImagesOutline className="size-4" />,
            isActive: isCatalogoVisualSubTab,
            onClick: () => navigateTo('productos', 'catalogo-visual'),
          },
        ],
      },
    ],
    equipo: perms.canAccessSeller
      ? [
          {
            id: 'vendedor',
            label: 'Vendedor',
            href: pathFromState({ tab: 'configuracion', subtab: 'vendedor-resumen' }),
            icon: <MenuVendedorIcon className="size-[1.375rem] md:size-[1.125rem]" />,
            isActive: activeTab === 'configuracion' && isSellerConfigSubTab,
            rightIcon: !effectiveTeamModules.sellerActive ? (
              <Badge variant="warning" appearance="light" size="xs" className="rounded-full leading-none">
                Pausado
              </Badge>
            ) : undefined,
            onClick: () => navigateTo('configuracion', 'vendedor-resumen'),
            subItems: [
              {
                id: 'tu-negocio',
                label: 'Tu negocio',
                href: pathFromState({ tab: 'configuracion', subtab: 'informacion-general' }),
                icon: <IoStorefrontOutline className="size-4" />,
                isActive: activeTab === 'configuracion' && activeSubTab === 'informacion-general',
                onClick: () => navigateTo('configuracion', 'informacion-general'),
              },
              {
                id: 'envios-plazos',
                label: 'Envíos y plazos',
                href: pathFromState({ tab: 'configuracion', subtab: 'envios-plazos' }),
                icon: <IoCarOutline className="size-4" />,
                isActive: activeTab === 'configuracion' && activeSubTab === 'envios-plazos',
                onClick: () => navigateTo('configuracion', 'envios-plazos'),
              },
              {
                id: 'metodos-pago',
                label: 'Métodos de pago',
                href: pathFromState({ tab: 'configuracion', subtab: 'metodos-pago' }),
                icon: <IoCardOutline className="size-4" />,
                isActive: activeTab === 'configuracion' && activeSubTab === 'metodos-pago',
                onClick: () => navigateTo('configuracion', 'metodos-pago'),
              },
              {
                id: 'agente-ai',
                label: 'Agente AI',
                icon: <MenuVendedorIcon className="size-4" />,
                isActive:
                  activeTab === 'configuracion' &&
                  (activeSubTab === 'agente-personalidad' ||
                    activeSubTab === 'agente-mensajes' ||
                    activeSubTab === 'agente-flujos'),
                subItems: [
                  {
                    id: 'agente-ai-personalidad',
                    label: 'Personalidad',
                    href: pathFromState({ tab: 'configuracion', subtab: 'agente-personalidad' }),
                    isActive:
                      activeTab === 'configuracion' && activeSubTab === 'agente-personalidad',
                    onClick: () => navigateTo('configuracion', 'agente-personalidad'),
                  },
                  {
                    id: 'agente-ai-mensajes',
                    label: 'Mensajes',
                    href: pathFromState({ tab: 'configuracion', subtab: 'agente-mensajes' }),
                    isActive:
                      activeTab === 'configuracion' && activeSubTab === 'agente-mensajes',
                    onClick: () => navigateTo('configuracion', 'agente-mensajes'),
                  },
                  {
                    id: 'agente-ai-flujos',
                    label: 'Flujos y Reglas',
                    href: pathFromState({ tab: 'configuracion', subtab: 'agente-flujos' }),
                    isActive:
                      activeTab === 'configuracion' && activeSubTab === 'agente-flujos',
                    onClick: () => navigateTo('configuracion', 'agente-flujos'),
                  },
                ],
              },
              {
                id: 'vendedor-recordatorios',
                label: 'Recordatorios',
                href: pathFromState({ tab: 'configuracion', subtab: 'vendedor-recordatorios' }),
                icon: <MenuRecordatoriosIcon className="size-4" />,
                badgeText: 'Nuevo',
                isActive:
                  activeTab === 'configuracion' && activeSubTab === 'vendedor-recordatorios',
                onClick: () => navigateTo('configuracion', 'vendedor-recordatorios'),
              },
              {
                id: 'preguntas-frecuentes',
                label: 'Preguntas frecuentes',
                href: pathFromState({ tab: 'configuracion', subtab: 'vendedor-faq' }),
                icon: <MenuPreguntasIcon className="size-4" />,
                isActive: activeTab === 'configuracion' && activeSubTab === 'vendedor-faq',
                onClick: () => navigateTo('configuracion', 'vendedor-faq'),
              },
            ],
          },
          ...(perms.canAccessMiWeb && effectiveTeamModules.showMiWebModule
            ? [
                {
                  id: 'mi-web',
                  label: 'Mi web',
                  href: pathFromState({ tab: 'mi-web' }),
                  icon: <MenuMiWebIcon className="size-[1.375rem] md:size-[1.125rem]" />,
                  isActive: activeTab === 'mi-web',
                  onClick: () => navigateTo('mi-web'),
                } satisfies SidebarEntry,
              ]
            : []),
        ]
      : [],
    negocio: [
      ...(perms.canAccessPromotions
        ? [
            {
              id: 'promociones',
              label: 'Promociones',
              href: pathFromState({ tab: 'promociones' }),
              icon: <MenuPromocionesIcon className="size-[1.375rem] md:size-[1.125rem]" />,
              isActive: activeTab === 'promociones',
              onClick: () => navigateTo('promociones'),
            } satisfies SidebarEntry,
          ]
        : []),
      {
        id: 'contactos',
        label: 'Contactos',
        href: pathFromState({ tab: 'contactos' }),
        icon: <MenuContactosIcon className="size-[1.375rem] md:size-[1.125rem]" />,
        isActive: activeTab === 'contactos',
        onClick: () => navigateTo('contactos'),
      },
      ...(perms.canAccessReports
        ? [
            {
              id: 'metricas',
              label: 'Métricas',
              href: pathFromState({ tab: 'reportes' }),
              icon: <MenuMetricasIcon className="size-[1.375rem] md:size-[1.125rem]" />,
              isActive: activeTab === 'reportes',
              onClick: () => navigateTo('reportes'),
            } satisfies SidebarEntry,
          ]
        : []),
      ...(perms.canAccessWhatsappChannel
        ? [
            {
              id: 'canales',
              label: 'Canales',
              icon: <MenuCanalesIcon className="size-[1.375rem] md:size-[1.125rem]" />,
              isActive: isExtraChannelSubTab,
              rightIcon: <IoLogoWhatsapp className="size-4 text-[#16a34a]" />,
              subItems: [
                {
                  id: 'canal-whatsapp',
                  label: 'WhatsApp',
                  href: pathFromState({ tab: 'chatbot', subtab: 'canal-whatsapp' }),
                  icon: <IoLogoWhatsapp className="size-4 text-[#16a34a]" />,
                  rightDotColor: 'bg-[#10b981]',
                  isActive: activeTab === 'chatbot' && activeSubTab === 'canal-whatsapp',
                  onClick: () => navigateTo('chatbot', 'canal-whatsapp'),
                },
              ],
            } satisfies SidebarEntry,
          ]
        : []),
      ...(perms.canAccessIntegrations
        ? [
            {
              id: 'integraciones',
              label: 'Integraciones',
              href: pathFromState({ tab: 'integraciones' }),
              icon: <MenuIntegracionesIcon className="size-[1.375rem] md:size-[1.125rem]" />,
              isActive: activeTab === 'integraciones',
              onClick: () => navigateTo('integraciones'),
            } satisfies SidebarEntry,
          ]
        : []),
    ],
  };

  const adminEntries: SidebarEntry[] = (tabs || defaultMainTabs).map((t) => ({
    id: t.id,
    label: t.label,
    href: getTabHref?.(t.id),
    icon: t.icon,
    badge: t.badge,
    isActive: activeTab === t.id,
    onClick: () => onTabChange(t.id),
  }));

  const toggleNotificationSound = () => {
    const next = !notificationSoundEnabled;
    setNotificationSoundEnabled(next);
    try {
      localStorage.setItem('lidini_notif_sound', String(next));
      window.dispatchEvent(new CustomEvent('lidini:notif-sound-changed', { detail: { enabled: next } }));
    } catch {
      // ignore
    }
    if (storeSlug) {
      const ws = loadWorkspaceConfig(storeSlug, { storeName });
      saveWorkspaceConfigSection(storeSlug, 'business', {
        ...ws.business,
        notifications: {
          ...ws.business.notifications,
          soundEnabled: next,
        },
      });
    }
    if (next) {
      playNotificationSound('success', true);
    }
  };

  const refreshPushState = async () => {
    const snap = await getPushStatusSnapshot(accountId);
    setBrowserNotifPermission(snap.permission);
    setPushSubscribed(snap.subscribed);
    setPushBlockedByIframe(snap.blockedByIframe);
    setPushStatusLoaded(true);
  };

  useEffect(() => {
    hasAutoPromptedPushRef.current = false;
    setPushStatusLoaded(false);
    void refreshPushState();
    const onPushChanged = () => {
      void refreshPushState();
    };
    window.addEventListener(PUSH_STATE_CHANGED_EVENT, onPushChanged);
    const unsubPermChanges = subscribeBrowserPermissionChanges(onPushChanged);

    let onSwMessage: ((ev: MessageEvent) => void) | undefined;
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      onSwMessage = (ev: MessageEvent) => {
        if (
          ev.data?.type === 'LIDINI_PUSH_RECEIVED' &&
          (ev.data?.payload?.type === 'order.created' ||
            ev.data?.payload?.type === 'receipt.received')
        ) {
          lastSwPushReceivedAtRef.current = Date.now();
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      window.removeEventListener(PUSH_STATE_CHANGED_EVENT, onPushChanged);
      unsubPermChanges();
      if (onSwMessage && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  useEffect(() => {
    if (isNotificationsOpen) {
      void refreshPushState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNotificationsOpen]);

  useEffect(() => {
    if (
      isAdminMode ||
      !accountId ||
      !pushStatusLoaded ||
      !pushSupported ||
      pushBlockedByIframe ||
      pushSubscribed ||
      isPushManuallyDisabled() ||
      hasAutoPromptedPushRef.current
    ) {
      return;
    }
    if (browserNotifPermission !== 'default' && browserNotifPermission !== 'granted') {
      return;
    }
    try {
      const dismissedAt = Number(localStorage.getItem('lidini_push_prompt_dismissed_at') || 0);
      if (dismissedAt && Date.now() - dismissedAt < 7 * 24 * 60 * 60 * 1000) {
        return;
      }
    } catch {
      // ignore storage errors
    }

    const timer = window.setTimeout(() => {
      if (hasAutoPromptedPushRef.current) return;
      if (
        isNotificationsOpen ||
        isSearchOpen ||
        isMobileSheetOpen ||
        isBusinessMenuOpen ||
        isAccountMenuOpen ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        return;
      }
      hasAutoPromptedPushRef.current = true;
      setIsPushModalOpen(true);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    isAdminMode,
    accountId,
    pushStatusLoaded,
    pushSupported,
    pushSubscribed,
    browserNotifPermission,
    isNotificationsOpen,
    isSearchOpen,
    isMobileSheetOpen,
    isBusinessMenuOpen,
    isAccountMenuOpen,
  ]);

  const prevOrdersCountRef = useRef<number | null>(null);
  const prevValidationCountRef = useRef<number | null>(null);
  const prevPendingCountRef = useRef<number | null>(null);
  useEffect(() => {
    if (prevOrdersCountRef.current === null) {
      prevOrdersCountRef.current = pendingOrdersCount;
    } else if (pendingOrdersCount > prevOrdersCountRef.current) {
      prevOrdersCountRef.current = pendingOrdersCount;
      if (notificationSoundEnabled) {
        playNotificationSound('order');
      }
      const receivedPushRecently = Date.now() - lastSwPushReceivedAtRef.current < 15_000;
      if (!receivedPushRecently && browserNotifPermission === 'granted') {
        void showOrderNotificationViaSW({
          title: 'Nuevo pedido pendiente en Lidini',
          body: `Tienes ${pendingOrdersCount} pedido${pendingOrdersCount === 1 ? '' : 's'} por validar.`,
          tag: `lidini-pending-orders-${accountId || 'panel'}`,
          url: pathFromState({ tab: 'inicio', subtab: 'pedidos' }),
        });
      }
    } else {
      prevOrdersCountRef.current = pendingOrdersCount;
    }

    if (prevValidationCountRef.current === null) {
      prevValidationCountRef.current = pendingValidationCount;
    } else if (notifyNewReceiptsEnabled && pendingValidationCount > prevValidationCountRef.current) {
      prevValidationCountRef.current = pendingValidationCount;
      if (notificationSoundEnabled) {
        playNotificationSound('order');
      }
      const receivedPushRecently = Date.now() - lastSwPushReceivedAtRef.current < 15_000;
      if (!receivedPushRecently && browserNotifPermission === 'granted') {
        void showOrderNotificationViaSW({
          title: 'Comprobante por validar',
          body: `Tienes ${pendingValidationCount} pago${pendingValidationCount === 1 ? '' : 's'} esperando validación.`,
          tag: `lidini-validation-payments-${accountId || 'panel'}`,
          url: pathFromState({
            tab: 'inicio',
            subtab: 'pedidos',
            ordersView: 'table',
            ordersTab: 'pagos-por-validar',
          }),
        });
      }
    } else {
      prevValidationCountRef.current = pendingValidationCount;
    }

    if (prevPendingCountRef.current === null) {
      prevPendingCountRef.current = pendingCount;
    } else if (pendingCount > prevPendingCountRef.current) {
      prevPendingCountRef.current = pendingCount;
      if (notificationSoundEnabled) {
        playNotificationSound('info');
      }
    } else {
      prevPendingCountRef.current = pendingCount;
    }
  }, [
    pendingOrdersCount,
    pendingValidationCount,
    notifyNewReceiptsEnabled,
    pendingCount,
    notificationSoundEnabled,
    browserNotifPermission,
    accountId,
  ]);

  const handleActivateBrowserPush = async (): Promise<boolean> => {
    if (pushBusy) return false;
    if (!pushSupported) {
      setBrowserNotifPermission('unsupported');
      return false;
    }
    if (isPushBlockedByIframe()) {
      setPushBlockedByIframe(true);
      setIsPushModalOpen(true);
      return false;
    }
    setPushBusy(true);
    try {
      if (!accountId) {
        const result = await requestBrowserNotificationPermission();
        setBrowserNotifPermission(result);
        setPushBlockedByIframe(false);
        if (result === 'granted') {
          notifyAction('Notificaciones activadas en este dispositivo', 'success');
          return true;
        }
        if (result === 'denied') {
          notifyAction('Permiso de notificaciones bloqueado en el navegador', 'error');
        }
        return false;
      }

      const snap = await enableStorePushNotifications(accountId);
      setBrowserNotifPermission(snap.permission);
      setPushSubscribed(snap.subscribed);
      setPushBlockedByIframe(snap.blockedByIframe);
      if (snap.blockedByIframe) {
        setIsPushModalOpen(true);
        return false;
      }
      if (snap.permission === 'granted' && snap.subscribed) {
        notifyAction('Alertas push de nuevos pedidos activadas', 'success');
        return true;
      }
      if (snap.permission === 'denied') {
        notifyAction('Permiso de notificaciones bloqueado en el navegador', 'error');
      }
      return false;
    } catch (err: any) {
      notifyAction(err?.message || 'No se pudieron activar las notificaciones push', 'error');
      return false;
    } finally {
      setPushBusy(false);
    }
  };

  const handleToggleBrowserPush = async () => {
    if (pushBusy) return;
    if (!pushSupported) {
      setBrowserNotifPermission('unsupported');
      return;
    }
    if (browserNotifPermission === 'granted' && pushSubscribed) {
      setPushBusy(true);
      try {
        await disableStorePushNotifications(accountId);
        setPushSubscribed(false);
        notifyAction('Notificaciones push desactivadas en este dispositivo', 'info');
      } catch (err: any) {
        notifyAction(err?.message || 'No se pudieron desactivar las notificaciones push', 'error');
      } finally {
        setPushBusy(false);
      }
      return;
    }
    await handleActivateBrowserPush();
  };

  const handleSendTestPush = async () => {
    if (!accountId || pushTestBusy) return;
    setPushTestBusy(true);
    try {
      const res = await sendTestPushNotification(accountId, true);
      if (res.sent > 0) {
        notifyAction('Notificación push de prueba enviada', 'success');
      } else {
        await showOrderNotificationViaSW({
          title: `Prueba de alertas · ${storeName || 'Lidini'}`,
          body: 'Las notificaciones en tiempo real para nuevos pedidos están activas en este dispositivo.',
          tag: `lidini-push-test-${accountId}`,
          url: pathFromState({ tab: 'inicio', subtab: 'pedidos' }),
        });
        notifyAction('Aviso local enviado mediante el Service Worker', 'info');
      }
    } catch (err: any) {
      notifyAction(err?.message || 'No se pudo enviar la notificación de prueba', 'error');
    } finally {
      setPushTestBusy(false);
    }
  };

  const allSidebarEntries: SidebarEntry[] = isDefaultStoreNav
    ? [...storeMenuGroups.top, ...storeMenuGroups.equipo, ...storeMenuGroups.negocio]
    : adminEntries;

  const activeCollapsedFlyoutEntry = collapsedFlyout
    ? allSidebarEntries.find((item) => item.id === collapsedFlyout.entryId) || null
    : null;

  interface SearchMenuResult {
    id: string;
    label: string;
    href?: string;
    group?: string;
    icon?: React.ReactNode;
    comingSoon?: boolean;
    badgeText?: string;
    onSelect: () => void;
  }

  const normalizedQuery = menuSearchQuery.trim().toLowerCase();
  const searchableItems: SearchMenuResult[] = [];
  const topCommandNavItems: SearchMenuResult[] = [];

  allSidebarEntries.forEach((entry) => {
    const defaultSubAction =
      entry.id === 'conversaciones'
        ? () => {
            onChatbotFilterChange?.('all');
            navigateTo('chatbot', 'inbox');
          }
        : entry.id === 'pedidos'
          ? () => navigateTo('inicio', 'pedidos')
          : entry.id === 'productos'
            ? () => navigateTo('productos', 'mis-productos')
            : entry.id === 'vendedor'
              ? () => navigateTo('configuracion', 'vendedor-resumen')
              : entry.id === 'canales'
                ? () => navigateTo('chatbot', 'canal-whatsapp')
                : undefined;

    const entryDefaultHref =
      entry.href ||
      (entry.id === 'conversaciones'
        ? pathFromState({ tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' })
        : entry.id === 'pedidos'
          ? pathFromState({ tab: 'inicio', subtab: 'pedidos' })
          : entry.id === 'productos'
            ? pathFromState({ tab: 'productos', subtab: 'mis-productos' })
            : entry.id === 'canales'
              ? pathFromState({ tab: 'chatbot', subtab: 'canal-whatsapp' })
              : undefined);

    if (entry.onClick || entry.comingSoon || defaultSubAction) {
      const entryItem: SearchMenuResult = {
        id: entry.id,
        label: entry.label,
        href: entryDefaultHref,
        icon: entry.icon,
        comingSoon: entry.comingSoon,
        badgeText: entry.badgeText,
        onSelect: () => {
          if (entry.comingSoon) {
            triggerComingSoon(entry.label);
            return;
          }
          if (entry.onClick) {
            entry.onClick();
          } else {
            defaultSubAction?.();
          }
          setIsSearchOpen(false);
        },
      };
      topCommandNavItems.push(entryItem);
      if (entry.onClick || entry.comingSoon) {
        searchableItems.push(entryItem);
      }
    }

    entry.subItems?.forEach((sub) => {
      if (sub.subItems && sub.subItems.length > 0) {
        sub.subItems.forEach((nested) => {
          searchableItems.push({
            id: nested.id,
            label: nested.label,
            href: nested.href,
            group: `${entry.label} · ${sub.label}`,
            icon: sub.icon,
            comingSoon: nested.comingSoon,
            badgeText: nested.badgeText,
            onSelect: () => {
              if (nested.comingSoon || !nested.onClick) {
                triggerComingSoon(nested.label);
                return;
              }
              nested.onClick();
              setIsSearchOpen(false);
            },
          });
        });
      } else {
        searchableItems.push({
          id: sub.id,
          label: sub.label,
          href: sub.href,
          group: entry.label,
          icon: sub.icon || entry.icon,
          comingSoon: sub.comingSoon,
          badgeText: sub.badgeText,
          onSelect: () => {
            if (sub.comingSoon || !sub.onClick) {
              triggerComingSoon(sub.label);
              return;
            }
            sub.onClick();
            setIsSearchOpen(false);
          },
        });
      }
    });
  });

  if (isDefaultStoreNav) {
    const extraNavItems: SearchMenuResult[] = [
      ...(perms.canAccessAccountSettings
        ? [
            {
              id: 'search-configuracion',
              label: 'Configuración',
              href: pathFromState({
                tab: 'configuracion',
                subtab: 'cuenta',
                businessConfigTab: 'cuenta',
              }),
              group: 'Más',
              icon: <IoSettingsOutline className="size-[1.125rem]" />,
              onSelect: () => {
                navigateTo('configuracion', 'cuenta');
                setIsSearchOpen(false);
              },
            },
          ]
        : []),
      ...(perms.canManageApiKeys
        ? [
            {
              id: 'search-api-keys',
              label: 'Claves API',
              href: pathFromState({
                tab: 'configuracion',
                subtab: 'cuenta-api-keys',
                businessConfigTab: 'api_keys',
              }),
              group: 'Más',
              icon: <IoKeyOutline className="size-[1.125rem]" />,
              onSelect: () => {
                navigateTo('configuracion', 'cuenta-api-keys');
                setIsSearchOpen(false);
              },
            },
          ]
        : []),
      ...(perms.canAccessHelpSupport
        ? [
            {
              id: 'search-tutoriales',
              label: 'Tutoriales',
              href: pathFromState({ tab: 'tutoriales' }),
              group: 'Más',
              icon: <IoSchoolOutline className="size-[1.125rem]" />,
              onSelect: () => {
                setIsSearchOpen(false);
                navigateTo('tutoriales');
              },
            },
            {
              id: 'search-blog',
              label: 'Blog',
              href: pathFromState({ tab: 'blog' }),
              group: 'Más',
              icon: <IoNewspaperOutline className="size-[1.125rem]" />,
              onSelect: () => {
                setIsSearchOpen(false);
                navigateTo('blog');
              },
            },
          ]
        : []),
      ...(perms.canAccessHelpSupport && onOpenHelp
        ? [
            {
              id: 'search-centro-ayuda',
              label: 'Centro de ayuda',
              group: 'Más',
              icon: <IoHeadsetOutline className="size-[1.125rem]" />,
              onSelect: () => {
                setIsSearchOpen(false);
                onOpenHelp();
              },
            },
          ]
        : []),
      ...(onOpenFeedback
        ? [
            {
              id: 'search-opinion',
              label: 'Danos tu opinión',
              group: 'Más',
              icon: <MenuOpinionIcon className="size-[1.125rem]" />,
              onSelect: () => {
                setIsSearchOpen(false);
                onOpenFeedback();
              },
            },
          ]
        : []),
      ...(perms.canManageBilling
        ? [
            {
              id: 'search-planes',
              label: 'Planes y precios',
              href: pathFromState({ tab: 'planes' }),
              icon: <MenuPromocionesIcon className="size-[1.125rem]" />,
              onSelect: () => {
                setIsSearchOpen(false);
                if (onOpenPlans) {
                  onOpenPlans();
                } else {
                  navigateTo('planes');
                }
              },
            },
          ]
        : []),
    ];
    searchableItems.push(...extraNavItems);
    topCommandNavItems.push(...extraNavItems);
  }

  const filteredSearchResults = normalizedQuery
    ? searchableItems.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          (item.group && item.group.toLowerCase().includes(normalizedQuery))
      )
    : [];

  const quickActionsAll: SearchMenuResult[] =
    isDefaultStoreNav && perms.canManageCrmStructure
      ? [
          {
            id: 'quick-importar-csv',
            label: 'Importar CSV',
            href: pathFromState({ tab: 'contactos' }),
            onSelect: () => {
              navigateTo('contactos');
              setIsSearchOpen(false);
            },
          },
        ]
      : [];

  const commandQuickActions = normalizedQuery
    ? quickActionsAll.filter((item) => item.label.toLowerCase().includes(normalizedQuery))
    : quickActionsAll;

  const commandNavItems = normalizedQuery ? filteredSearchResults : topCommandNavItems;

  const effectiveValidationNotifCount = notifyNewReceiptsEnabled ? pendingValidationCount : 0;
  const effectivePendingRechargeCount = perms.canManageBilling ? pendingCount : 0;
  const totalNotifCount =
    pendingOrdersCount + effectiveValidationNotifCount + effectivePendingRechargeCount + unreadAnnouncementsCount;

  const showCollapsedTooltip = (label: string, el: HTMLElement) => {
    if (!sidebarCollapsed) return;
    const rect = el.getBoundingClientRect();
    setCollapsedTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 10,
    });
  };

  const hideCollapsedTooltip = () => {
    setCollapsedTooltip(null);
  };

  const toggleCollapsedFlyout = (entry: SidebarEntry, el: HTMLElement) => {
    setMorePopover(null);
    setCollapsedTooltip(null);
    if (!sidebarCollapsed || !entry.subItems || entry.subItems.length === 0) {
      setCollapsedFlyout(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const clampedLeft = Math.max(12, Math.min(rect.right + 10, window.innerWidth - 276));
    setCollapsedFlyout((prev) =>
      prev && prev.entryId === entry.id
        ? null
        : {
            entryId: entry.id,
            left: clampedLeft,
          }
    );
  };

  const toggleMorePopover = (el: HTMLElement) => {
    setCollapsedFlyout(null);
    setCollapsedTooltip(null);
    if (morePopover) {
      setMorePopover(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const estimatedHeight = 520;
    const top = Math.max(12, Math.min(rect.bottom - estimatedHeight, window.innerHeight - estimatedHeight - 12));
    const left = Math.max(12, Math.min(rect.right + 10, window.innerWidth - 268));
    setMorePopover({
      top,
      left,
    });
  };

  const renderProntoBadge = (text = 'Pronto') => (
    <Badge
      variant="primary"
      appearance="light"
      size="xs"
      className="px-2 py-0.5 rounded-full text-xs md:text-[0.6875rem] leading-none shrink-0"
    >
      {text}
    </Badge>
  );

  const renderSidebarEntry = (entry: SidebarEntry) => {
    const hasSubItems = Boolean(entry.subItems && entry.subItems.length > 0);
    const isSubmenuOpen = !sidebarCollapsed && hasSubItems && Boolean(expandedSubmenus[entry.id]);
    const isCollapsedFlyoutOpen = sidebarCollapsed && collapsedFlyout?.entryId === entry.id;
    const useMainAnchor =
      Boolean(entry.href) &&
      !entry.comingSoon &&
      !(sidebarCollapsed && hasSubItems);

    const handleMainActivate = (
      e: React.MouseEvent<HTMLElement>,
      allowMiddleClick: boolean
    ) => {
      if (allowMiddleClick && !isPlainLeftClick(e)) return;
      if (allowMiddleClick) e.preventDefault();
      hideCollapsedTooltip();
      if (entry.comingSoon) {
        setCollapsedFlyout(null);
        setMorePopover(null);
        triggerComingSoon(entry.label);
        return;
      }
      if (sidebarCollapsed && hasSubItems) {
        toggleCollapsedFlyout(entry, e.currentTarget);
        return;
      }
      if (!sidebarCollapsed && hasSubItems) {
        setExpandedSubmenus((prev) => {
          const shouldOpen = entry.onClick && !entry.isActive ? true : !prev[entry.id];
          return shouldOpen ? { [entry.id]: true } : {};
        });
        entry.onClick?.();
        return;
      }
      if (entry.onClick) {
        setExpandedSubmenus({});
        entry.onClick();
      }
    };

    const mainTriggerClass = `flex items-center cursor-pointer min-w-0 select-none ${
      sidebarCollapsed
        ? 'justify-center w-9 h-8'
        : 'flex-1 gap-2 px-2.5 py-1.5 text-[0.8125rem] text-left'
    }`;

    const mainTriggerInner = (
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
        {!sidebarCollapsed && <span className="truncate">{entry.label}</span>}
      </>
    );

    return (
      <div key={entry.id} className={sidebarCollapsed ? '' : 'space-y-0'}>
        <div
          className={`w-full flex items-center transition-colors rounded-xl ${
            sidebarCollapsed
              ? 'justify-center w-9 h-8 mx-auto relative'
              : 'justify-between gap-1'
          } ${
            entry.isActive || isCollapsedFlyoutOpen
              ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
              : entry.comingSoon
                ? 'text-slate-400 hover:text-slate-600 hover:bg-white/60 font-medium'
                : 'text-slate-700 hover:text-slate-950 hover:bg-white/85 font-medium'
          }`}
        >
          {useMainAnchor ? (
            <a
              href={entry.href}
              onMouseEnter={(e) => showCollapsedTooltip(entry.label, e.currentTarget)}
              onMouseLeave={hideCollapsedTooltip}
              onClick={(e) => handleMainActivate(e, true)}
              aria-label={entry.label}
              className={mainTriggerClass}
            >
              {mainTriggerInner}
            </a>
          ) : (
            <button
              type="button"
              onMouseEnter={(e) => showCollapsedTooltip(entry.label, e.currentTarget)}
              onMouseLeave={hideCollapsedTooltip}
              onClick={(e) => handleMainActivate(e, false)}
              aria-label={entry.label}
              className={mainTriggerClass}
            >
              {mainTriggerInner}
            </button>
          )}

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => {
                if (entry.comingSoon) {
                  triggerComingSoon(entry.label);
                  return;
                }
                if (hasSubItems) {
                  setExpandedSubmenus((prev) => (prev[entry.id] ? {} : { [entry.id]: true }));
                } else if (entry.onClick) {
                  setExpandedSubmenus({});
                  entry.onClick();
                }
              }}
              aria-label={entry.label}
              className="pr-2.5 py-1 flex items-center gap-1.5 shrink-0 cursor-pointer select-none"
            >
              {typeof entry.badge === 'number' && entry.badge > 0 && (
                <span className="px-1.5 py-0.5 text-[0.6875rem] font-bold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80 rounded-full leading-none tabular-nums">
                  {entry.badge}
                </span>
              )}
              {entry.badgeText && renderProntoBadge(entry.badgeText)}
              {entry.rightIcon && (
                <span className="shrink-0 flex items-center">{entry.rightIcon}</span>
              )}
              {hasSubItems &&
                (isSubmenuOpen ? (
                  <IoChevronDownOutline className={`size-3.5 ${entry.isActive ? 'text-[#164e43]' : 'text-slate-400'}`} />
                ) : (
                  <IoChevronForwardOutline className={`size-3.5 ${entry.isActive ? 'text-[#164e43]' : 'text-slate-400'}`} />
                ))}
            </button>
          )}

          {sidebarCollapsed && typeof entry.badge === 'number' && entry.badge > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-amber-500 text-white text-[0.6875rem] font-bold rounded-full flex items-center justify-center leading-none pointer-events-none">
              {entry.badge}
            </span>
          )}
          {sidebarCollapsed && entry.id === 'vendedor' && !effectiveTeamModules.sellerActive && (
            <span
              title="Vendedor IA pausado"
              className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 border-2 border-[#f8fafc] pointer-events-none"
            />
          )}
        </div>

        {/* Expanded submenu tree */}
        {isSubmenuOpen && entry.subItems && (
          <div className="ml-5 pl-2.5 py-0 border-l border-slate-200/90 space-y-0">
            {entry.subItems.map((sub) => {
              const hasNested = Boolean(sub.subItems && sub.subItems.length > 0);
              const isNestedOpen = hasNested && Boolean(expandedSubmenus[sub.id]);
              const subClass = `w-full flex items-center justify-between gap-2 px-2.5 py-1 rounded-xl text-[0.8125rem] transition-colors cursor-pointer text-left select-none ${
                sub.isActive
                  ? hasNested
                    ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                    : 'bg-white text-[#164e43] font-semibold shadow-2xs border border-slate-200/70'
                  : sub.comingSoon
                    ? 'text-slate-400 hover:text-slate-600 hover:bg-white/60 font-medium'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/75 font-medium'
              }`;
              const subInner = (
                <>
                  <span className="flex items-center gap-2 min-w-0">
                    {sub.icon && (
                      <span
                        className={`shrink-0 ${
                          sub.isActive
                            ? 'text-[#164e43]'
                            : sub.comingSoon
                              ? 'text-slate-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {sub.icon}
                      </span>
                    )}
                    <span className="truncate">{sub.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {typeof sub.badge === 'number' && sub.badge > 0 && (
                      <span className="px-1.5 py-0.5 text-[0.6875rem] font-bold bg-amber-500 text-white rounded-full leading-none tabular-nums">
                        {sub.badge}
                      </span>
                    )}
                    {sub.badgeText && renderProntoBadge(sub.badgeText)}
                    {sub.rightDotColor && (
                      <span className={`w-2 h-2 rounded-full ${sub.rightDotColor}`} />
                    )}
                    {hasNested &&
                      (isNestedOpen ? (
                        <IoChevronDownOutline className="size-3.5 text-slate-400" />
                      ) : (
                        <IoChevronForwardOutline className="size-3.5 text-slate-400" />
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
                      }}
                      className={subClass}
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
                        if (sub.comingSoon) {
                          triggerComingSoon(sub.label);
                          return;
                        }
                        sub.onClick?.();
                      }}
                      className={subClass}
                    >
                      {subInner}
                    </button>
                  )}

                  {isNestedOpen && sub.subItems && (
                    <div className="ml-4 pl-2.5 py-0 border-l border-slate-200/90 space-y-0">
                      {sub.subItems.map((nested) => {
                        const nestedClass = `w-full flex items-center justify-between gap-2 px-2.5 py-1 rounded-xl text-xs transition-colors cursor-pointer text-left select-none ${
                          nested.isActive
                            ? 'bg-white text-[#164e43] font-semibold shadow-2xs border border-slate-200/70'
                            : nested.comingSoon
                              ? 'text-slate-400 hover:text-slate-600 hover:bg-white/60 font-medium'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-white/75 font-medium'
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
                            }}
                            className={nestedClass}
                          >
                            {nestedInner}
                          </a>
                        ) : (
                          <button
                            key={nested.id}
                            type="button"
                            onClick={() => {
                              if (nested.comingSoon) {
                                triggerComingSoon(nested.label);
                                return;
                              }
                              nested.onClick?.();
                            }}
                            className={nestedClass}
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
    <div className="flex-1 flex flex-col md:flex-row min-h-0">
      {/* Mobile Top Bar (< md) ONLY for Admin mode */}
      {!isDefaultStoreNav && (
        <Header
          className="md:hidden"
          activeTab={activeTab}
          onTabChange={onTabChange}
          getTabHref={getTabHref}
          storeSlug={storeSlug}
          onLogout={onLogout}
          onOpenHelp={onOpenHelp}
          balance={balance}
          pendingCount={pendingCount}
          onOpenBalance={onOpenBalance}
          onNavigateToAdmin={onNavigateToAdmin}
          isAdminMode={isAdminMode}
          adminRole={adminRole}
          onNavigateToCatalog={onNavigateToCatalog}
          tabs={tabs}
        />
      )}

      {/* Laptop / Desktop Left Sidebar (>= md) */}
      <aside
        ref={asideRef}
        className={`hidden md:flex flex-col shrink-0 self-start bg-background sticky top-0 h-dvh z-30 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[4.25rem]' : 'w-[15.5rem]'
        }`}
      >
        {/* Top logo + Notifications & Search actions */}
        <div
          className={`flex shrink-0 ${
            sidebarCollapsed
              ? 'flex-col items-center gap-0.5 pt-2 pb-1 px-2'
              : 'items-center justify-between pt-2 pb-1 px-3.5'
          }`}
        >
          <LidiniLogo size={24} showText={!sidebarCollapsed} />

          <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-0.5 mt-0.5' : 'gap-0.5'}`}>
            <button
              ref={notificationsTriggerRef}
              type="button"
              onMouseEnter={(e) => showCollapsedTooltip('Notificaciones', e.currentTarget)}
              onMouseLeave={hideCollapsedTooltip}
              onClick={() => {
                hideCollapsedTooltip();
                setCollapsedFlyout(null);
                setMorePopover(null);
                setIsBusinessMenuOpen(false);
                setIsAccountMenuOpen(false);
                if (sidebarCollapsed) setIsSearchOpen(false);
                setNotifAnchor('sidebar');
                setIsNotificationsOpen((v) => (notifAnchor !== 'sidebar' ? true : !v));
              }}
              aria-label="Notificaciones"
              title={!sidebarCollapsed ? 'Notificaciones' : undefined}
              className={`relative flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                sidebarCollapsed ? 'w-9 h-8' : 'p-1.5'
              } ${
                isNotificationsOpen
                  ? 'bg-[#f0fdf4] text-[#164e43]'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-white/90'
              }`}
            >
              <IoNotificationsOutline className="size-[1.125rem]" />
              {totalNotifCount > 0 && (
                <span
                  className={`absolute w-2 h-2 rounded-full bg-amber-500 ${
                    hasStoreSpecificUnread ? 'animate-pulse' : ''
                  } ${sidebarCollapsed ? 'top-1 right-1' : 'top-1.5 right-1.5'}`}
                />
              )}
            </button>

            <button
              ref={searchTriggerRef}
              type="button"
              onMouseEnter={(e) => showCollapsedTooltip('Buscar (Ctrl+K)', e.currentTarget)}
              onMouseLeave={hideCollapsedTooltip}
              onClick={() => {
                hideCollapsedTooltip();
                setCollapsedFlyout(null);
                setMorePopover(null);
                setIsBusinessMenuOpen(false);
                setIsAccountMenuOpen(false);
                setIsNotificationsOpen(false);
                setIsSearchOpen((v) => !v);
              }}
              aria-label="Buscar en el menú"
              title={!sidebarCollapsed ? 'Buscar en el menú (Ctrl+K)' : undefined}
              className={`flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                sidebarCollapsed ? 'w-9 h-8' : 'p-1.5'
              } ${
                isSearchOpen
                  ? 'bg-[#f0fdf4] text-[#164e43]'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-white/90'
              }`}
            >
              <IoSearchOutline className="size-[1.125rem]" />
            </button>
          </div>
        </div>

        {/* Store / Admin selector pill (hidden when collapsed in store mode) */}
        {(!sidebarCollapsed || isAdminMode) && (
          <div className={`pb-1.5 shrink-0 ${sidebarCollapsed ? 'px-2' : 'px-3'}`}>
            {isAdminMode ? (
              sidebarCollapsed ? (
                onNavigateToCatalog ? (
                  <a
                    href={pathFromState({ tab: 'inicio', subtab: 'general' })}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onNavigateToCatalog();
                    }}
                    onMouseEnter={(e) => showCollapsedTooltip('Mi Catálogo', e.currentTarget)}
                    onMouseLeave={hideCollapsedTooltip}
                    aria-label="Mi Catálogo"
                    className="mx-auto flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#164e43] transition-colors cursor-pointer"
                  >
                    <IoStorefrontOutline className="size-4" />
                  </a>
                ) : (
                  <div
                    title={adminRole ? adminRole.toUpperCase() : 'ADMIN'}
                    className="mx-auto flex items-center justify-center w-10 h-10 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800"
                  >
                    <IoShieldCheckmarkOutline className="size-4" />
                  </div>
                )
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-2 space-y-2">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                      {adminRole ? adminRole.toUpperCase() : 'ADMIN'}
                    </span>
                  </div>
                  {onNavigateToCatalog && (
                    <a
                      href={pathFromState({ tab: 'inicio', subtab: 'general' })}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onNavigateToCatalog();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors cursor-pointer border border-slate-200"
                    >
                      <span className="flex items-center gap-1.5">
                        <IoStorefrontOutline className="size-4 text-[#164e43]" />
                        <span>Mi Catálogo</span>
                      </span>
                      <IoChevronForwardOutline className="size-3.5 text-slate-400" />
                    </a>
                  )}
                </div>
              )
            ) : (
              (() => {
                const displayBusinessName =
                  storeName?.trim() || storeSlug?.trim() || 'Mi negocio';
                return (
                  <Popover open={isBusinessMenuOpen} onOpenChange={setIsBusinessMenuOpen}>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        onClick={() => {
                          setCollapsedFlyout(null);
                          setMorePopover(null);
                          setIsNotificationsOpen(false);
                          setIsAccountMenuOpen(false);
                          setIsTeamPopoverOpen(false);
                        }}
                        aria-label="Cambiar negocio"
                        className="flex items-center justify-between gap-2 w-full px-3 py-1 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-800 transition-colors cursor-pointer shadow-2xs"
                      >
                        <span className="text-[0.8125rem] font-medium text-slate-800 truncate">
                          {displayBusinessName}
                        </span>
                        <IoChevronDownOutline
                          className={`size-3.5 text-slate-500 shrink-0 transition-transform ${
                            isBusinessMenuOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent
                      side="bottom"
                      align="start"
                      sideOffset={6}
                      className="hidden md:block z-[70] w-[var(--radix-popover-trigger-width)] min-w-[13.5rem] bg-white rounded-2xl border border-slate-200/90 shadow-xl p-0 overflow-hidden"
                    >
                      <div className="px-3.5 py-2.5 border-b border-slate-100">
                        <div className="text-sm font-bold text-slate-900 truncate">
                          {displayBusinessName}
                        </div>
                      </div>
                      <div className="p-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsBusinessMenuOpen(false);
                            if (onSwitchBusiness) {
                              onSwitchBusiness();
                            } else {
                              triggerComingSoon('Cambiar negocio');
                            }
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[0.8125rem] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer text-left transition-colors"
                        >
                          <IoSwapHorizontalOutline className="size-4 text-slate-500 shrink-0" />
                          <span className="truncate">Cambiar negocio</span>
                        </button>
                      </div>
                    </PopoverContent>
                  </Popover>
                );
              })()
            )}
          </div>
        )}

        {/* Inline Menu Search Input (when expanded & search active) */}
        {!sidebarCollapsed && isSearchOpen && (
          <div className="px-3 pb-1.5 shrink-0">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white border-2 border-[#10b981] shadow-2xs">
              <IoSearchOutline className="size-4 text-slate-400 shrink-0" />
              <Input
                ref={searchInputRef}
                type="text"
                value={menuSearchQuery}
                onChange={(e) => setMenuSearchQuery(e.target.value)}
                placeholder="Buscar en el menú..."
                className="flex-1 min-w-0 h-auto border-0 shadow-none bg-transparent px-0 py-0 text-[0.8125rem] text-slate-800 placeholder:text-slate-400 focus-visible:ring-0"
              />
              <Kbd className="bg-slate-50 border border-slate-200 text-slate-400 text-[0.6875rem] shrink-0">
                Ctrl+K
              </Kbd>
            </div>
          </div>
        )}

        {/* Vertical Menu (non-scrollable in collapsed mode: only shows items fitting viewport height) */}
        <nav
          ref={navRef}
          aria-label="Menú principal"
          className={`flex-1 min-h-0 py-0 ${
            sidebarCollapsed ? 'overflow-hidden px-2 space-y-0' : 'overflow-y-auto px-2.5 space-y-0'
          }`}
        >
          {!sidebarCollapsed && isSearchOpen && normalizedQuery ? (
            filteredSearchResults.length > 0 ? (
              <div className="space-y-0">
                {filteredSearchResults.map((item) => {
                  const rowCls = `w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[0.8125rem] transition-colors cursor-pointer text-left ${
                    item.comingSoon
                      ? 'text-slate-400 hover:text-slate-600 hover:bg-white/70 font-medium'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/90 font-medium'
                  }`;
                  const rowInner = (
                    <>
                      <span className="flex items-center gap-2.5 min-w-0">
                        {item.icon && <span className="shrink-0 text-slate-400">{item.icon}</span>}
                        <span className="min-w-0">
                          <span className="block truncate">{item.label}</span>
                          {item.group && (
                            <span className="block text-[0.6875rem] text-slate-400 truncate">
                              {item.group}
                            </span>
                          )}
                        </span>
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
                      }}
                      className={rowCls}
                    >
                      {rowInner}
                    </a>
                  ) : (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onSelect}
                      className={rowCls}
                    >
                      {rowInner}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                Sin resultados en el menú
              </div>
            )
          ) : isDefaultStoreNav ? (
            <>
              <div className="space-y-0">{storeMenuGroups.top.map(renderSidebarEntry)}</div>

              {/* MI EQUIPO */}
              {(storeMenuGroups.equipo.length > 0 || perms.canEditStoreSettings) && (
                <>
                  {sidebarCollapsed && <div className="my-1 mx-2.5 border-t border-slate-200/80" />}
                  <div className={`${sidebarCollapsed ? 'space-y-0' : 'pt-1.5 mt-0.5 space-y-0'}`}>
                    {!sidebarCollapsed && (
                      <div className="px-2.5 pb-0.5 flex items-center justify-between">
                        <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400">
                          MI EQUIPO
                        </span>
                        {perms.canEditStoreSettings && (
                        <Popover open={isTeamPopoverOpen} onOpenChange={setIsTeamPopoverOpen}>
                          <PopoverTrigger asChild>
                            <button
                              ref={teamTriggerRef}
                              type="button"
                              onClick={() => {
                                setMorePopover(null);
                                setCollapsedFlyout(null);
                                setIsNotificationsOpen(false);
                                setIsAccountMenuOpen(false);
                              }}
                              title="Tu equipo"
                              aria-label="Tu equipo"
                              className={`w-5 h-5 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                                isTeamPopoverOpen
                                  ? 'bg-[#164e43] text-white'
                                  : 'bg-[#f0fdf4] hover:bg-emerald-100 text-[#164e43]'
                              }`}
                            >
                              <IoAddOutline className="size-3.5" />
                            </button>
                          </PopoverTrigger>
                          <PopoverContent
                            side="right"
                            align="start"
                            sideOffset={12}
                            className="hidden md:block z-[60] w-72 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-3"
                          >
                            <div className="text-[0.6875rem] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                              TU EQUIPO
                            </div>

                            <div className="space-y-2.5">
                              {/* Row 1: Vendedor (IA) */}
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <Avatar className="size-9">
                                    <AvatarFallback
                                      className={`text-white text-xs font-bold transition-colors ${
                                        effectiveTeamModules.sellerActive ? 'bg-[#164e43]' : 'bg-amber-600'
                                      }`}
                                    >
                                      IA
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <div className="text-[0.8125rem] font-bold text-slate-900 leading-tight truncate">
                                      Vendedor
                                    </div>
                                    <div
                                      className={`text-xs truncate mt-0.5 ${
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
                                  size="xs"
                                  variant={effectiveTeamModules.sellerActive ? 'outline' : 'default'}
                                  onClick={() => handleToggleTeamModule('sellerActive', !effectiveTeamModules.sellerActive)}
                                  className={`px-3.5 py-1.5 h-auto rounded-full text-xs font-semibold shrink-0 ${
                                    effectiveTeamModules.sellerActive
                                      ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                      : 'bg-[#164e43] hover:bg-[#123e35] text-white'
                                  }`}
                                >
                                  {effectiveTeamModules.sellerActive ? 'Pausar' : 'Activar'}
                                </Button>
                              </div>

                              {/* Row 2: Mi web (W) */}
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <Avatar className="size-9 border border-emerald-200/70">
                                    <AvatarFallback className="bg-[#ecfdf5] text-[#164e43] text-xs font-bold">
                                      W
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <div className="text-[0.8125rem] font-bold text-slate-900 leading-tight truncate">
                                      Mi web
                                    </div>
                                    <div className="text-xs text-slate-500 truncate mt-0.5">
                                      Tu catálogo en un link
                                    </div>
                                  </div>
                                </div>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant={effectiveTeamModules.showMiWebModule ? 'soft' : 'default'}
                                  onClick={() => handleToggleTeamModule('showMiWebModule', !effectiveTeamModules.showMiWebModule, 'Mi web')}
                                  className={`px-3.5 py-1.5 h-auto rounded-full text-xs font-semibold shrink-0 ${
                                    effectiveTeamModules.showMiWebModule
                                      ? 'bg-[#f0fdf4] border-emerald-200/80 text-[#164e43] hover:bg-[#ecfdf5]'
                                      : 'bg-[#164e43] hover:bg-[#123e35] text-white'
                                  }`}
                                >
                                  {effectiveTeamModules.showMiWebModule ? 'Quitar' : 'Sumar'}
                                </Button>
                              </div>
                            </div>
                          </PopoverContent>
                        </Popover>
                        )}
                      </div>
                    )}
                    {storeMenuGroups.equipo.map(renderSidebarEntry)}
                  </div>
                </>
              )}

              {/* MI NEGOCIO */}
              {sidebarCollapsed && <div className="my-1 mx-2.5 border-t border-slate-200/80" />}
              <div className={`${sidebarCollapsed ? 'space-y-0' : 'pt-1.5 mt-0.5 space-y-0'}`}>
                {!sidebarCollapsed && (
                  <div className="px-2.5 pb-0.5">
                    <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400">
                      MI NEGOCIO
                    </span>
                  </div>
                )}
                {storeMenuGroups.negocio.map(renderSidebarEntry)}

                {/* Más (abre popover flotante redondeado como en la captura) */}
                <button
                  ref={moreTriggerRef}
                  type="button"
                  onMouseEnter={(e) => showCollapsedTooltip('Más', e.currentTarget)}
                  onMouseLeave={hideCollapsedTooltip}
                  onClick={(e) => toggleMorePopover(e.currentTarget)}
                  aria-label="Más"
                  className={`w-full flex items-center transition-colors rounded-xl cursor-pointer ${
                    sidebarCollapsed
                      ? 'justify-center w-9 h-8 mx-auto'
                      : 'justify-between gap-1 px-2.5 py-1.5 text-[0.8125rem] text-left'
                  } ${
                    morePopover || (activeTab === 'configuracion' && activeSubTab === 'cuenta')
                      ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/85 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <IoEllipsisHorizontal className="size-[1.125rem] text-slate-500 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">Más</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <IoChevronForwardOutline className="size-3.5 text-slate-400 shrink-0" />
                  )}
                </button>
              </div>
            </>
          ) : (
            adminEntries.map(renderSidebarEntry)
          )}
        </nav>

        {/* Bottom Footer */}
        <div className={`mt-auto shrink-0 border-t border-slate-200/80 space-y-0.5 ${sidebarCollapsed ? 'p-1.5' : 'px-2.5 py-1.5'}`}>
          {!isAdminMode && perms.canManageBilling && (
            <a
              href={pathFromState({ tab: 'planes' })}
              onMouseEnter={(e) => showCollapsedTooltip('Planes y precios', e.currentTarget)}
              onMouseLeave={hideCollapsedTooltip}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                hideCollapsedTooltip();
                if (onOpenPlans) {
                  onOpenPlans();
                } else {
                  navigateTo('planes');
                }
              }}
              aria-label="Planes y precios"
              className={`flex items-center rounded-xl text-[0.8125rem] transition-colors cursor-pointer ${
                sidebarCollapsed ? 'w-9 h-8 mx-auto justify-center' : 'w-full gap-2 px-2.5 py-1.5'
              } ${
                activeTab === 'planes'
                  ? 'bg-white text-slate-950 font-semibold shadow-2xs ring-1 ring-slate-200/70'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/85 font-medium'
              }`}
            >
              <MenuPromocionesIcon
                className={`size-[1.125rem] shrink-0 ${
                  activeTab === 'planes' ? 'text-[#164e43]' : 'text-slate-500'
                }`}
              />
              {!sidebarCollapsed && <span className="truncate">Planes y precios</span>}
            </a>
          )}

          {/* Account + Saldo split footer (or compact avatar circle when collapsed) */}
          <Popover open={isAccountMenuOpen} onOpenChange={setIsAccountMenuOpen}>
            <PopoverAnchor asChild>
              <div ref={accountMenuRef} className={`relative ${sidebarCollapsed ? 'pt-0.5' : 'pt-0.5 border-t border-slate-200/70'}`}>
                {sidebarCollapsed ? (
                  <div className="flex flex-col items-center">
                    <button
                      type="button"
                      onMouseEnter={(e) =>
                        showCollapsedTooltip(
                          storeSlug || (isAdminMode ? adminRole || 'Admin' : 'Mi cuenta'),
                          e.currentTarget
                        )
                      }
                      onMouseLeave={hideCollapsedTooltip}
                      onClick={() => {
                        hideCollapsedTooltip();
                        setCollapsedFlyout(null);
                        setMorePopover(null);
                        setIsAccountMenuOpen((v) => !v);
                      }}
                      aria-label="Cuenta y saldo"
                      className="relative w-8 h-8 rounded-full bg-white border border-slate-200 hover:border-slate-300 text-slate-800 text-xs font-extrabold flex items-center justify-center cursor-pointer transition-colors shadow-2xs uppercase"
                    >
                      {(storeSlug?.[0] || (isAdminMode ? 'A' : 'L')).toUpperCase()}
                      {!isAdminMode && perms.canManageBilling && (
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white ${
                            pendingCount > 0 ? 'bg-amber-500 animate-pulse' : 'bg-[#10b981]'
                          }`}
                        />
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAccountMenuOpen((v) => !v)}
                      className="flex items-center gap-2 min-w-0 flex-1 px-1.5 py-1 rounded-xl hover:bg-white/85 transition-colors cursor-pointer text-left"
                    >
                      <div className="w-7 h-7 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0 uppercase">
                        {(storeSlug?.[0] || (isAdminMode ? 'A' : 'L')).toUpperCase()}
                      </div>
                      <span className="text-[0.8125rem] font-semibold text-slate-800 truncate flex-1">
                        {storeSlug || (isAdminMode ? adminRole || 'Admin' : 'Mi tienda')}
                      </span>
                      <IoChevronDownOutline
                        className={`size-3.5 text-slate-400 shrink-0 transition-transform ${
                          isAccountMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {!isAdminMode ? (
                      perms.canManageBilling ? (
                        <button
                          type="button"
                          onClick={onOpenBalance}
                          title={
                            pendingCount > 0
                              ? `Tienes ${pendingCount} recarga(s) en proceso de evaluación`
                              : 'Ver saldo y realizar recargas'
                          }
                          className="pl-2.5 pr-1 py-1 border-l border-slate-200/90 text-left hover:bg-white/85 rounded-r-xl transition-colors cursor-pointer shrink-0"
                        >
                          <span className="block text-[0.6875rem] font-medium text-slate-400 leading-tight">
                            Saldo
                          </span>
                          <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 tabular-nums leading-tight mt-0.5">
                            <span>S/ {formatPriceNumber(balance)}</span>
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                pendingCount > 0 ? 'bg-amber-500 animate-pulse' : 'bg-[#10b981]'
                              }`}
                            />
                          </span>
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[0.6875rem] font-semibold shrink-0">
                          Usuario
                        </span>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={onLogout}
                        title="Salir"
                        className="px-2 py-1 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-white/85 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <IoLogOutOutline className="size-4" />
                        <span>Salir</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Account Dropdown Menu (shadcn Popover) */}
                {(() => {
                  const displayTitle =
                    storeName?.trim() ||
                    storeSlug?.trim() ||
                    (isAdminMode ? adminRole || 'Admin' : 'Mi tienda');
                  const cleanAccId = accountId
                    ? accountId.replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase()
                    : '';

                  return (
                    <PopoverContent
                      side="top"
                      align="start"
                      sideOffset={8}
                      onPointerDownOutside={(e) => {
                        if (accountMenuRef.current?.contains(e.target as Node)) {
                          e.preventDefault();
                        }
                      }}
                      className="hidden md:block z-[70] w-72 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-0"
                    >
                      {/* Header: Account Name + ID + Email */}
                      <div className="px-3.5 py-2.5 border-b border-slate-100">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[0.9375rem] font-bold text-slate-900 truncate">
                            {displayTitle}
                          </span>
                          {cleanAccId && (
                            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[0.6875rem] font-medium tabular-nums shrink-0">
                              ID:{cleanAccId}
                            </span>
                          )}
                        </div>
                        {userEmail && (
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {userEmail}
                          </div>
                        )}
                      </div>

                      {/* Appearance & Language (Pronto) */}
                      <div className="py-1 px-1.5 border-b border-slate-100 space-y-0">
                        <button
                          type="button"
                          onClick={() => triggerComingSoon('Cambiar tema')}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[0.8125rem] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="truncate">Cambiar tema</span>
                            {renderProntoBadge()}
                          </span>
                          <span className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-slate-100 border border-slate-200/80 shrink-0">
                            <span className="w-5 h-5 rounded-full flex items-center justify-center text-slate-400">
                              <IoMoonOutline className="size-3.5" />
                            </span>
                            <span className="w-5 h-5 rounded-full bg-white shadow-2xs flex items-center justify-center text-slate-700">
                              <IoSunnyOutline className="size-3.5" />
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => triggerComingSoon('Idioma')}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[0.8125rem] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <IoGlobeOutline className="size-4 text-slate-400 shrink-0" />
                            <span className="truncate">Idioma</span>
                            {renderProntoBadge()}
                          </span>
                          <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 shrink-0">
                            <span>ES</span>
                            <IoChevronForwardOutline className="size-3.5 text-slate-400" />
                          </span>
                        </button>
                      </div>

                      {/* Business & Cookies */}
                      <div className="py-1 px-1.5 border-b border-slate-100 space-y-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (onSwitchBusiness) {
                              setIsAccountMenuOpen(false);
                              onSwitchBusiness();
                            } else {
                              triggerComingSoon('Cambiar negocio');
                            }
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[0.8125rem] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <IoSwapHorizontalOutline className="size-4 text-slate-400 shrink-0" />
                            <span className="truncate">Cambiar negocio</span>
                          </span>
                          {!onSwitchBusiness ? (
                            renderProntoBadge()
                          ) : (
                            <IoChevronForwardOutline className="size-3.5 text-slate-400 shrink-0" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsAccountMenuOpen(false);
                            setIsCookieModalOpen(true);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[0.8125rem] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <IoCookieOutline className="size-4 text-slate-400 shrink-0" />
                            <span className="truncate">Preferencias de cookies</span>
                          </span>
                          <IoChevronForwardOutline className="size-3.5 text-slate-400 shrink-0" />
                        </button>
                      </div>

                      {/* Collapsed balance shortcut when sidebar is collapsed */}
                      {sidebarCollapsed && !isAdminMode && perms.canManageBilling && onOpenBalance && (
                        <div className="py-1 px-1.5 border-b border-slate-100">
                          <button
                            type="button"
                            onClick={() => {
                              setIsAccountMenuOpen(false);
                              onOpenBalance();
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[0.8125rem] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                          >
                            <span className="flex items-center gap-2">
                              <IoWalletOutline className="size-4 text-[#164e43] shrink-0" />
                              <span>Saldo</span>
                            </span>
                            <span className="text-xs font-bold text-[#164e43] tabular-nums">
                              S/ {formatPriceNumber(balance)}
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Logout */}
                      <div className="py-1 px-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsAccountMenuOpen(false);
                            onLogout();
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[0.8125rem] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer text-left transition-colors"
                        >
                          <IoLogOutOutline className="size-4 shrink-0" />
                          <span>Cerrar sesión</span>
                        </button>
                      </div>
                    </PopoverContent>
                  );
                })()}
              </div>
            </PopoverAnchor>
          </Popover>
        </div>
      </aside>

      {/* Notifications Popover (responsive: anchored to sidebar on md+ sidebar click, or under topbar on mobile/desktop topbar click) */}
      {isNotificationsOpen && (
        <div
          id="header-notifications-panel"
          role="dialog"
          aria-modal="false"
          aria-label="Notificaciones"
          ref={notificationsPopoverRef}
          style={
            notifAnchor === 'sidebar'
              ? {
                  top: sidebarCollapsed ? '3rem' : '1rem',
                  left: `${Math.max(12, Math.min(sidebarCollapsed ? 76 : 256, typeof window !== 'undefined' ? window.innerWidth - 400 : 256))}px`,
                }
              : undefined
          }
          className={
            notifAnchor === 'sidebar'
              ? 'hidden md:flex flex-col fixed z-[75] w-96 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-1.5rem)] overflow-hidden bg-white rounded-2xl border border-slate-200/90 shadow-2xl animate-scale-in'
              : 'flex flex-col fixed top-[calc(env(safe-area-inset-top)+3.5rem)] md:top-[2.875rem] inset-x-2.5 sm:inset-x-auto sm:right-4 sm:w-[23.4375rem] z-[75] max-h-[calc(100dvh-4.75rem)] overflow-hidden bg-white rounded-2xl border border-slate-200/90 shadow-2xl animate-scale-in'
          }
        >
          <div className="px-3.5 py-2.5 md:px-3 md:py-2 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Notificaciones</span>
              {totalNotifCount > 0 && (
                <Badge variant="destructive" appearance="light" size="sm">
                  {totalNotifCount}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {!isAdminMode && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => {
                    void loadAnnouncements(announcements.length > 0, true);
                  }}
                  disabled={isLoadingAnnouncements || isRefreshingAnnouncements}
                  className="relative size-8 md:size-7 rounded-lg border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 after:content-[''] after:absolute after:-inset-1.5 md:after:hidden"
                  title="Actualizar notificaciones"
                  aria-label="Actualizar notificaciones"
                >
                  <IoRefreshOutline
                    className={`size-4 md:size-3.5 ${
                      isRefreshingAnnouncements ? 'animate-spin text-[#164e43]' : ''
                    }`}
                  />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setIsNotificationsOpen(false)}
                className="md:hidden relative size-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 after:content-[''] after:absolute after:-inset-1.5"
                aria-label="Cerrar notificaciones"
              >
                <IoCloseOutline className="size-4" />
              </Button>
            </div>
          </div>

          {!isAdminMode && (
            <div className="px-2.5 pt-2 pb-1.5 border-b border-slate-100 bg-slate-50/60 shrink-0 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setNotifTab('anuncios')}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  notifTab === 'anuncios'
                    ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
                }`}
              >
                <IoMegaphoneOutline className="size-3.5 text-[#164e43]" />
                <span>Anuncios</span>
                {unreadStoreAnnouncementsCount > 0 ? (
                  <span className="px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-700 text-[0.65rem] font-bold tabular-nums">
                    {unreadStoreAnnouncementsCount}
                  </span>
                ) : storeAnnouncements.length > 0 ? (
                  <span className="text-[0.65rem] text-slate-400 font-mono tabular-nums">
                    {storeAnnouncements.length}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => setNotifTab('novedades')}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  notifTab === 'novedades'
                    ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
                }`}
              >
                <IoRocketOutline className="size-3.5 text-[#164e43]" />
                <span>Novedades</span>
                {unreadSoftwareUpdatesCount > 0 ? (
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-[#164e43] text-[0.65rem] font-bold tabular-nums">
                    {unreadSoftwareUpdatesCount}
                  </span>
                ) : softwareUpdates.length > 0 ? (
                  <span className="text-[0.65rem] text-slate-400 font-mono tabular-nums">
                    {softwareUpdates.length}
                  </span>
                ) : null}
              </button>
            </div>
          )}

          <div className="p-2 min-h-[5.25rem] max-h-[21.25rem] overflow-y-auto flex-1 flex flex-col">
            {pendingOrdersCount > 0 ||
            effectiveValidationNotifCount > 0 ||
            effectivePendingRechargeCount > 0 ||
            activeBellItems.length > 0 ? (
              <div className="space-y-1.5">
                {notifTab === 'anuncios' && pendingOrdersCount > 0 && (
                  <a
                    href={pathFromState({ tab: 'inicio', subtab: 'pedidos' })}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      setIsNotificationsOpen(false);
                      navigateTo('inicio', 'pedidos');
                    }}
                    className="w-full min-h-11 md:min-h-0 flex items-center justify-between gap-2 px-3 py-2 md:px-2.5 md:py-1.5 rounded-xl bg-amber-50/70 hover:bg-amber-50 border border-amber-200/70 text-left cursor-pointer transition-colors select-none"
                  >
                    <span className="text-sm md:text-xs font-medium text-slate-800">
                      {pendingOrdersCount} pedido{pendingOrdersCount === 1 ? '' : 's'} pendiente{pendingOrdersCount === 1 ? '' : 's'}
                    </span>
                    <IoChevronForwardOutline className="size-4 md:size-3.5 text-amber-600 shrink-0" />
                  </a>
                )}
                {notifTab === 'anuncios' && effectiveValidationNotifCount > 0 && (
                  <a
                    href={pathFromState({
                      tab: 'inicio',
                      subtab: 'pedidos',
                      ordersView: 'table',
                      ordersTab: 'pagos-por-validar',
                    })}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      setIsNotificationsOpen(false);
                      if (onOpenValidationPayments) {
                        onOpenValidationPayments();
                      } else {
                        navigateTo('inicio', 'pedidos');
                      }
                    }}
                    className="w-full min-h-11 md:min-h-0 flex items-center justify-between gap-2 px-3 py-2 md:px-2.5 md:py-1.5 rounded-xl bg-sky-50/80 hover:bg-sky-50 border border-sky-200/80 text-left cursor-pointer transition-colors select-none"
                  >
                    <span className="text-sm md:text-xs font-medium text-slate-800">
                      {effectiveValidationNotifCount} pago{effectiveValidationNotifCount === 1 ? '' : 's'} por validar
                    </span>
                    <IoChevronForwardOutline className="size-4 md:size-3.5 text-sky-600 shrink-0" />
                  </a>
                )}
                {notifTab === 'anuncios' && effectivePendingRechargeCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsNotificationsOpen(false);
                      onOpenBalance?.();
                    }}
                    className="w-full min-h-11 md:min-h-0 flex items-center justify-between gap-2 px-3 py-2 md:px-2.5 md:py-1.5 rounded-xl bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200/70 text-left cursor-pointer transition-colors select-none"
                  >
                    <span className="text-sm md:text-xs font-medium text-slate-800">
                      {effectivePendingRechargeCount} recarga{effectivePendingRechargeCount === 1 ? '' : 's'} en evaluación
                    </span>
                    <IoChevronForwardOutline className="size-4 md:size-3.5 text-[#164e43] shrink-0" />
                  </button>
                )}

                {activeBellItems.length > 0 && (() => {
                  const renderAnnouncementCard = (item: (typeof activeBellItems)[number], idx: number) => {
                    const isStoreSpecific = Boolean(item.storeId);
                    const bName = item.badge || (notifTab === 'novedades' ? 'NUEVO' : 'AVISO');
                    const cfg = NEWS_BADGE_CONFIG[bName] || {
                      bg: 'bg-emerald-100',
                      text: 'text-emerald-800',
                      border: 'border-emerald-200',
                    };
                    return (
                      <div
                        className={`space-y-1 ${
                          isStoreSpecific
                            ? 'bg-amber-50/70 p-2 rounded-xl border border-amber-200/80 shadow-2xs'
                            : idx > 0
                              ? 'pt-1.5 border-t border-slate-100'
                              : 'pt-0.5'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-xs md:text-[0.6875rem] font-bold uppercase px-1.5 py-0.5 rounded border tracking-wide ${cfg.bg} ${cfg.text} ${cfg.border}`}
                          >
                            {bName}
                          </span>
                          {item.version && (
                            <span className="text-[0.6875rem] font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {item.version}
                            </span>
                          )}
                          {isStoreSpecific && (
                            <span className="text-xs md:text-[0.6875rem] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 tracking-wide">
                              Para tu negocio
                            </span>
                          )}
                          <span className="text-xs md:text-[0.6875rem] text-slate-400 font-medium">
                            {item.dateStr ||
                              (item.createdAt
                                ? new Date(item.createdAt).toLocaleString('es-PE')
                                : '')}
                          </span>
                        </div>
                        <h4 className="font-bold text-slate-900 text-sm md:text-[0.78125rem] leading-snug">
                          {item.title}
                        </h4>
                        <p className="text-slate-600 text-xs leading-snug whitespace-pre-line">
                          {item.description || item.desc || ''}
                        </p>
                        {item.ctaUrl && (
                          <div className="pt-0.5">
                            <a
                              href={item.ctaUrl}
                              target={item.ctaUrl.startsWith('/') ? undefined : '_blank'}
                              rel={item.ctaUrl.startsWith('/') ? undefined : 'noreferrer'}
                              onClick={() => setIsNotificationsOpen(false)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#164e43] hover:underline"
                            >
                              <span>{item.ctaLabel || 'Ver más'}</span>
                              <IoOpenOutline className="size-3" />
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  };

                  if (!shouldVirtualizeAnnouncements) {
                    return (
                      <div className="space-y-1.5">
                        {activeBellItems.map((item, idx) => (
                          <React.Fragment key={item.id || `${notifTab}-${idx}`}>
                            {renderAnnouncementCard(item, idx)}
                          </React.Fragment>
                        ))}
                      </div>
                    );
                  }

                  const virtualRows = announcementsVirtualizer.getVirtualItems();
                  return (
                    <div ref={announcementsScrollRef} className="max-h-[16rem] overflow-y-auto pr-0.5">
                      {virtualRows.length > 0 ? (
                        <div
                          style={{
                            height: `${announcementsVirtualizer.getTotalSize()}px`,
                            width: '100%',
                            position: 'relative',
                          }}
                        >
                          {virtualRows.map((virtualRow) => {
                            const item = activeBellItems[virtualRow.index];
                            if (!item) return null;
                            return (
                              <div
                                key={item.id || virtualRow.index}
                                data-index={virtualRow.index}
                                ref={announcementsVirtualizer.measureElement}
                                style={{
                                  position: 'absolute',
                                  top: 0,
                                  left: 0,
                                  width: '100%',
                                  transform: `translateY(${virtualRow.start}px)`,
                                }}
                                className="pb-1.5"
                              >
                                {renderAnnouncementCard(item, virtualRow.index)}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {activeBellItems.slice(0, 10).map((item, idx) => (
                            <React.Fragment key={item.id || idx}>
                              {renderAnnouncementCard(item, idx)}
                            </React.Fragment>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : isLoadingAnnouncements ? (
              <div className="py-5 flex flex-col items-center justify-center text-slate-400 gap-1.5 m-auto">
                <Spinner className="size-5 text-[#164e43]" />
                <span className="text-xs">Cargando notificaciones...</span>
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-slate-400 font-medium m-auto">
                {notifTab === 'novedades'
                  ? 'No hay actualizaciones de software recientes'
                  : 'No tienes anuncios ni avisos pendientes'}
              </div>
            )}
          </div>

          <div className="px-3.5 py-2.5 md:px-3 md:py-2 border-t border-slate-100 space-y-2 md:space-y-1.5 bg-slate-50/50">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm md:text-[0.8125rem] font-medium text-slate-700">
                <IoVolumeHighOutline className="size-4 text-slate-500 shrink-0" />
                <span>Sonido de aviso</span>
              </span>
              <Switch
                checked={notificationSoundEnabled}
                onCheckedChange={() => toggleNotificationSound()}
                aria-label="Sonido de aviso"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm md:text-[0.8125rem] font-medium text-slate-700">
                {browserNotifPermission === 'granted' && (pushSubscribed || !accountId) ? (
                  <IoNotificationsOutline className="size-4 text-[#164e43] shrink-0" />
                ) : (
                  <IoNotificationsOffOutline className="size-4 text-slate-500 shrink-0" />
                )}
                <span>Notificaciones push</span>
              </span>
              {!pushSupported || browserNotifPermission === 'unsupported' ? (
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => {
                    setIsNotificationsOpen(false);
                    setIsPushModalOpen(true);
                  }}
                  className="h-auto p-0 text-xs font-medium text-slate-500 hover:text-slate-700"
                >
                  No disponible
                </Button>
              ) : pushBlockedByIframe ? (
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => {
                    setIsNotificationsOpen(false);
                    setIsPushModalOpen(true);
                  }}
                  className="h-auto p-0 text-xs font-semibold text-amber-600 hover:text-amber-700"
                >
                  Abrir pestaña
                </Button>
              ) : browserNotifPermission === 'denied' ? (
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => {
                    setIsNotificationsOpen(false);
                    setIsPushModalOpen(true);
                  }}
                  className="h-auto p-0 text-xs font-semibold text-amber-600 hover:text-amber-700"
                >
                  Bloqueado
                </Button>
              ) : browserNotifPermission === 'granted' && (pushSubscribed || !accountId) ? (
                <div className="flex items-center gap-2 shrink-0">
                  {accountId && (
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      disabled={pushTestBusy}
                      onClick={handleSendTestPush}
                      className="h-auto p-0 text-xs font-semibold text-[#164e43] hover:text-[#10b981]"
                    >
                      {pushTestBusy ? 'Enviando...' : 'Probar'}
                    </Button>
                  )}
                  <Switch
                    checked={true}
                    disabled={pushBusy}
                    onCheckedChange={() => void handleToggleBrowserPush()}
                    aria-label="Notificaciones push"
                  />
                </div>
              ) : (
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  disabled={pushBusy}
                  onClick={() => {
                    setIsNotificationsOpen(false);
                    setIsPushModalOpen(true);
                  }}
                  className="h-auto p-0 text-xs font-semibold text-[#164e43] hover:text-[#10b981]"
                >
                  {pushBusy ? 'Activando...' : 'Activar'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Centered Command Palette Search Modal when Sidebar is Collapsed */}
      <CommandDialog
        shouldFilter={false}
        open={sidebarCollapsed && isSearchOpen}
        onOpenChange={(open) => {
          if (!open) setIsSearchOpen(false);
        }}
        title="Buscar en el menú"
        description="Navegación y acciones rápidas"
        showCloseButton={false}
        className="hidden md:flex flex-col max-w-[33.75rem] bg-white rounded-2xl border border-slate-200/90 shadow-2xl top-[20%] translate-y-0 z-[110]"
      >
        <CommandInput
          value={menuSearchQuery}
          onValueChange={setMenuSearchQuery}
          placeholder="Buscar en el menú..."
          className="text-[0.9375rem] text-slate-800 placeholder:text-slate-400"
        />

        <CommandList className="max-h-[21.25rem] px-1.5 py-1.5">
          <CommandEmpty className="py-8 text-center text-[0.8125rem] text-slate-400">
            Sin resultados en el menú
          </CommandEmpty>

          {commandQuickActions.length > 0 && (
            <CommandGroup
              heading="Acciones rápidas"
              className="[&_[cmdk-group-heading]]:text-[0.71875rem] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-slate-400"
            >
              {commandQuickActions.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.id}
                  onSelect={() => item.onSelect()}
                  className="justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[0.84375rem] font-medium text-slate-700 cursor-pointer data-[selected=true]:bg-[#f0fdf4] data-[selected=true]:text-[#164e43]"
                >
                  <span className="truncate">{item.label}</span>
                  {item.badgeText && renderProntoBadge(item.badgeText)}
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {commandQuickActions.length > 0 && commandNavItems.length > 0 && (
            <CommandSeparator className="my-1 bg-slate-100" />
          )}

          {commandNavItems.length > 0 && (
            <CommandGroup
              heading="Navegación"
              className="[&_[cmdk-group-heading]]:text-[0.71875rem] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-slate-400"
            >
              {commandNavItems.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.id}
                  onSelect={() => item.onSelect()}
                  className={`justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[0.84375rem] font-medium cursor-pointer data-[selected=true]:bg-[#f0fdf4] data-[selected=true]:text-[#164e43] ${
                    item.comingSoon ? 'text-slate-400' : 'text-slate-700'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {item.icon && (
                      <span
                        className={`shrink-0 ${
                          item.comingSoon ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {item.icon}
                      </span>
                    )}
                    <span className="min-w-0 truncate">
                      {item.label}
                      {normalizedQuery && item.group && (
                        <span className="ml-1.5 text-[0.71875rem] text-slate-400 font-normal">
                          · {item.group}
                        </span>
                      )}
                    </span>
                  </span>
                  {item.badgeText && renderProntoBadge(item.badgeText)}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>

        <div className="px-3.5 py-2 border-t border-slate-100 bg-white flex items-center gap-3.5 text-[0.71875rem] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <KbdGroup>
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
            </KbdGroup>
            <span>navegar</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>↵</Kbd>
            <span>abrir</span>
          </span>
        </div>
      </CommandDialog>

      {/* Collapsed Rail Hover Tooltip Pill (only on hover, like screenshot) */}
      {sidebarCollapsed && collapsedTooltip && (
        <div
          style={{
            top: `${collapsedTooltip.top}px`,
            left: `${collapsedTooltip.left}px`,
            transform: 'translateY(-50%)',
          }}
          className="hidden md:block fixed z-[45] pointer-events-none px-2.5 py-1 rounded-lg bg-white text-slate-900 text-xs font-medium border border-slate-200/80 shadow-lg whitespace-nowrap"
        >
          {collapsedTooltip.label}
        </div>
      )}

      {/* Collapsed Rail Floating Tall Submenu Panel (only on click) */}
      {sidebarCollapsed && activeCollapsedFlyoutEntry && activeCollapsedFlyoutEntry.subItems && (
        <div
          ref={collapsedFlyoutRef}
          style={{ left: `${collapsedFlyout!.left}px` }}
          className="hidden md:flex flex-col fixed top-2 bottom-2 z-[60] w-[15.5rem] max-w-[calc(100vw-1.5rem)] bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-2 overflow-y-auto animate-scale-in"
        >
          <div className="flex items-center gap-2 px-2 py-1.5 mb-1.5 text-sm font-bold text-slate-900 shrink-0">
            <span className="text-[#164e43] shrink-0">{activeCollapsedFlyoutEntry.icon}</span>
            <span className="truncate">{activeCollapsedFlyoutEntry.label}</span>
          </div>

          <div className="ml-2.5 pl-2.5 border-l border-slate-200 space-y-0.5">
            {activeCollapsedFlyoutEntry.subItems.map((sub) => {
              const hasNested = Boolean(sub.subItems && sub.subItems.length > 0);
              const isNestedOpen = hasNested && Boolean(expandedSubmenus[sub.id]);
              const flySubCls = `w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[0.8125rem] transition-colors cursor-pointer text-left ${
                sub.isActive
                  ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                  : sub.comingSoon
                    ? 'text-slate-400 hover:text-slate-600 hover:bg-slate-50 font-medium'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
              }`;
              const flySubInner = (
                <>
                  <span className="flex items-center gap-2 min-w-0">
                    {sub.icon && <span className="shrink-0">{sub.icon}</span>}
                    <span className="truncate">{sub.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {typeof sub.badge === 'number' && sub.badge > 0 && (
                      <span className="px-1.5 py-0.5 text-[0.6875rem] font-bold bg-amber-500 text-white rounded-full leading-none tabular-nums">
                        {sub.badge}
                      </span>
                    )}
                    {sub.badgeText && renderProntoBadge(sub.badgeText)}
                    {sub.rightDotColor && (
                      <span className={`w-2 h-2 rounded-full ${sub.rightDotColor}`} />
                    )}
                    {hasNested &&
                      (isNestedOpen ? (
                        <IoChevronDownOutline className="size-3.5 text-slate-400" />
                      ) : (
                        <IoChevronForwardOutline className="size-3.5 text-slate-400" />
                      ))}
                  </span>
                </>
              );
              return (
                <div key={sub.id} className="space-y-0.5">
                  {!hasNested && sub.href && !sub.comingSoon ? (
                    <a
                      href={sub.href}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        setCollapsedFlyout(null);
                        sub.onClick?.();
                      }}
                      className={flySubCls}
                    >
                      {flySubInner}
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (hasNested) {
                          setExpandedSubmenus((prev) => ({
                            [activeCollapsedFlyoutEntry.id]: true,
                            [sub.id]: !prev[sub.id],
                          }));
                          return;
                        }
                        if (sub.comingSoon || !sub.onClick) {
                          triggerComingSoon(sub.label);
                          return;
                        }
                        setCollapsedFlyout(null);
                        sub.onClick();
                      }}
                      className={flySubCls}
                    >
                      {flySubInner}
                    </button>
                  )}

                  {isNestedOpen && sub.subItems && (
                    <div className="ml-4 pl-2.5 py-0.5 border-l border-slate-200/90 space-y-0.5">
                      {sub.subItems.map((nested) => {
                        const flyNestedCls = `w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer text-left ${
                          nested.isActive
                            ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                            : nested.comingSoon
                              ? 'text-slate-400 hover:text-slate-600 hover:bg-slate-50 font-medium'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
                        }`;
                        const flyNestedInner = (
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
                              setCollapsedFlyout(null);
                              nested.onClick?.();
                            }}
                            className={flyNestedCls}
                          >
                            {flyNestedInner}
                          </a>
                        ) : (
                          <button
                            key={nested.id}
                            type="button"
                            onClick={() => {
                              if (nested.comingSoon || !nested.onClick) {
                                triggerComingSoon(nested.label);
                                return;
                              }
                              setCollapsedFlyout(null);
                              nested.onClick();
                            }}
                            className={flyNestedCls}
                          >
                            {flyNestedInner}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* "Más" Floating Multi-Section Popover (viewport-clamped & scrollable, never overflows bottom) */}
      {morePopover && (
        <div
          ref={morePopoverRef}
          style={{ top: `${morePopover.top}px`, left: `${morePopover.left}px` }}
          className="hidden md:block fixed z-[60] w-60 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-1.5 animate-scale-in"
        >
          {(perms.canAccessAccountSettings || perms.canManageApiKeys || perms.canManageBilling) && (
            <>
              <div className="space-y-0.5">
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
                      navigateTo('configuracion', 'cuenta');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                  >
                    <IoSettingsOutline className="size-4 text-slate-500 shrink-0" />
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
                      navigateTo('configuracion', 'cuenta-api-keys');
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <IoKeyOutline className="size-4 text-slate-500 shrink-0" />
                      <span>Claves API</span>
                    </span>
                  </a>
                )}
                {perms.canManageBilling && (
                  <button
                    type="button"
                    onClick={() => {
                      setMorePopover(null);
                      if (onOpenBalance) {
                        onOpenBalance();
                      } else {
                        triggerComingSoon('Saldo y Recargas');
                      }
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <IoWalletOutline className="size-4 text-slate-500 shrink-0" />
                      <span>Saldo y Recargas</span>
                    </span>
                  </button>
                )}
              </div>

              <div className="my-1.5 border-t border-slate-100" />
            </>
          )}

          {perms.canAccessHelpSupport && (
            <div className="px-2.5 pb-0.5 text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400">
              AYUDA
            </div>
          )}
          <div className="space-y-0.5">
            {perms.canAccessHelpSupport && (
              <>
                <a
                  href={pathFromState({ tab: 'tutoriales' })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    setMorePopover(null);
                    navigateTo('tutoriales');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                >
                  <IoSchoolOutline className="size-4 text-slate-500 shrink-0" />
                  <span>Tutoriales</span>
                </a>
                <a
                  href={pathFromState({ tab: 'blog' })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    setMorePopover(null);
                    navigateTo('blog');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                >
                  <IoNewspaperOutline className="size-4 text-slate-500 shrink-0" />
                  <span>Blog</span>
                </a>
                <button
                  type="button"
                  onClick={() => triggerComingSoon('Asesorías con expertos')}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <MenuAsesoriasIcon className="size-4 text-slate-400 shrink-0" />
                    <span>Asesorías con expertos</span>
                  </span>
                  {renderProntoBadge()}
                </button>
                {onOpenHelp && (
                  <button
                    type="button"
                    onClick={() => {
                      setMorePopover(null);
                      onOpenHelp();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                  >
                    <IoHeadsetOutline className="size-4 text-slate-500 shrink-0" />
                    <span>Centro de ayuda</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => triggerComingSoon('Mis tickets')}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <IoHelpBuoyOutline className="size-4 text-slate-400 shrink-0" />
                    <span>Mis tickets</span>
                  </span>
                  {renderProntoBadge()}
                </button>
              </>
            )}
            {onOpenFeedback && (
              <button
                type="button"
                onClick={() => {
                  setMorePopover(null);
                  onOpenFeedback();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
              >
                <MenuOpinionIcon className="size-4 text-slate-500 shrink-0" />
                <span>Danos tu opinión</span>
              </button>
            )}
          </div>

          {perms.canAccessHelpSupport && (
            <>
              <div className="my-1.5 border-t border-slate-100" />
              <div className="px-2.5 pb-0.5 text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400">
                BENEFICIOS
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => triggerComingSoon('Beneficios para ti')}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <IoSparklesOutline className="size-4 text-slate-400 shrink-0" />
                    <span>Beneficios para ti</span>
                  </span>
                  {renderProntoBadge()}
                </button>
                <button
                  type="button"
                  onClick={() => triggerComingSoon('Programa de referidos')}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <IoGiftOutline className="size-4 text-slate-400 shrink-0" />
                    <span>Programa de referidos</span>
                  </span>
                  {renderProntoBadge()}
                </button>
                <button
                  type="button"
                  onClick={() => triggerComingSoon('Acceso anticipado')}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <IoFlaskOutline className="size-4 text-slate-400 shrink-0" />
                    <span>Acceso anticipado</span>
                  </span>
                  {renderProntoBadge()}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Dedicated vertical rail for sidebar toggle ONLY across all desktop interfaces */}
      <div className="hidden md:flex flex-col items-center w-8 shrink-0 self-start sticky top-0 h-dvh pt-2.5 z-20 bg-background">
        <button
          type="button"
          onClick={toggleSidebar}
          title={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
          aria-label={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <SidebarToggleIcon className="size-[1.0625rem]" />
        </button>
      </div>

      {/* Right Main Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 min-h-0 bg-background ${
          isDefaultStoreNav
            ? (activeTab === 'inicio' && activeSubTab === 'pedidos') ||
              activeTab === 'chatbot' ||
              hideMobileBottomNav ||
              isWhiteSellerCanvas
              ? 'pb-0'
              : 'pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-0'
            : ''
        }`}
      >
        {/* Unified Top Header across store dashboard routes (removed completely on Conversaciones, Pedidos, Productos, Contactos, and Mi web; hidden on < md for Flujos y Reglas which uses its own compact mobile header) */}
        {isDefaultStoreNav && activeTab !== 'mi-web' && !hideUnifiedHeader && (
          <MobileTopHeader
            isAgentFlowsSubTab={isAgentFlowsSubTab}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={toggleSidebar}
            headerBreadcrumb={headerBreadcrumb}
            isMobileDrawerOpen={isMobileSheetOpen}
            onOpenMobileDrawer={() => {
              setIsNotificationsOpen(false);
              setIsMobileSheetOpen(true);
            }}
            onOpenPlans={onOpenPlans}
            onNavigateToPlans={() => navigateTo('planes')}
            isNotificationsOpen={isNotificationsOpen}
            notifAnchor={notifAnchor}
            onToggleNotifications={() => {
              setCollapsedFlyout(null);
              setMorePopover(null);
              setIsAccountMenuOpen(false);
              setIsMobileSheetOpen(false);
              setNotifAnchor('topbar');
              setIsNotificationsOpen((v) => (notifAnchor !== 'topbar' ? true : !v));
            }}
            topNotificationsTriggerRef={topNotificationsTriggerRef}
            mobileMenuTriggerRef={mobileMenuTriggerRef}
            totalNotifCount={totalNotifCount}
            hasStoreSpecificUnread={hasStoreSpecificUnread}
            canViewPlans={perms.canManageBilling}
          />
        )}

        <div
          className={`flex-1 flex flex-col min-w-0 min-h-0 bg-background ${
            hideUnifiedHeader ? 'pt-0' : 'md:pt-0.5'
          } ${
            (activeTab === 'chatbot' && !isExtraChannelSubTab) ||
            (activeTab === 'inicio' && activeSubTab === 'pedidos') ||
            (activeTab === 'configuracion' && activeSubTab === 'agente-flujos')
              ? 'overflow-hidden'
              : (activeTab === 'productos' && !isCatalogoVisualSubTab) || activeTab === 'contactos'
                ? 'md:overflow-hidden'
                : 'md:overflow-x-clip'
          }`}
        >
          {banner}

          {children}
        </div>
      </div>

      {/* Fixed Floating Mobile Bottom Navigation Capsule (< md) */}
      {isDefaultStoreNav && activeTab !== 'mi-web' && !hideMobileBottomNav && (!isWhiteSellerCanvas || isAgentFlowsSubTab) && (
        <nav
          aria-label="Navegación móvil"
          className="md:hidden fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] inset-x-2.5 z-40 bg-white/95 backdrop-blur-md border border-slate-200/85 rounded-full shadow-[0_0.375rem_1.5rem_rgba(15,23,42,0.12)] px-1.5 py-1 grid grid-cols-5 items-center gap-0.5"
        >
          <a
            href={pathFromState({ tab: 'inicio', subtab: 'general' })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              navigateTo('inicio', 'general');
            }}
            className={`min-h-12 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-colors cursor-pointer select-none active:scale-95 ${
              activeTab === 'inicio' && activeSubTab !== 'pedidos'
                ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MenuInicioIcon className="size-5" />
            <span className="text-xs leading-none">Inicio</span>
          </a>

          <a
            href={pathFromState({ tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onChatbotFilterChange?.('all');
              navigateTo('chatbot', 'inbox');
            }}
            className={`min-h-12 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-colors cursor-pointer select-none active:scale-95 ${
              activeTab === 'chatbot' && !isExtraChannelSubTab
                ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MenuConversacionesIcon className="size-5" />
            <span className="text-xs leading-none">Chats</span>
          </a>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setIsMobileSheetOpen(true)}
              aria-label="Abrir menú completo"
              className="size-11 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white shadow-md flex items-center justify-center cursor-pointer transition-transform active:scale-95 select-none"
            >
              <IoGridOutline className="size-5" />
            </button>
          </div>

          <a
            href={pathFromState({ tab: 'inicio', subtab: 'pedidos' })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              navigateTo('inicio', 'pedidos');
            }}
            className={`relative min-h-12 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-colors cursor-pointer select-none active:scale-95 ${
              activeTab === 'inicio' && activeSubTab === 'pedidos'
                ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="relative">
              <MenuPedidosIcon className="size-5" />
              {pendingOrdersCount > 0 && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-500" />
              )}
            </span>
            <span className="text-xs leading-none">Pedidos</span>
          </a>

          <a
            href={pathFromState({ tab: 'productos', subtab: 'mis-productos' })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              navigateTo('productos', 'mis-productos');
            }}
            className={`min-h-12 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-colors cursor-pointer select-none active:scale-95 ${
              activeTab === 'productos'
                ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MenuProductosIcon className="size-5" />
            <span className="text-xs leading-none">Productos</span>
          </a>
        </nav>
      )}

      {/* Left Slide-Over Mobile Navigation Drawer (< md) */}
      {isDefaultStoreNav && (
        <MobileNavigationDrawer
          open={isMobileSheetOpen}
          onClose={() => setIsMobileSheetOpen(false)}
          returnFocusRef={mobileMenuTriggerRef}
          logo={<LidiniLogo size={24} />}
          storeSlug={storeSlug}
          storeName={storeName}
          balance={balance}
          storeMenuGroups={storeMenuGroups}
          searchableItems={searchableItems}
          expandedSubmenus={expandedSubmenus}
          setExpandedSubmenus={setExpandedSubmenus}
          effectiveTeamModules={effectiveTeamModules}
          onToggleTeamModule={handleToggleTeamModule}
          onNavigateTo={navigateTo}
          onOpenPlans={onOpenPlans}
          onOpenHelp={onOpenHelp}
          onOpenFeedback={onOpenFeedback}
          onOpenBalance={onOpenBalance}
          onNavigateToAdmin={onNavigateToAdmin}
          onSwitchBusiness={onSwitchBusiness}
          onOpenCookiePreferences={() => setIsCookieModalOpen(true)}
          onLogout={onLogout}
          onComingSoon={triggerComingSoon}
          isInstalled={isInstalled}
          isInstallable={isInstallable}
          isIOS={isIOS}
          onInstallApp={install}
          accessRole={accessRole}
        />
      )}

      {/* Confirmation Modal: "¿Quitar [Módulo] de tu equipo?" */}
      <AlertDialog
        open={Boolean(pendingRemoveModule)}
        onOpenChange={(open) => {
          if (!open) setPendingRemoveModule(null);
        }}
      >
        <AlertDialogContent className="max-w-[26.25rem] rounded-2xl p-4 sm:p-5">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base sm:text-[1.0625rem] font-bold text-slate-900 leading-snug">
              ¿Quitar {pendingRemoveModule?.label} de tu equipo?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm md:text-[0.8125rem] text-slate-500 leading-snug">
              Sale de tu menú. Lo que configuraste queda guardado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-1.5">
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-[#b44c3f] hover:bg-[#9c3e32] text-white"
              onClick={() => {
                if (!pendingRemoveModule) return;
                const mod = pendingRemoveModule;
                setPendingRemoveModule(null);
                setIsTeamPopoverOpen(false);
                applyTeamModuleToggle(mod.key, false);
              }}
            >
              Quitar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PushNotificationsModal
        open={isPushModalOpen}
        onOpenChange={(nextOpen) => {
          setIsPushModalOpen(nextOpen);
          if (!nextOpen && !pushSubscribed) {
            try {
              localStorage.setItem('lidini_push_prompt_dismissed_at', String(Date.now()));
            } catch {
              // ignore storage errors
            }
          }
        }}
        pushSupported={pushSupported}
        permission={browserNotifPermission}
        subscribed={pushSubscribed}
        blockedByIframe={pushBlockedByIframe}
        hasAccount={Boolean(accountId)}
        busy={pushBusy}
        onActivate={handleActivateBrowserPush}
        onRefreshStatus={refreshPushState}
        onSendTest={accountId ? handleSendTestPush : undefined}
        testBusy={pushTestBusy}
        isIOS={isIOS}
      />

      <CookiePreferencesModal
        open={isCookieModalOpen}
        onOpenChange={setIsCookieModalOpen}
      />
    </div>
  );
};
