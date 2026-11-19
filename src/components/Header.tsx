import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { playNotificationSound } from '../utils/notificationSound';
import {
  PUSH_STATE_CHANGED_EVENT,
  disableStorePushNotifications,
  enableStorePushNotifications,
  getBrowserNotificationPermission,
  getPushStatusSnapshot,
  isPushNotificationSupported,
  sendTestPushNotification,
  showOrderNotificationViaSW,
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
  MenuCampanasIcon,
  MenuPromocionesIcon,
  MenuContactosIcon,
  MenuMetricasIcon,
  MenuCanalesIcon,
  MenuIntegracionesIcon,
  MenuMetaAdsIcon,
  MenuAsesoriasIcon,
  MenuOpinionIcon,
  MenuChatWebIcon,
  MenuMessengerIcon,
  IoHelpCircleOutline,
  IoLogOutOutline,
  IoOpenOutline,
  IoWalletOutline,
  IoStorefrontOutline,
  IoChevronForwardOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoShieldCheckmarkOutline,
  IoEllipsisHorizontal,
  IoLogoWhatsapp,
  IoLogoInstagram,
  IoLogoTiktok,
  IoPaperPlaneOutline,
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
  IoDownloadOutline,
  IoChatbubbleEllipsesOutline,
} from './Icons';
import { MainTabsNav, MainTabItem, defaultMainTabs } from './MainTabsNav';
import { AnchoredPopover } from './AnchoredPopover';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { notifyAction } from './ActionToast';
import { TeamModulesConfig } from '../types';
import {
  adminPathFromTab,
  isPlainLeftClick,
  pathFromState,
} from '../routing/dashboardRoutes';

export interface HeaderProps {
  activeTab: any;
  onTabChange: (tab: any) => void;
  getTabHref?: (tabId: string) => string | undefined;
  storeSlug?: string;
  storeName?: string;
  userEmail?: string;
  accountId?: string;
  onLogout: () => void;
  onOpenHelp?: () => void;
  balance?: number;
  pendingCount?: number;
  pendingOrdersCount?: number;
  onOpenBalance?: () => void;
  onNavigateToAdmin?: () => void;
  isAdminMode?: boolean;
  adminRole?: string;
  onNavigateToCatalog?: () => void;
  tabs?: MainTabItem[];
  className?: string;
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
  teamModules?: TeamModulesConfig;
  onUpdateTeamModules?: (patch: Partial<TeamModulesConfig>) => Promise<void> | void;
  onTriggerQuickAction?: (action: 'new_campaign' | 'new_automation' | 'sync_meta') => void;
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
  return (
    <header className={`bg-white border-b border-slate-200 sticky top-0 z-30 ${className}`}>
      {/* Top utility row (< md mobile) */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between">
        <div className="flex items-center gap-2 sm:gap-4">
          <LidiniLogo size={24} />

          {isAdminMode ? (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md text-xs font-bold uppercase tracking-wider">
              <span>{adminRole ? adminRole.toUpperCase() : 'ADMIN'}</span>
            </div>
          ) : (
            <a
              href={storeSlug ? `https://lidini.com/${encodeURIComponent(storeSlug)}` : 'https://lidini.com'}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors border border-slate-200/80 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>VER TIENDA</span>
              <IoOpenOutline className="w-4 h-4 text-slate-500 shrink-0" />
            </a>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 text-base font-medium text-slate-700">
          {isAdminMode && onNavigateToCatalog && (
            <a
              href={pathFromState({ tab: 'inicio', subtab: 'general' })}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onNavigateToCatalog();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs sm:text-sm transition-all cursor-pointer border border-slate-200"
            >
              <IoStorefrontOutline className="w-4 h-4 text-[#164e43]" />
              <span className="hidden sm:inline">Mi Catálogo</span>
            </a>
          )}

          {!isAdminMode && (
            <button
              type="button"
              onClick={onOpenBalance}
              aria-label="Saldo"
              className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/90 font-bold text-xs sm:text-sm transition-all cursor-pointer shadow-2xs group relative"
              title={
                pendingCount > 0
                  ? `Tienes ${pendingCount} recarga(s) en proceso de evaluación`
                  : 'Ver saldo y realizar recargas'
              }
            >
              <IoWalletOutline className="w-5 h-5 sm:w-4 sm:h-4 text-emerald-700 group-hover:scale-110 transition-transform shrink-0" />
              <span className="hidden sm:inline font-bold tracking-wider text-xs text-emerald-800">SALDO</span>
              {pendingCount > 0 && (
                <span className="inline-flex items-center justify-center bg-amber-500 text-white text-xs font-bold min-w-4.5 h-4.5 px-1 rounded-full animate-pulse shadow-xs">
                  {pendingCount}
                </span>
              )}
            </button>
          )}

          {!isAdminMode && onNavigateToAdmin && (
            <a
              href={adminPathFromTab('resumen')}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onNavigateToAdmin();
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#164034] text-white font-bold text-xs sm:text-sm transition-all cursor-pointer shadow-xs"
              title="Panel Administrativo Central (/admin)"
            >
              <span className="font-bold text-xs tracking-wider">ADMIN</span>
            </a>
          )}

          <PWAInstallButton variant="header" />

          {!isAdminMode && onOpenHelp && (
            <button
              onClick={onOpenHelp}
              className="flex items-center gap-1.5 hover:text-slate-900 transition-colors cursor-pointer p-1"
              title="Ayuda"
            >
              <IoHelpCircleOutline className="w-5 h-5 text-slate-700" />
              <span className="hidden md:inline">Ayuda</span>
            </button>
          )}

          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 hover:text-slate-900 transition-colors cursor-pointer p-1"
            title="Salir"
          >
            <IoLogOutOutline className="w-5 h-5 text-slate-700" />
            <span className="hidden md:inline">Salir</span>
          </button>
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
  teamModules,
  onUpdateTeamModules,
  onTriggerQuickAction,
  storeSlug,
  storeName,
  userEmail,
  accountId,
  onLogout,
  onOpenHelp,
  balance = 0,
  pendingCount = 0,
  pendingOrdersCount = 0,
  onOpenBalance,
  onNavigateToAdmin,
  isAdminMode = false,
  adminRole,
  onNavigateToCatalog,
  tabs,
}) => {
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
          activeSubTab === 'vendedor-faq' ||
          activeSubTab === 'vendedor-plantillas'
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

  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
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
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(false);
  const [pushBusy, setPushBusy] = useState<boolean>(false);
  const [pushTestBusy, setPushTestBusy] = useState<boolean>(false);
  const lastSwPushReceivedAtRef = useRef<number>(0);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [menuSearchQuery, setMenuSearchQuery] = useState('');
  const [activeCommandIndex, setActiveCommandIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const collapsedSearchPopoverRef = useRef<HTMLDivElement>(null);
  const commandListRef = useRef<HTMLDivElement>(null);

  const [teamPopover, setTeamPopover] = useState<{ top: number; left: number } | null>(null);
  const teamPopoverRef = useRef<HTMLDivElement>(null);
  const teamTriggerRef = useRef<HTMLButtonElement>(null);

  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const [mobileMoreSubmenuOpen, setMobileMoreSubmenuOpen] = useState(false);
  const [isMobileTeamModalOpen, setIsMobileTeamModalOpen] = useState(false);
  const [mobileSheetSearchOpen, setMobileSheetSearchOpen] = useState(false);
  const [mobileSheetSearchQuery, setMobileSheetSearchQuery] = useState('');
  const [mobileAccountExpanded, setMobileAccountExpanded] = useState(false);
  const [mobileShortcutStepsOpen, setMobileShortcutStepsOpen] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [pendingRemoveModule, setPendingRemoveModule] = useState<{
    key: 'showCommentsModule' | 'showCampaignsModule' | 'showMiWebModule';
    label: string;
  } | null>(null);

  const effectiveTeamModules: TeamModulesConfig = {
    sellerActive: teamModules?.sellerActive ?? true,
    showCommentsModule: teamModules?.showCommentsModule ?? true,
    showCampaignsModule: teamModules?.showCampaignsModule ?? true,
    showMiWebModule: teamModules?.showMiWebModule ?? true,
  };

  const applyTeamModuleToggle = (
    key: keyof TeamModulesConfig,
    nextVal: boolean
  ) => {
    onUpdateTeamModules?.({ [key]: nextVal });
    if (key === 'showCommentsModule' && !nextVal && activeTab === 'comentarios') {
      navigateTo('inicio', 'general');
    }
    if (key === 'showCampaignsModule' && !nextVal && activeTab === 'campanas') {
      navigateTo('inicio', 'general');
    }
    if (key === 'showMiWebModule' && !nextVal && activeTab === 'mi-web') {
      navigateTo('inicio', 'general');
    }
  };

  const handleToggleTeamModule = (
    key: keyof TeamModulesConfig,
    nextVal: boolean,
    label?: string
  ) => {
    if (
      !nextVal &&
      (key === 'showCommentsModule' ||
        key === 'showCampaignsModule' ||
        key === 'showMiWebModule')
    ) {
      const fallbackLabel =
        label ||
        (key === 'showCommentsModule'
          ? 'Comentarios'
          : key === 'showCampaignsModule'
            ? 'Campañas'
            : 'Mi web');
      setPendingRemoveModule({ key, label: fallbackLabel });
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
    setIsAccountMenuOpen(false);
    setIsNotificationsOpen(false);
    setTeamPopover(null);
    setIsMobileSheetOpen(false);
    setMobileMoreSubmenuOpen(false);
    setIsMobileTeamModalOpen(false);
    setMobileSheetSearchOpen(false);
    setMobileSheetSearchQuery('');
    setMobileAccountExpanded(false);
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
        activeSubTab === 'vendedor-faq' ||
        activeSubTab === 'vendedor-plantillas'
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
      setActiveCommandIndex(0);
      const id = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(id);
    } else {
      setMenuSearchQuery('');
      setActiveCommandIndex(0);
    }
  }, [isSearchOpen]);

  useEffect(() => {
    setActiveCommandIndex(0);
  }, [menuSearchQuery]);

  useEffect(() => {
    if (!sidebarCollapsed || !isSearchOpen || !commandListRef.current) return;
    const activeEl = commandListRef.current.querySelector<HTMLElement>(
      `[data-cmd-index="${activeCommandIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeCommandIndex, sidebarCollapsed, isSearchOpen]);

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
        teamPopoverRef.current &&
        !teamPopoverRef.current.contains(target) &&
        teamTriggerRef.current &&
        !teamTriggerRef.current.contains(target)
      ) {
        setTeamPopover(null);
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
        collapsedSearchPopoverRef.current &&
        !collapsedSearchPopoverRef.current.contains(target) &&
        searchTriggerRef.current &&
        !searchTriggerRef.current.contains(target)
      ) {
        setIsSearchOpen(false);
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
        setTeamPopover(null);
        setIsNotificationsOpen(false);
        setIsAccountMenuOpen(false);
        setIsSearchOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        setCollapsedFlyout(null);
        setCollapsedTooltip(null);
        setMorePopover(null);
        setTeamPopover(null);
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
    if (!teamPopover || !teamPopoverRef.current) return;
    const clampPosition = () => {
      if (!teamPopoverRef.current) return;
      const rect = teamPopoverRef.current.getBoundingClientRect();
      const margin = 12;
      const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
      const triggerRect = teamTriggerRef.current?.getBoundingClientRect();
      const desiredTop = triggerRect ? triggerRect.top : teamPopover.top;
      const clampedTop = Math.min(Math.max(margin, desiredTop), maxTop);
      if (Math.abs(clampedTop - teamPopover.top) > 1) {
        setTeamPopover((prev) => (prev ? { ...prev, top: clampedTop } : null));
      }
    };
    clampPosition();
    window.addEventListener('resize', clampPosition);
    return () => window.removeEventListener('resize', clampPosition);
  }, [teamPopover]);

  useLayoutEffect(() => {
    if (sidebarCollapsed && navRef.current) {
      navRef.current.scrollTop = 0;
    }
  }, [sidebarCollapsed]);

  const toggleSidebar = () => {
    setCollapsedFlyout(null);
    setCollapsedTooltip(null);
    setMorePopover(null);
    setTeamPopover(null);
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
    setTeamPopover(null);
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
    activeSubTab === 'vendedor-faq' ||
    activeSubTab === 'vendedor-plantillas';
  const isAccountConfigSubTab =
    activeSubTab === 'cuenta' || activeSubTab === 'cuenta-api-keys';
  const isExtraChannelSubTab =
    activeTab === 'chatbot' && Boolean(activeSubTab && activeSubTab.startsWith('canal-'));
  const isCatalogoVisualSubTab =
    activeTab === 'productos' && activeSubTab === 'catalogo-visual';

  const isWhiteSellerCanvas =
    isDefaultStoreNav &&
    activeTab === 'configuracion' &&
    (isSellerConfigSubTab || isAccountConfigSubTab);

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
                    : activeSubTab === 'vendedor-faq'
                      ? 'Preguntas frecuentes'
                      : 'Plantillas';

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
      const channelTitle =
        activeSubTab === 'canal-whatsapp'
          ? 'WhatsApp'
          : activeSubTab === 'canal-instagram'
            ? 'Instagram'
            : activeSubTab === 'canal-messenger'
              ? 'Messenger'
              : activeSubTab === 'canal-tiktok'
                ? 'TikTok'
                : activeSubTab === 'canal-telegram'
                  ? 'Telegram'
                  : activeSubTab === 'canal-chatweb'
                    ? 'Chat web'
                    : 'Meta Ads';
      return {
        parent: 'Canales',
        mobileParentShort: 'Can...',
        title: channelTitle,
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
    if (activeTab === 'campanas') return { title: 'Campañas' };
    if (activeTab === 'comentarios') return { title: 'Comentarios' };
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
        icon: <MenuInicioIcon className="w-[21px] h-[21px]" />,
        isActive: activeTab === 'inicio' && activeSubTab !== 'pedidos',
        onClick: () => navigateTo('inicio', 'general'),
      },
      {
        id: 'conversaciones',
        label: 'Conversaciones',
        icon: <MenuConversacionesIcon className="w-[21px] h-[21px]" />,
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
        icon: <MenuPedidosIcon className="w-[21px] h-[21px]" />,
        badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
        isActive: (activeTab === 'inicio' && activeSubTab === 'pedidos') || activeTab === 'caja',
        subItems: [
          {
            id: 'todos-pedidos',
            label: 'Todos los pedidos',
            href: pathFromState({ tab: 'inicio', subtab: 'pedidos' }),
            icon: <MenuPedidosIcon className="w-4 h-4" />,
            badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
            isActive: activeTab === 'inicio' && activeSubTab === 'pedidos',
            onClick: () => navigateTo('inicio', 'pedidos'),
          },
          {
            id: 'caja',
            label: 'Caja',
            href: pathFromState({ tab: 'caja' }),
            icon: <MenuCajaIcon className="w-4 h-4" />,
            isActive: activeTab === 'caja',
            onClick: () => navigateTo('caja'),
          },
        ],
      },
      {
        id: 'productos',
        label: 'Productos',
        icon: <MenuProductosIcon className="w-[21px] h-[21px]" />,
        isActive: activeTab === 'productos',
        subItems: [
          {
            id: 'mis-productos',
            label: 'Mis productos',
            href: pathFromState({ tab: 'productos', subtab: 'mis-productos' }),
            icon: <MenuProductosIcon className="w-4 h-4" />,
            isActive: activeTab === 'productos' && !isCatalogoVisualSubTab,
            onClick: () => navigateTo('productos', 'mis-productos'),
          },
          {
            id: 'catalogo-visual',
            label: 'Catálogo visual',
            href: pathFromState({ tab: 'productos', subtab: 'catalogo-visual' }),
            icon: <IoImagesOutline className="w-4 h-4" />,
            isActive: isCatalogoVisualSubTab,
            onClick: () => navigateTo('productos', 'catalogo-visual'),
          },
        ],
      },
    ],
    equipo: [
      {
        id: 'vendedor',
        label: 'Vendedor',
        href: pathFromState({ tab: 'configuracion', subtab: 'vendedor-resumen' }),
        icon: <MenuVendedorIcon className="w-[21px] h-[21px]" />,
        isActive: activeTab === 'configuracion' && isSellerConfigSubTab,
        onClick: () => navigateTo('configuracion', 'vendedor-resumen'),
        subItems: [
          {
            id: 'tu-negocio',
            label: 'Tu negocio',
            href: pathFromState({ tab: 'configuracion', subtab: 'informacion-general' }),
            icon: <IoStorefrontOutline className="w-4 h-4" />,
            isActive: activeTab === 'configuracion' && activeSubTab === 'informacion-general',
            onClick: () => navigateTo('configuracion', 'informacion-general'),
          },
          {
            id: 'envios-plazos',
            label: 'Envíos y plazos',
            href: pathFromState({ tab: 'configuracion', subtab: 'envios-plazos' }),
            icon: <IoCarOutline className="w-4 h-4" />,
            isActive: activeTab === 'configuracion' && activeSubTab === 'envios-plazos',
            onClick: () => navigateTo('configuracion', 'envios-plazos'),
          },
          {
            id: 'metodos-pago',
            label: 'Métodos de pago',
            href: pathFromState({ tab: 'configuracion', subtab: 'metodos-pago' }),
            icon: <IoCardOutline className="w-4 h-4" />,
            isActive: activeTab === 'configuracion' && activeSubTab === 'metodos-pago',
            onClick: () => navigateTo('configuracion', 'metodos-pago'),
          },
          {
            id: 'agente-ai',
            label: 'Agente AI',
            icon: <MenuVendedorIcon className="w-4 h-4" />,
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
            icon: <MenuRecordatoriosIcon className="w-4 h-4" />,
            badgeText: 'Nuevo',
            isActive:
              activeTab === 'configuracion' && activeSubTab === 'vendedor-recordatorios',
            onClick: () => navigateTo('configuracion', 'vendedor-recordatorios'),
          },
          {
            id: 'preguntas-frecuentes',
            label: 'Preguntas frecuentes',
            href: pathFromState({ tab: 'configuracion', subtab: 'vendedor-faq' }),
            icon: <MenuPreguntasIcon className="w-4 h-4" />,
            isActive: activeTab === 'configuracion' && activeSubTab === 'vendedor-faq',
            onClick: () => navigateTo('configuracion', 'vendedor-faq'),
          },
          {
            id: 'plantillas',
            label: 'Plantillas',
            href: pathFromState({ tab: 'configuracion', subtab: 'vendedor-plantillas' }),
            icon: <IoGridOutline className="w-4 h-4" />,
            isActive: activeTab === 'configuracion' && activeSubTab === 'vendedor-plantillas',
            onClick: () => navigateTo('configuracion', 'vendedor-plantillas'),
          },
        ],
      },
      ...(effectiveTeamModules.showCommentsModule
        ? [
            {
              id: 'comentarios',
              label: 'Comentarios',
              href: pathFromState({ tab: 'comentarios' }),
              icon: <IoChatbubbleEllipsesOutline className="w-[21px] h-[21px]" />,
              badgeText: 'Nuevo',
              isActive: activeTab === 'comentarios',
              onClick: () => navigateTo('comentarios'),
            } satisfies SidebarEntry,
          ]
        : []),
      ...(effectiveTeamModules.showCampaignsModule
        ? [
            {
              id: 'campanas',
              label: 'Campañas',
              href: pathFromState({ tab: 'campanas' }),
              icon: <MenuCampanasIcon className="w-[21px] h-[21px]" />,
              isActive: activeTab === 'campanas',
              onClick: () => navigateTo('campanas'),
            } satisfies SidebarEntry,
          ]
        : []),
      ...(effectiveTeamModules.showMiWebModule
        ? [
            {
              id: 'mi-web',
              label: 'Mi web',
              href: pathFromState({ tab: 'mi-web' }),
              icon: <MenuMiWebIcon className="w-[21px] h-[21px]" />,
              isActive: activeTab === 'mi-web',
              onClick: () => navigateTo('mi-web'),
            } satisfies SidebarEntry,
          ]
        : []),
    ],
    negocio: [
      {
        id: 'promociones',
        label: 'Promociones',
        href: pathFromState({ tab: 'promociones' }),
        icon: <MenuPromocionesIcon className="w-[21px] h-[21px]" />,
        isActive: activeTab === 'promociones',
        onClick: () => navigateTo('promociones'),
      },
      {
        id: 'contactos',
        label: 'Contactos',
        href: pathFromState({ tab: 'contactos' }),
        icon: <MenuContactosIcon className="w-[21px] h-[21px]" />,
        isActive: activeTab === 'contactos',
        onClick: () => navigateTo('contactos'),
      },
      {
        id: 'metricas',
        label: 'Métricas',
        href: pathFromState({ tab: 'reportes' }),
        icon: <MenuMetricasIcon className="w-[21px] h-[21px]" />,
        isActive: activeTab === 'reportes',
        onClick: () => navigateTo('reportes'),
      },
      {
        id: 'canales',
        label: 'Canales',
        icon: <MenuCanalesIcon className="w-[21px] h-[21px]" />,
        isActive: isExtraChannelSubTab,
        rightIcon: <IoLogoWhatsapp className="w-4 h-4 text-[#16a34a]" />,
        subItems: [
          {
            id: 'canal-whatsapp',
            label: 'WhatsApp',
            href: pathFromState({ tab: 'chatbot', subtab: 'canal-whatsapp' }),
            icon: <IoLogoWhatsapp className="w-4 h-4 text-[#16a34a]" />,
            rightDotColor: 'bg-[#10b981]',
            isActive: activeTab === 'chatbot' && activeSubTab === 'canal-whatsapp',
            onClick: () => navigateTo('chatbot', 'canal-whatsapp'),
          },
          {
            id: 'canal-instagram',
            label: 'Instagram',
            href: pathFromState({ tab: 'chatbot', subtab: 'canal-instagram' }),
            icon: <IoLogoInstagram className="w-4 h-4" />,
            isActive: activeTab === 'chatbot' && activeSubTab === 'canal-instagram',
            onClick: () => navigateTo('chatbot', 'canal-instagram'),
          },
          {
            id: 'canal-messenger',
            label: 'Messenger',
            href: pathFromState({ tab: 'chatbot', subtab: 'canal-messenger' }),
            icon: <MenuMessengerIcon className="w-4 h-4" />,
            isActive: activeTab === 'chatbot' && activeSubTab === 'canal-messenger',
            onClick: () => navigateTo('chatbot', 'canal-messenger'),
          },
          {
            id: 'canal-tiktok',
            label: 'TikTok',
            href: pathFromState({ tab: 'chatbot', subtab: 'canal-tiktok' }),
            icon: <IoLogoTiktok className="w-4 h-4" />,
            isActive: activeTab === 'chatbot' && activeSubTab === 'canal-tiktok',
            onClick: () => navigateTo('chatbot', 'canal-tiktok'),
          },
          {
            id: 'canal-telegram',
            label: 'Telegram',
            href: pathFromState({ tab: 'chatbot', subtab: 'canal-telegram' }),
            icon: <IoPaperPlaneOutline className="w-4 h-4" />,
            isActive: activeTab === 'chatbot' && activeSubTab === 'canal-telegram',
            onClick: () => navigateTo('chatbot', 'canal-telegram'),
          },
          {
            id: 'canal-chatweb',
            label: 'Chat web',
            href: pathFromState({ tab: 'chatbot', subtab: 'canal-chatweb' }),
            icon: <MenuChatWebIcon className="w-4 h-4" />,
            isActive: activeTab === 'chatbot' && activeSubTab === 'canal-chatweb',
            onClick: () => navigateTo('chatbot', 'canal-chatweb'),
          },
          {
            id: 'canal-metaads',
            label: 'Meta Ads',
            href: pathFromState({ tab: 'chatbot', subtab: 'canal-metaads' }),
            icon: <MenuMetaAdsIcon className="w-4 h-4" />,
            isActive: activeTab === 'chatbot' && activeSubTab === 'canal-metaads',
            onClick: () => navigateTo('chatbot', 'canal-metaads'),
          },
        ],
      },
      {
        id: 'integraciones',
        label: 'Integraciones',
        href: pathFromState({ tab: 'integraciones' }),
        icon: <MenuIntegracionesIcon className="w-[21px] h-[21px]" />,
        isActive: activeTab === 'integraciones',
        onClick: () => navigateTo('integraciones'),
      },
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
    setNotificationSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('lidini_notif_sound', String(next));
        window.dispatchEvent(new Event('lidini:notif-sound-changed'));
      } catch {
        // ignore
      }
      if (next) {
        playNotificationSound('success', true);
      }
      return next;
    });
  };

  const refreshPushState = async () => {
    const snap = await getPushStatusSnapshot(accountId);
    setBrowserNotifPermission(snap.permission);
    setPushSubscribed(snap.subscribed);
  };

  useEffect(() => {
    void refreshPushState();
    const onPushChanged = () => {
      void refreshPushState();
    };
    window.addEventListener(PUSH_STATE_CHANGED_EVENT, onPushChanged);

    let onSwMessage: ((ev: MessageEvent) => void) | undefined;
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      onSwMessage = (ev: MessageEvent) => {
        if (ev.data?.type === 'LIDINI_PUSH_RECEIVED' && ev.data?.payload?.type === 'order.created') {
          lastSwPushReceivedAtRef.current = Date.now();
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      window.removeEventListener(PUSH_STATE_CHANGED_EVENT, onPushChanged);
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

  const prevOrdersCountRef = useRef<number | null>(null);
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
  }, [pendingOrdersCount, pendingCount, notificationSoundEnabled, browserNotifPermission, accountId]);

  const handleToggleBrowserPush = async () => {
    if (pushBusy) return;
    if (!pushSupported) {
      setBrowserNotifPermission('unsupported');
      return;
    }
    setPushBusy(true);
    try {
      if (browserNotifPermission === 'granted' && pushSubscribed) {
        await disableStorePushNotifications(accountId);
        setPushSubscribed(false);
        notifyAction('Notificaciones push desactivadas en este dispositivo', 'info');
        return;
      }

      if (!accountId) {
        const result = await Notification.requestPermission();
        setBrowserNotifPermission(result);
        return;
      }

      const snap = await enableStorePushNotifications(accountId);
      setBrowserNotifPermission(snap.permission);
      setPushSubscribed(snap.subscribed);
      if (snap.permission === 'granted' && snap.subscribed) {
        notifyAction('Alertas push de nuevos pedidos activadas', 'success');
      } else if (snap.permission === 'denied') {
        notifyAction('Permiso de notificaciones bloqueado en el navegador', 'error');
      }
    } catch (err: any) {
      notifyAction(err?.message || 'No se pudieron activar las notificaciones push', 'error');
    } finally {
      setPushBusy(false);
    }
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
      {
        id: 'search-configuracion',
        label: 'Configuración',
        href: pathFromState({ tab: 'configuracion', subtab: 'cuenta', businessConfigTab: 'cuenta' }),
        group: 'Más',
        icon: <IoSettingsOutline className="w-[18px] h-[18px]" />,
        onSelect: () => {
          navigateTo('configuracion', 'cuenta');
          setIsSearchOpen(false);
        },
      },
      {
        id: 'search-api-keys',
        label: 'Claves API',
        href: pathFromState({
          tab: 'configuracion',
          subtab: 'cuenta-api-keys',
          businessConfigTab: 'api_keys',
        }),
        group: 'Más',
        icon: <IoKeyOutline className="w-[18px] h-[18px]" />,
        onSelect: () => {
          navigateTo('configuracion', 'cuenta-api-keys');
          setIsSearchOpen(false);
        },
      },
      ...(onOpenHelp
        ? [
            {
              id: 'search-centro-ayuda',
              label: 'Centro de ayuda',
              group: 'Más',
              icon: <IoHeadsetOutline className="w-[18px] h-[18px]" />,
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
              icon: <MenuOpinionIcon className="w-[18px] h-[18px]" />,
              onSelect: () => {
                setIsSearchOpen(false);
                onOpenFeedback();
              },
            },
          ]
        : []),
      {
        id: 'search-planes',
        label: 'Planes y precios',
        href: pathFromState({ tab: 'planes' }),
        icon: <MenuPromocionesIcon className="w-[18px] h-[18px]" />,
        onSelect: () => {
          setIsSearchOpen(false);
          if (onOpenPlans) {
            onOpenPlans();
          } else {
            navigateTo('planes');
          }
        },
      },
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

  const quickActionsAll: SearchMenuResult[] = isDefaultStoreNav
    ? [
        {
          id: 'quick-nueva-campana',
          label: 'Nueva campaña',
          href: pathFromState({
            tab: 'campanas',
            campaignsTab: 'campanas',
            campaignsAction: 'new-campaign',
          }),
          onSelect: () => {
            if (!effectiveTeamModules.showCampaignsModule) {
              handleToggleTeamModule('showCampaignsModule', true);
            }
            navigateTo('campanas');
            onTriggerQuickAction?.('new_campaign');
            setIsSearchOpen(false);
          },
        },
        {
          id: 'quick-nueva-automatizacion',
          label: 'Nueva automatización',
          href: pathFromState({ tab: 'campanas' }),
          onSelect: () => {
            if (!effectiveTeamModules.showCampaignsModule) {
              handleToggleTeamModule('showCampaignsModule', true);
            }
            navigateTo('campanas');
            onTriggerQuickAction?.('new_automation');
            setIsSearchOpen(false);
          },
        },
        {
          id: 'quick-importar-csv',
          label: 'Importar CSV',
          href: pathFromState({ tab: 'contactos' }),
          onSelect: () => {
            navigateTo('contactos');
            setIsSearchOpen(false);
          },
        },
        {
          id: 'quick-sincronizar-meta',
          label: 'Sincronizar con Meta',
          href: pathFromState({ tab: 'campanas' }),
          onSelect: () => {
            if (!effectiveTeamModules.showCampaignsModule) {
              handleToggleTeamModule('showCampaignsModule', true);
            }
            navigateTo('campanas');
            onTriggerQuickAction?.('sync_meta');
            setIsSearchOpen(false);
          },
        },
      ]
    : [];

  const commandQuickActions = normalizedQuery
    ? quickActionsAll.filter((item) => item.label.toLowerCase().includes(normalizedQuery))
    : quickActionsAll;

  const commandNavItems = normalizedQuery ? filteredSearchResults : topCommandNavItems;
  const visibleCommandItems = [...commandQuickActions, ...commandNavItems];

  const handleCommandInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visibleCommandItems.length === 0) return;
      setActiveCommandIndex((prev) => (prev + 1) % visibleCommandItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visibleCommandItems.length === 0) return;
      setActiveCommandIndex(
        (prev) => (prev - 1 + visibleCommandItems.length) % visibleCommandItems.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const targetItem = visibleCommandItems[activeCommandIndex];
      if (targetItem) {
        targetItem.onSelect();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsSearchOpen(false);
    }
  };

  const totalNotifCount = pendingOrdersCount + pendingCount;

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
    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80 leading-none shrink-0">
      {text}
    </span>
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

    const mainTriggerClass = `flex items-center cursor-pointer min-w-0 ${
      sidebarCollapsed
        ? 'justify-center w-9 h-8'
        : 'flex-1 gap-2.5 px-2.5 py-1.5 text-[13.5px] text-left'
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
      <div key={entry.id} className={sidebarCollapsed ? '' : 'space-y-0.5'}>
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
              className="pr-2.5 py-1.5 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {typeof entry.badge === 'number' && entry.badge > 0 && (
                <span className="px-1.5 py-0.5 text-[11px] font-bold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80 rounded-full leading-none tabular-nums">
                  {entry.badge}
                </span>
              )}
              {entry.badgeText && renderProntoBadge(entry.badgeText)}
              {entry.rightIcon && (
                <span className="shrink-0 flex items-center">{entry.rightIcon}</span>
              )}
              {hasSubItems &&
                (isSubmenuOpen ? (
                  <IoChevronDownOutline className={`w-3.5 h-3.5 ${entry.isActive ? 'text-[#164e43]' : 'text-slate-400'}`} />
                ) : (
                  <IoChevronForwardOutline className={`w-3.5 h-3.5 ${entry.isActive ? 'text-[#164e43]' : 'text-slate-400'}`} />
                ))}
            </button>
          )}

          {sidebarCollapsed && typeof entry.badge === 'number' && entry.badge > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-amber-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none pointer-events-none">
              {entry.badge}
            </span>
          )}
        </div>

        {/* Expanded submenu tree */}
        {isSubmenuOpen && entry.subItems && (
          <div className="ml-5 pl-2.5 py-0.5 border-l border-slate-200/90 space-y-0.5">
            {entry.subItems.map((sub) => {
              const hasNested = Boolean(sub.subItems && sub.subItems.length > 0);
              const isNestedOpen = hasNested && Boolean(expandedSubmenus[sub.id]);
              const subClass = `w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[13px] transition-colors cursor-pointer text-left ${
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
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-500 text-white rounded-full leading-none tabular-nums">
                        {sub.badge}
                      </span>
                    )}
                    {sub.badgeText && renderProntoBadge(sub.badgeText)}
                    {sub.rightDotColor && (
                      <span className={`w-2 h-2 rounded-full ${sub.rightDotColor}`} />
                    )}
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
                <div key={sub.id} className="space-y-0.5">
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
                    <div className="ml-4 pl-2.5 py-0.5 border-l border-slate-200/90 space-y-0.5">
                      {sub.subItems.map((nested) => {
                        const nestedClass = `w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[12.5px] transition-colors cursor-pointer text-left ${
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
        className={`hidden md:flex flex-col shrink-0 self-start bg-[#f8fafc] sticky top-0 h-[100dvh] z-30 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {/* Top logo + Notifications & Search actions */}
        <div
          className={`flex shrink-0 ${
            sidebarCollapsed
              ? 'flex-col items-center gap-0.5 pt-2.5 pb-1 px-2'
              : 'items-center justify-between pt-3 pb-1.5 px-3.5'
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
              <IoNotificationsOutline className="w-[21px] h-[21px]" />
              {totalNotifCount > 0 && (
                <span className={`absolute w-2 h-2 rounded-full bg-amber-500 ${sidebarCollapsed ? 'top-1 right-1' : 'top-1.5 right-1.5'}`} />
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
              <IoSearchOutline className="w-[21px] h-[21px]" />
            </button>
          </div>
        </div>

        {/* Store / Admin selector pill (hidden when collapsed in store mode) */}
        {(!sidebarCollapsed || isAdminMode) && (
          <div className={`pb-2 shrink-0 ${sidebarCollapsed ? 'px-2' : 'px-3'}`}>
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
                    <IoStorefrontOutline className="w-4 h-4" />
                  </a>
                ) : (
                  <div
                    title={adminRole ? adminRole.toUpperCase() : 'ADMIN'}
                    className="mx-auto flex items-center justify-center w-10 h-10 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800"
                  >
                    <IoShieldCheckmarkOutline className="w-4 h-4" />
                  </div>
                )
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-2 space-y-2">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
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
                        <IoStorefrontOutline className="w-4 h-4 text-[#164e43]" />
                        <span>Mi Catálogo</span>
                      </span>
                      <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400" />
                    </a>
                  )}
                </div>
              )
            ) : (
              <a
                href={storeSlug ? `https://lidini.com/${encodeURIComponent(storeSlug)}` : 'https://lidini.com'}
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir tienda en lidini.com"
                className="flex items-center justify-between gap-2 w-full px-3 py-1.5 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer shadow-2xs"
              >
                <span className="text-[13px] font-semibold text-slate-800 truncate">
                  {storeSlug || 'Mi tienda'}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 shrink-0">
                  <span>VER TIENDA</span>
                  <IoOpenOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </span>
              </a>
            )}
          </div>
        )}

        {/* Inline Menu Search Input (when expanded & search active) */}
        {!sidebarCollapsed && isSearchOpen && (
          <div className="px-3 pb-2.5 shrink-0">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white border-2 border-[#10b981] shadow-2xs">
              <IoSearchOutline className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={menuSearchQuery}
                onChange={(e) => setMenuSearchQuery(e.target.value)}
                placeholder="Buscar en el menú..."
                className="flex-1 min-w-0 bg-transparent text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
              <kbd className="px-1.5 py-0.5 text-[10px] font-medium text-slate-400 bg-slate-50 border border-slate-200 rounded-md shrink-0">
                Ctrl+K
              </kbd>
            </div>
          </div>
        )}

        {/* Vertical Menu (non-scrollable in collapsed mode: only shows items fitting viewport height) */}
        <nav
          ref={navRef}
          aria-label="Menú principal"
          className={`flex-1 min-h-0 py-0.5 ${
            sidebarCollapsed ? 'overflow-hidden px-2 space-y-0' : 'overflow-y-auto px-2.5 space-y-0.5'
          }`}
        >
          {!sidebarCollapsed && isSearchOpen && normalizedQuery ? (
            filteredSearchResults.length > 0 ? (
              <div className="space-y-0.5">
                {filteredSearchResults.map((item) => {
                  const rowCls = `w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13px] transition-colors cursor-pointer text-left ${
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
                            <span className="block text-[11px] text-slate-400 truncate">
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
              <div className={sidebarCollapsed ? 'space-y-0' : 'space-y-0.5'}>{storeMenuGroups.top.map(renderSidebarEntry)}</div>

              {/* MI EQUIPO */}
              {sidebarCollapsed && <div className="my-1.5 mx-2.5 border-t border-slate-200/80" />}
              <div className={`${sidebarCollapsed ? 'space-y-0' : 'pt-2.5 mt-1 space-y-0.5'}`}>
                {!sidebarCollapsed && (
                  <div className="px-2.5 pb-1 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      MI EQUIPO
                    </span>
                    <button
                      ref={teamTriggerRef}
                      type="button"
                      onClick={(e) => {
                        setMorePopover(null);
                        setCollapsedFlyout(null);
                        setIsNotificationsOpen(false);
                        setIsAccountMenuOpen(false);
                        if (teamPopover) {
                          setTeamPopover(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const top = Math.max(12, Math.min(rect.top - 10, window.innerHeight - 200));
                        const left = Math.max(12, Math.min(rect.right + 12, window.innerWidth - 316));
                        setTeamPopover({ top, left });
                      }}
                      title="Tu equipo"
                      aria-label="Tu equipo"
                      className={`w-5 h-5 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                        teamPopover
                          ? 'bg-[#164e43] text-white'
                          : 'bg-[#f0fdf4] hover:bg-emerald-100 text-[#164e43]'
                      }`}
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {storeMenuGroups.equipo.map(renderSidebarEntry)}
              </div>

              {/* MI NEGOCIO */}
              {sidebarCollapsed && <div className="my-1.5 mx-2.5 border-t border-slate-200/80" />}
              <div className={`${sidebarCollapsed ? 'space-y-0' : 'pt-2.5 mt-1 space-y-0.5'}`}>
                {!sidebarCollapsed && (
                  <div className="px-2.5 pb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                      : 'justify-between gap-1 px-2.5 py-1.5 text-[13.5px] text-left'
                  } ${
                    morePopover || (activeTab === 'configuracion' && activeSubTab === 'cuenta')
                      ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/85 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <IoEllipsisHorizontal className="w-[21px] h-[21px] text-slate-500 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">Más</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </button>
              </div>
            </>
          ) : (
            adminEntries.map(renderSidebarEntry)
          )}
        </nav>

        {/* Bottom Footer */}
        <div className={`mt-auto shrink-0 border-t border-slate-200/80 space-y-1 ${sidebarCollapsed ? 'p-1.5' : 'px-2.5 py-2'}`}>
          {!isAdminMode && (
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
              className={`flex items-center rounded-xl text-[13.5px] transition-colors cursor-pointer ${
                sidebarCollapsed ? 'w-9 h-8 mx-auto justify-center' : 'w-full gap-2.5 px-2.5 py-1.5'
              } ${
                activeTab === 'planes'
                  ? 'bg-white text-slate-950 font-semibold shadow-2xs ring-1 ring-slate-200/70'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/85 font-medium'
              }`}
            >
              <MenuPromocionesIcon
                className={`w-[21px] h-[21px] shrink-0 ${
                  activeTab === 'planes' ? 'text-[#164e43]' : 'text-slate-500'
                }`}
              />
              {!sidebarCollapsed && <span className="truncate">Planes y precios</span>}
            </a>
          )}

          {!isAdminMode && onNavigateToAdmin && (
            <a
              href={adminPathFromTab('resumen')}
              onMouseEnter={(e) => showCollapsedTooltip('ADMIN', e.currentTarget)}
              onMouseLeave={hideCollapsedTooltip}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                hideCollapsedTooltip();
                onNavigateToAdmin();
              }}
              aria-label="Panel Administrativo Central"
              className={`flex items-center justify-center gap-1.5 rounded-xl bg-[#164e43] hover:bg-[#164034] text-white font-bold text-xs tracking-wider transition-colors cursor-pointer ${
                sidebarCollapsed ? 'w-8 h-8 mx-auto' : 'w-full px-3 py-1.5'
              }`}
            >
              {sidebarCollapsed ? <IoShieldCheckmarkOutline className="w-4 h-4" /> : <span>ADMIN</span>}
            </a>
          )}

          {/* Account + Saldo split footer (or compact avatar circle when collapsed) */}
          <div ref={accountMenuRef} className={`relative ${sidebarCollapsed ? 'pt-0.5' : 'pt-1 border-t border-slate-200/70'}`}>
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
                  {!isAdminMode && (
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white ${
                        pendingCount > 0 ? 'bg-amber-500 animate-pulse' : 'bg-[#10b981]'
                      }`}
                    />
                  )}
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setIsAccountMenuOpen((v) => !v)}
                  className="flex items-center gap-2 min-w-0 flex-1 px-1.5 py-1 rounded-xl hover:bg-white/85 transition-colors cursor-pointer text-left"
                >
                  <div className="w-7 h-7 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0 uppercase">
                    {(storeSlug?.[0] || (isAdminMode ? 'A' : 'L')).toUpperCase()}
                  </div>
                  <span className="text-[13px] font-semibold text-slate-800 truncate flex-1">
                    {storeSlug || (isAdminMode ? adminRole || 'Admin' : 'Mi tienda')}
                  </span>
                  <IoChevronDownOutline
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                      isAccountMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {!isAdminMode ? (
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
                    <span className="block text-[10px] font-medium text-slate-400 leading-tight">
                      Saldo
                    </span>
                    <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 tabular-nums leading-tight mt-0.5">
                      <span>S/ {balance.toFixed(2)}</span>
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          pendingCount > 0 ? 'bg-amber-500 animate-pulse' : 'bg-[#10b981]'
                        }`}
                      />
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onLogout}
                    title="Salir"
                    className="px-2 py-1 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-white/85 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <IoLogOutOutline className="w-4 h-4" />
                    <span>Salir</span>
                  </button>
                )}
              </div>
            )}

            {/* Account Dropdown Menu (portaled & viewport-clamped above sidebar stacking context) */}
            {(() => {
              const displayTitle =
                storeName?.trim() ||
                storeSlug?.trim() ||
                (isAdminMode ? adminRole || 'Admin' : 'Mi tienda');
              const cleanAccId = accountId
                ? accountId.replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase()
                : '';

              return (
                <AnchoredPopover
                  open={isAccountMenuOpen}
                  anchorRef={accountMenuRef}
                  onClose={() => setIsAccountMenuOpen(false)}
                  placement="top-start"
                  offset={8}
                  zIndex={70}
                  className="hidden md:block w-72 bg-white rounded-2xl border border-slate-200/90 shadow-2xl animate-scale-in"
                >
                  {/* Header: Account Name + ID + Email */}
                  <div className="px-4 py-3.5 border-b border-slate-100">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[15px] font-bold text-slate-900 truncate">
                        {displayTitle}
                      </span>
                      {cleanAccId && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] font-medium tabular-nums shrink-0">
                          ID:{cleanAccId}
                        </span>
                      )}
                    </div>
                    {userEmail && (
                      <div className="text-[13px] text-slate-500 truncate mt-0.5">
                        {userEmail}
                      </div>
                    )}
                  </div>

                  {/* Appearance & Language (Pronto) */}
                  <div className="py-1.5 px-2 border-b border-slate-100 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => triggerComingSoon('Cambiar tema')}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="truncate">Cambiar tema</span>
                        {renderProntoBadge()}
                      </span>
                      <span className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-slate-100 border border-slate-200/80 shrink-0">
                        <span className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400">
                          <IoMoonOutline className="w-3.5 h-3.5" />
                        </span>
                        <span className="w-6 h-6 rounded-full bg-white shadow-2xs flex items-center justify-center text-slate-700">
                          <IoSunnyOutline className="w-3.5 h-3.5" />
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerComingSoon('Idioma')}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <IoGlobeOutline className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="truncate">Idioma</span>
                        {renderProntoBadge()}
                      </span>
                      <span className="flex items-center gap-1 text-[12.5px] font-semibold text-slate-500 shrink-0">
                        <span>ES</span>
                        <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400" />
                      </span>
                    </button>
                  </div>

                  {/* Organization & Cookies (Pronto) */}
                  <div className="py-1.5 px-2 border-b border-slate-100 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => triggerComingSoon('Cambiar organización')}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <IoSwapHorizontalOutline className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="truncate">Cambiar organización</span>
                      </span>
                      {renderProntoBadge()}
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerComingSoon('Preferencias de cookies')}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left transition-colors"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <IoCookieOutline className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="truncate">Preferencias de cookies</span>
                      </span>
                      {renderProntoBadge()}
                    </button>
                  </div>

                  {/* Collapsed balance shortcut when sidebar is collapsed */}
                  {sidebarCollapsed && !isAdminMode && onOpenBalance && (
                    <div className="py-1.5 px-2 border-b border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          onOpenBalance();
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5">
                          <IoWalletOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                          <span>Saldo</span>
                        </span>
                        <span className="text-xs font-bold text-[#164e43] tabular-nums">
                          S/ {balance.toFixed(2)}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Logout */}
                  <div className="py-1.5 px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13.5px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer text-left transition-colors"
                    >
                      <IoLogOutOutline className="w-4 h-4 shrink-0" />
                      <span>Cerrar sesión</span>
                    </button>
                  </div>
                </AnchoredPopover>
              );
            })()}
          </div>
        </div>
      </aside>

      {/* "TU EQUIPO" Popover triggered from "+" next to MI EQUIPO */}
      {teamPopover && (
        <div
          ref={teamPopoverRef}
          style={{ top: `${teamPopover.top}px`, left: `${teamPopover.left}px` }}
          className="hidden md:block fixed z-[60] w-80 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] overflow-y-auto bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-4 animate-scale-in"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3.5">
            TU EQUIPO
          </div>

          <div className="space-y-3.5">
            {/* Row 1: Vendedor (IA) */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#164e43] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  IA
                </div>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-bold text-slate-900 leading-tight truncate">
                    Vendedor
                  </div>
                  <div className="text-[12px] text-slate-500 truncate mt-0.5">
                    {effectiveTeamModules.sellerActive ? 'Activo' : 'Pausado'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleTeamModule('sellerActive', !effectiveTeamModules.sellerActive)}
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold shrink-0 cursor-pointer transition-colors ${
                  effectiveTeamModules.sellerActive
                    ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    : 'bg-[#164e43] hover:bg-[#123e35] text-white'
                }`}
              >
                {effectiveTeamModules.sellerActive ? 'Pausar' : 'Activar'}
              </button>
            </div>

            {/* Row 2: Comentarios (C) */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200/80 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                  C
                </div>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-bold text-slate-900 leading-tight truncate">
                    Comentarios
                  </div>
                  <div className="text-[12px] text-slate-500 truncate mt-0.5">
                    Responde tus posts
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleTeamModule('showCommentsModule', !effectiveTeamModules.showCommentsModule, 'Comentarios')}
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold shrink-0 cursor-pointer transition-colors ${
                  effectiveTeamModules.showCommentsModule
                    ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    : 'bg-[#164e43] hover:bg-[#123e35] text-white'
                }`}
              >
                {effectiveTeamModules.showCommentsModule ? 'Quitar' : 'Sumar'}
              </button>
            </div>

            {/* Row 3: Campañas (Ca) */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-amber-50 border border-amber-200/70 text-amber-800 text-xs font-bold flex items-center justify-center shrink-0">
                  Ca
                </div>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-bold text-slate-900 leading-tight truncate">
                    Campañas
                  </div>
                  <div className="text-[12px] text-slate-500 truncate mt-0.5">
                    Mensajes a clientes
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleTeamModule('showCampaignsModule', !effectiveTeamModules.showCampaignsModule, 'Campañas')}
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold shrink-0 cursor-pointer transition-colors ${
                  effectiveTeamModules.showCampaignsModule
                    ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    : 'bg-[#164e43] hover:bg-[#123e35] text-white'
                }`}
              >
                {effectiveTeamModules.showCampaignsModule ? 'Quitar' : 'Sumar'}
              </button>
            </div>

            {/* Row 4: Mi web (W) */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#ecfdf5] border border-emerald-200/70 text-[#164e43] text-xs font-bold flex items-center justify-center shrink-0">
                  W
                </div>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-bold text-slate-900 leading-tight truncate">
                    Mi web
                  </div>
                  <div className="text-[12px] text-slate-500 truncate mt-0.5">
                    Tu catálogo en un link
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleTeamModule('showMiWebModule', !effectiveTeamModules.showMiWebModule, 'Mi web')}
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold shrink-0 cursor-pointer transition-colors ${
                  effectiveTeamModules.showMiWebModule
                    ? 'bg-[#f0fdf4] border border-emerald-200/80 text-[#164e43] hover:bg-[#ecfdf5]'
                    : 'bg-[#164e43] hover:bg-[#123e35] text-white'
                }`}
              >
                {effectiveTeamModules.showMiWebModule ? 'Quitar' : 'Sumar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notifications Popover (responsive: anchored to sidebar on md+ sidebar click, or under topbar on mobile/desktop topbar click) */}
      {isNotificationsOpen && (
        <div
          ref={notificationsPopoverRef}
          style={
            notifAnchor === 'sidebar'
              ? {
                  top: sidebarCollapsed ? '48px' : '16px',
                  left: `${Math.max(12, Math.min(sidebarCollapsed ? 76 : 256, typeof window !== 'undefined' ? window.innerWidth - 332 : 256))}px`,
                }
              : undefined
          }
          className={
            notifAnchor === 'sidebar'
              ? 'hidden md:flex flex-col fixed z-[75] w-80 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] overflow-y-auto bg-white rounded-2xl border border-slate-200/90 shadow-2xl animate-scale-in'
              : 'flex flex-col fixed top-[54px] inset-x-3 sm:inset-x-auto sm:right-5 sm:w-[340px] z-[75] max-h-[calc(100dvh-76px)] overflow-y-auto bg-white rounded-2xl border border-slate-200/90 shadow-2xl animate-scale-in'
          }
        >
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="text-[14px] font-bold text-slate-900">Notificaciones</span>
            {totalNotifCount > 0 && (
              <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80">
                {totalNotifCount}
              </span>
            )}
          </div>

          <div className="p-3 min-h-[108px] flex flex-col justify-center">
            {totalNotifCount > 0 ? (
              <div className="space-y-1.5">
                {pendingOrdersCount > 0 && (
                  <a
                    href={pathFromState({ tab: 'inicio', subtab: 'pedidos' })}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      setIsNotificationsOpen(false);
                      navigateTo('inicio', 'pedidos');
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-amber-50/70 hover:bg-amber-50 border border-amber-200/70 text-left cursor-pointer transition-colors"
                  >
                    <span className="text-[13px] font-medium text-slate-800">
                      {pendingOrdersCount} pedido{pendingOrdersCount === 1 ? '' : 's'} pendiente{pendingOrdersCount === 1 ? '' : 's'}
                    </span>
                    <IoChevronForwardOutline className="w-4 h-4 text-amber-600 shrink-0" />
                  </a>
                )}
                {pendingCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsNotificationsOpen(false);
                      onOpenBalance?.();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200/70 text-left cursor-pointer transition-colors"
                  >
                    <span className="text-[13px] font-medium text-slate-800">
                      {pendingCount} recarga{pendingCount === 1 ? '' : 's'} en evaluación
                    </span>
                    <IoChevronForwardOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                  </button>
                )}
              </div>
            ) : (
              <div className="py-5 text-center text-[13px] text-slate-400 font-medium">
                No tienes notificaciones
              </div>
            )}
          </div>

          <div className="px-4 py-3 border-t border-slate-100 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-[13px] font-medium text-slate-700">
                <IoVolumeHighOutline className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Sonido de aviso</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={notificationSoundEnabled}
                onClick={toggleNotificationSound}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  notificationSoundEnabled ? 'bg-[#164e43]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    notificationSoundEnabled ? 'translate-x-[18px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-[13px] font-medium text-slate-700">
                {browserNotifPermission === 'granted' && (pushSubscribed || !accountId) ? (
                  <IoNotificationsOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                ) : (
                  <IoNotificationsOffOutline className="w-4 h-4 text-slate-500 shrink-0" />
                )}
                <span>Notificaciones push</span>
              </span>
              {!pushSupported || browserNotifPermission === 'unsupported' ? (
                <span className="text-[12px] font-medium text-slate-400">No disponible</span>
              ) : browserNotifPermission === 'denied' ? (
                <span className="text-[12px] font-medium text-slate-400">Bloqueado</span>
              ) : browserNotifPermission === 'granted' && (pushSubscribed || !accountId) ? (
                <div className="flex items-center gap-2 shrink-0">
                  {accountId && (
                    <button
                      type="button"
                      disabled={pushTestBusy}
                      onClick={handleSendTestPush}
                      className="text-[11.5px] font-semibold text-[#164e43] hover:text-[#10b981] disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      {pushTestBusy ? 'Enviando...' : 'Probar'}
                    </button>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={true}
                    disabled={pushBusy}
                    onClick={handleToggleBrowserPush}
                    className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-[#164e43] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <span className="inline-block h-4 w-4 translate-x-[18px] transform rounded-full bg-white shadow-xs transition-transform" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={handleToggleBrowserPush}
                  className="text-[12.5px] font-semibold text-[#164e43] hover:text-[#10b981] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {pushBusy ? 'Activando...' : 'Activar'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Centered Command Palette Search Modal when Sidebar is Collapsed */}
      {sidebarCollapsed && isSearchOpen && (
        <div
          onClick={() => setIsSearchOpen(false)}
          className="hidden md:flex fixed inset-0 z-[80] bg-slate-950/45 items-start justify-center pt-16 sm:pt-20 px-4 animate-fade-in"
        >
          <div
            ref={collapsedSearchPopoverRef}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Buscar en el menú"
            className="w-full max-w-[540px] bg-white rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden flex flex-col animate-scale-in"
          >
            {/* Top Search Input Bar */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100">
              <IoSearchOutline className="w-[18px] h-[18px] text-slate-400 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={menuSearchQuery}
                onChange={(e) => setMenuSearchQuery(e.target.value)}
                onKeyDown={handleCommandInputKeyDown}
                placeholder="Buscar en el menú..."
                className="flex-1 min-w-0 bg-transparent text-[15px] text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setIsSearchOpen(false)}
                aria-label="Cerrar buscador"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Sections */}
            <div
              ref={commandListRef}
              className="max-h-[360px] overflow-y-auto px-2.5 py-2.5"
            >
              {visibleCommandItems.length === 0 ? (
                <div className="py-10 text-center text-[13px] text-slate-400">
                  Sin resultados en el menú
                </div>
              ) : (
                <>
                  {commandQuickActions.length > 0 && (
                    <div>
                      <div className="px-3 pb-1.5 text-[12px] font-semibold text-slate-400">
                        Acciones rápidas
                      </div>
                      <div className="space-y-0.5">
                        {commandQuickActions.map((item, idx) => {
                          const isSelected = activeCommandIndex === idx;
                          const qaClass = `w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] transition-colors cursor-pointer text-left ${
                            isSelected
                              ? 'bg-[#f0fdf4] text-[#164e43] font-medium'
                              : 'text-slate-700 hover:bg-slate-50 font-medium'
                          }`;
                          const qaInner = (
                            <>
                              <span className="truncate">{item.label}</span>
                              {item.badgeText && renderProntoBadge(item.badgeText)}
                            </>
                          );
                          return item.href && !item.comingSoon ? (
                            <a
                              key={item.id}
                              href={item.href}
                              data-cmd-index={idx}
                              onMouseEnter={() => setActiveCommandIndex(idx)}
                              onClick={(e) => {
                                if (!isPlainLeftClick(e)) return;
                                e.preventDefault();
                                item.onSelect();
                              }}
                              className={qaClass}
                            >
                              {qaInner}
                            </a>
                          ) : (
                            <button
                              key={item.id}
                              type="button"
                              data-cmd-index={idx}
                              onMouseEnter={() => setActiveCommandIndex(idx)}
                              onClick={item.onSelect}
                              className={qaClass}
                            >
                              {qaInner}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {commandNavItems.length > 0 && (
                    <div
                      className={
                        commandQuickActions.length > 0
                          ? 'mt-2 pt-2.5 border-t border-slate-100'
                          : ''
                      }
                    >
                      <div className="px-3 pb-1.5 text-[12px] font-semibold text-slate-400">
                        Navegación
                      </div>
                      <div className="space-y-0.5">
                        {commandNavItems.map((item, idx) => {
                          const globalIdx = commandQuickActions.length + idx;
                          const isSelected = activeCommandIndex === globalIdx;
                          const navItemClass = `w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] transition-colors cursor-pointer text-left ${
                            isSelected
                              ? 'bg-[#f0fdf4] text-[#164e43] font-medium'
                              : item.comingSoon
                                ? 'text-slate-400 hover:bg-slate-50 font-medium'
                                : 'text-slate-700 hover:bg-slate-50 font-medium'
                          }`;
                          const navItemInner = (
                            <>
                              <span className="flex items-center gap-3 min-w-0">
                                {item.icon && (
                                  <span
                                    className={`shrink-0 ${
                                      isSelected
                                        ? 'text-[#164e43]'
                                        : item.comingSoon
                                          ? 'text-slate-400'
                                          : 'text-slate-600'
                                    }`}
                                  >
                                    {item.icon}
                                  </span>
                                )}
                                <span className="min-w-0 truncate">
                                  {item.label}
                                  {normalizedQuery && item.group && (
                                    <span className="ml-2 text-[12px] text-slate-400 font-normal">
                                      · {item.group}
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
                              data-cmd-index={globalIdx}
                              onMouseEnter={() => setActiveCommandIndex(globalIdx)}
                              onClick={(e) => {
                                if (!isPlainLeftClick(e)) return;
                                e.preventDefault();
                                item.onSelect();
                              }}
                              className={navItemClass}
                            >
                              {navItemInner}
                            </a>
                          ) : (
                            <button
                              key={item.id}
                              type="button"
                              data-cmd-index={globalIdx}
                              onMouseEnter={() => setActiveCommandIndex(globalIdx)}
                              onClick={item.onSelect}
                              className={navItemClass}
                            >
                              {navItemInner}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Bottom Keyboard Hints Footer */}
            <div className="px-4 py-2.5 border-t border-slate-100 bg-white flex items-center gap-4 text-[12px] text-slate-400">
              <span>↑↓ navegar</span>
              <span>↵ abrir</span>
            </div>
          </div>
        </div>
      )}

      {/* Collapsed Rail Hover Tooltip Pill (only on hover, like screenshot) */}
      {sidebarCollapsed && collapsedTooltip && (
        <div
          style={{
            top: `${collapsedTooltip.top}px`,
            left: `${collapsedTooltip.left}px`,
            transform: 'translateY(-50%)',
          }}
          className="hidden md:block fixed z-[45] pointer-events-none px-3 py-1.5 rounded-xl bg-white text-slate-900 text-[13px] font-medium border border-slate-200/80 shadow-lg whitespace-nowrap"
        >
          {collapsedTooltip.label}
        </div>
      )}

      {/* Collapsed Rail Floating Tall Submenu Panel (only on click) */}
      {sidebarCollapsed && activeCollapsedFlyoutEntry && activeCollapsedFlyoutEntry.subItems && (
        <div
          ref={collapsedFlyoutRef}
          style={{ left: `${collapsedFlyout!.left}px` }}
          className="hidden md:flex flex-col fixed top-2 bottom-2 z-[60] w-[264px] max-w-[calc(100vw-24px)] bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-3 overflow-y-auto animate-scale-in"
        >
          <div className="flex items-center gap-2.5 px-2 py-2 mb-2 text-[14.5px] font-bold text-slate-900 shrink-0">
            <span className="text-[#164e43] shrink-0">{activeCollapsedFlyoutEntry.icon}</span>
            <span className="truncate">{activeCollapsedFlyoutEntry.label}</span>
          </div>

          <div className="ml-3 pl-3 border-l border-slate-200 space-y-0.5">
            {activeCollapsedFlyoutEntry.subItems.map((sub) => {
              const hasNested = Boolean(sub.subItems && sub.subItems.length > 0);
              const isNestedOpen = hasNested && Boolean(expandedSubmenus[sub.id]);
              const flySubCls = `w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13.5px] transition-colors cursor-pointer text-left ${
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
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-500 text-white rounded-full leading-none tabular-nums">
                        {sub.badge}
                      </span>
                    )}
                    {sub.badgeText && renderProntoBadge(sub.badgeText)}
                    {sub.rightDotColor && (
                      <span className={`w-2 h-2 rounded-full ${sub.rightDotColor}`} />
                    )}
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
                        const flyNestedCls = `w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[12.5px] transition-colors cursor-pointer text-left ${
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
          className="hidden md:block fixed z-[60] w-64 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] overflow-y-auto bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-2 animate-scale-in"
        >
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
                navigateTo('configuracion', 'cuenta');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <IoSettingsOutline className="w-4 h-4 text-slate-500 shrink-0" />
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
                navigateTo('configuracion', 'cuenta-api-keys');
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoKeyOutline className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Claves API</span>
              </span>
            </a>
            <button
              type="button"
              onClick={() => {
                setMorePopover(null);
                if (onOpenBalance) {
                  onOpenBalance();
                } else {
                  triggerComingSoon('Saldo WhatsApp');
                }
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoWalletOutline className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Saldo WhatsApp</span>
              </span>
            </button>
          </div>

          <div className="my-2 border-t border-slate-100" />
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            AYUDA
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => triggerComingSoon('Tutoriales')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoSchoolOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Tutoriales</span>
              </span>
              {renderProntoBadge()}
            </button>
            <button
              type="button"
              onClick={() => triggerComingSoon('Asesorías con expertos')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <MenuAsesoriasIcon className="w-4 h-4 text-slate-400 shrink-0" />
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
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
              >
                <IoHeadsetOutline className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Centro de ayuda</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => triggerComingSoon('Mis tickets')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoHelpBuoyOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Mis tickets</span>
              </span>
              {renderProntoBadge()}
            </button>
            {onOpenFeedback && (
              <button
                type="button"
                onClick={() => {
                  setMorePopover(null);
                  onOpenFeedback();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
              >
                <MenuOpinionIcon className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Danos tu opinión</span>
              </button>
            )}
          </div>

          <div className="my-2 border-t border-slate-100" />
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            BENEFICIOS
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => triggerComingSoon('Beneficios para ti')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoSparklesOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Beneficios para ti</span>
              </span>
              {renderProntoBadge()}
            </button>
            <button
              type="button"
              onClick={() => triggerComingSoon('Programa de referidos')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoGiftOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Programa de referidos</span>
              </span>
              {renderProntoBadge()}
            </button>
            <button
              type="button"
              onClick={() => triggerComingSoon('Acceso anticipado')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoFlaskOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Acceso anticipado</span>
              </span>
              {renderProntoBadge()}
            </button>
          </div>
        </div>
      )}

      {/* Dedicated vertical rail for sidebar toggle ONLY (no top bar) on Conversaciones, Pedidos, Productos, Contactos, Mi web studio, or Admin */}
      {(!isDefaultStoreNav || activeTab === 'mi-web' || hideUnifiedHeader) && (
        <div
          className={`hidden md:flex flex-col items-center w-10 shrink-0 self-start sticky top-0 h-[100dvh] pt-3.5 z-20 ${
            isWhiteSellerCanvas || activeTab === 'contactos'
              ? 'bg-white'
              : 'bg-[#f8fafc]'
          }`}
        >
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
            aria-label={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100/80 transition-colors cursor-pointer"
          >
            <SidebarToggleIcon className="w-[18px] h-[18px]" />
          </button>
        </div>
      )}

      {/* Right Main Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 min-h-0 ${
          isWhiteSellerCanvas || activeTab === 'contactos' || activeTab === 'campanas'
            ? 'bg-white'
            : 'bg-[#f8fafc]'
        } ${
          isDefaultStoreNav
            ? (activeTab === 'inicio' && activeSubTab === 'pedidos') ||
              activeTab === 'chatbot' ||
              hideMobileBottomNav ||
              isWhiteSellerCanvas
              ? 'pb-0'
              : 'pb-24 md:pb-0'
            : ''
        }`}
      >
        {/* Unified Top Header across store dashboard routes (removed completely on Conversaciones, Pedidos, Productos, Contactos, and Mi web) */}
        {isDefaultStoreNav && activeTab !== 'mi-web' && !hideUnifiedHeader && (
          <header
            className="sticky top-0 z-30 h-12 bg-white/95 backdrop-blur-xs border-b border-slate-200/70 px-3 sm:px-5 flex items-center justify-end md:justify-between gap-2 shrink-0"
          >
            {/* Left: Sidebar Toggle + Page Title or Breadcrumb */}
            <div className="hidden md:flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={toggleSidebar}
                title={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
                aria-label={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
                className="hidden md:inline-flex items-center justify-center p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100/80 transition-colors cursor-pointer shrink-0"
              >
                <SidebarToggleIcon className="w-[18px] h-[18px]" />
              </button>

              {headerBreadcrumb.parent ? (
                <>
                  {/* Mobile nested breadcrumb (< md): mirrors screenshot [SidebarIcon Ve... > Tu...] */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsNotificationsOpen(false);
                      setMobileMoreSubmenuOpen(false);
                      if (headerBreadcrumb.expandSubmenuKey) {
                        setExpandedSubmenus({ [headerBreadcrumb.expandSubmenuKey]: true });
                      }
                      setMobileSheetSearchOpen(false);
                      setMobileSheetSearchQuery('');
                      setIsMobileSheetOpen(true);
                    }}
                    className="flex md:hidden items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                    aria-label={`Abrir menú de ${headerBreadcrumb.parent}`}
                  >
                    <SidebarToggleIcon className="w-[18px] h-[18px] text-slate-600 shrink-0" />
                    <span className="text-[13px] text-slate-400 shrink-0">
                      {headerBreadcrumb.mobileParentShort || headerBreadcrumb.parent}
                    </span>
                    <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    <span className="text-[13.5px] font-semibold text-slate-900 truncate">
                      {headerBreadcrumb.title}
                    </span>
                  </button>

                  {/* Desktop nested breadcrumb (>= md) */}
                  <div className="hidden md:flex items-center gap-1.5 min-w-0">
                    <span className="text-[13.5px] font-medium text-slate-400 truncate">
                      {headerBreadcrumb.parent}
                    </span>
                    <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    <span className="text-[14px] font-semibold text-slate-900 truncate">
                      {headerBreadcrumb.title}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNotificationsOpen(false);
                      setMobileMoreSubmenuOpen(false);
                      setMobileSheetSearchOpen(false);
                      setMobileSheetSearchQuery('');
                      setIsMobileSheetOpen(true);
                    }}
                    className="md:hidden text-left min-w-0 cursor-pointer"
                  >
                    <span className="text-[14.5px] font-semibold text-slate-900 truncate block">
                      {headerBreadcrumb.title}
                    </span>
                  </button>
                  <span className="hidden md:inline-block text-[14.5px] font-semibold text-slate-900 truncate">
                    {headerBreadcrumb.title}
                  </span>
                </>
              )}
            </div>

            {/* Right: Planes y precios (Emerald) + Notifications + Help + Mobile Grid/Close */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="hidden md:flex items-center empty:hidden">
                <PWAInstallButton variant="header" />
              </div>

              <a
                href={pathFromState({ tab: 'planes' })}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  setIsNotificationsOpen(false);
                  if (onOpenPlans) {
                    onOpenPlans();
                  } else {
                    navigateTo('planes');
                  }
                }}
                className="px-3.5 py-1.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer shadow-2xs"
              >
                Planes y precios
              </a>

              <button
                ref={topNotificationsTriggerRef}
                type="button"
                onClick={() => {
                  setCollapsedFlyout(null);
                  setMorePopover(null);
                  setIsAccountMenuOpen(false);
                  setNotifAnchor('topbar');
                  setIsNotificationsOpen((v) => (notifAnchor !== 'topbar' ? true : !v));
                }}
                aria-label="Notificaciones"
                title="Notificaciones"
                className={`relative w-8 h-8 rounded-full flex md:hidden items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  isNotificationsOpen && notifAnchor === 'topbar'
                    ? 'bg-[#ecfdf5] text-[#164e43]'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <IoNotificationsOutline className="w-[18px] h-[18px]" />
                {totalNotifCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500" />
                )}
              </button>

              {onOpenHelp && (
                <button
                  type="button"
                  onClick={() => {
                    setIsNotificationsOpen(false);
                    onOpenHelp();
                  }}
                  aria-label="Ayuda"
                  title="Ayuda"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                >
                  <IoHelpCircleOutline className="w-[18px] h-[18px]" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (isNotificationsOpen) {
                    setIsNotificationsOpen(false);
                    return;
                  }
                  if (isMobileSheetOpen) {
                    setMobileMoreSubmenuOpen(false);
                    setIsMobileSheetOpen(false);
                    return;
                  }
                  setMobileMoreSubmenuOpen(false);
                  setMobileSheetSearchOpen(false);
                  setMobileSheetSearchQuery('');
                  setIsMobileSheetOpen(true);
                }}
                aria-label={isNotificationsOpen || isMobileSheetOpen ? 'Cerrar menú' : 'Abrir menú completo'}
                className="md:hidden w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 transition-colors cursor-pointer shrink-0"
              >
                {isNotificationsOpen || isMobileSheetOpen ? (
                  <IoCloseOutline className="w-4 h-4" />
                ) : (
                  <IoGridOutline className="w-4 h-4" />
                )}
              </button>
            </div>
          </header>
        )}

        <div
          className={`flex-1 flex flex-col min-w-0 min-h-0 ${
            hideUnifiedHeader ? 'pt-0' : 'md:pt-1.5'
          } ${
            isWhiteSellerCanvas || activeTab === 'contactos' || activeTab === 'campanas'
              ? 'bg-white'
              : 'bg-[#f8fafc]'
          } ${
            (activeTab === 'chatbot' && !isExtraChannelSubTab) ||
            (activeTab === 'inicio' && activeSubTab === 'pedidos')
              ? 'overflow-hidden'
              : activeTab === 'productos' && !isCatalogoVisualSubTab
                ? 'md:overflow-hidden'
                : 'md:overflow-x-clip'
          }`}
        >
          {banner}

          {children}
        </div>
      </div>

      {/* Fixed Floating Mobile Bottom Navigation Capsule (< md) */}
      {isDefaultStoreNav && activeTab !== 'mi-web' && !hideMobileBottomNav && !isWhiteSellerCanvas && (
        <nav
          aria-label="Navegación móvil"
          className="md:hidden fixed bottom-3 inset-x-3 z-40 bg-white/95 backdrop-blur-md border border-slate-200/85 rounded-full shadow-[0_8px_30px_rgba(15,23,42,0.13)] px-2 py-1.5 grid grid-cols-5 items-center gap-1"
        >
          <a
            href={pathFromState({ tab: 'inicio', subtab: 'general' })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              navigateTo('inicio', 'general');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-colors cursor-pointer ${
              activeTab === 'inicio' && activeSubTab !== 'pedidos'
                ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MenuInicioIcon className="w-[19px] h-[19px]" />
            <span className="text-[11px] leading-none">Inicio</span>
          </a>

          <a
            href={pathFromState({ tab: 'chatbot', subtab: 'inbox', chatbotFilter: 'all' })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onChatbotFilterChange?.('all');
              navigateTo('chatbot', 'inbox');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-colors cursor-pointer ${
              activeTab === 'chatbot' && !isExtraChannelSubTab
                ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MenuConversacionesIcon className="w-[19px] h-[19px]" />
            <span className="text-[11px] leading-none">Chats</span>
          </a>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                setMobileMoreSubmenuOpen(false);
                setMobileSheetSearchOpen(false);
                setMobileSheetSearchQuery('');
                setIsMobileSheetOpen(true);
              }}
              aria-label="Abrir menú completo"
              className="w-12 h-12 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white shadow-lg flex items-center justify-center -my-2 cursor-pointer transition-transform active:scale-95"
            >
              <IoGridOutline className="w-5 h-5" />
            </button>
          </div>

          <a
            href={pathFromState({ tab: 'inicio', subtab: 'pedidos' })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              navigateTo('inicio', 'pedidos');
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-colors cursor-pointer ${
              activeTab === 'inicio' && activeSubTab === 'pedidos'
                ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="relative">
              <MenuPedidosIcon className="w-[19px] h-[19px]" />
              {pendingOrdersCount > 0 && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-500" />
              )}
            </span>
            <span className="text-[11px] leading-none">Pedidos</span>
          </a>

          <a
            href={pathFromState({ tab: 'productos', subtab: 'mis-productos' })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              navigateTo('productos', 'mis-productos');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-colors cursor-pointer ${
              activeTab === 'productos'
                ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MenuProductosIcon className="w-[19px] h-[19px]" />
            <span className="text-[11px] leading-none">Productos</span>
          </a>
        </nav>
      )}

      {/* Full Mobile Menu Bottom Sheet (< md) */}
      {isDefaultStoreNav && isMobileSheetOpen && (
        <div className="md:hidden fixed inset-0 z-[80] bg-black/45 backdrop-blur-[1px] flex flex-col justify-end animate-fade-in">
          <div
            className="flex-1"
            onClick={() => {
              setMobileMoreSubmenuOpen(false);
              setIsMobileSheetOpen(false);
            }}
          />
          <div className="bg-white w-full max-h-[92dvh] rounded-t-3xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden">
            {/* Top drag handle */}
            <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

            {mobileMoreSubmenuOpen ? (
              <>
                {/* "< Más" Submenu Header matching screenshot */}
                <div className="px-4 pt-2 pb-3 border-b border-slate-100 flex items-center justify-between shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileMoreSubmenuOpen(false)}
                    className="inline-flex items-center gap-2 text-[15px] font-semibold text-slate-900 hover:text-[#164e43] cursor-pointer py-1"
                  >
                    <IoChevronBackOutline className="w-5 h-5 text-slate-700" />
                    <span>Más</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreSubmenuOpen(false);
                      setIsMobileSheetOpen(false);
                    }}
                    aria-label="Cerrar menú"
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <IoCloseOutline className="w-5 h-5" />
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
                        setMobileMoreSubmenuOpen(false);
                        setIsMobileSheetOpen(false);
                        navigateTo('configuracion', 'cuenta');
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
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
                        setMobileMoreSubmenuOpen(false);
                        setIsMobileSheetOpen(false);
                        navigateTo('configuracion', 'cuenta-api-keys');
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-3">
                        <IoKeyOutline className="w-5 h-5 text-slate-500 shrink-0" />
                        <span>Claves API</span>
                      </span>
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileMoreSubmenuOpen(false);
                        setIsMobileSheetOpen(false);
                        if (onOpenBalance) {
                          onOpenBalance();
                        } else {
                          triggerComingSoon('Saldo WhatsApp');
                        }
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-3">
                        <IoWalletOutline className="w-5 h-5 text-slate-500 shrink-0" />
                        <span>Saldo WhatsApp</span>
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
                      onClick={() => triggerComingSoon('Tutoriales')}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-3">
                        <IoSchoolOutline className="w-5 h-5 text-slate-400 shrink-0" />
                        <span>Tutoriales</span>
                      </span>
                      {renderProntoBadge()}
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerComingSoon('Asesorías con expertos')}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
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
                        setMobileMoreSubmenuOpen(false);
                        setIsMobileSheetOpen(false);
                        if (onOpenHelp) {
                          onOpenHelp();
                        } else {
                          triggerComingSoon('Centro de ayuda');
                        }
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
                    >
                      <IoHeadsetOutline className="w-5 h-5 text-slate-500 shrink-0" />
                      <span>Centro de ayuda</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerComingSoon('Mis tickets')}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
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
                        setMobileMoreSubmenuOpen(false);
                        setIsMobileSheetOpen(false);
                        if (onOpenFeedback) {
                          onOpenFeedback();
                        } else {
                          triggerComingSoon('Danos tu opinión');
                        }
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer text-left"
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
                      onClick={() => triggerComingSoon('Beneficios para ti')}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-3">
                        <IoSparklesOutline className="w-5 h-5 text-slate-400 shrink-0" />
                        <span>Beneficios para ti</span>
                      </span>
                      {renderProntoBadge()}
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerComingSoon('Programa de referidos')}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-3">
                        <IoGiftOutline className="w-5 h-5 text-slate-400 shrink-0" />
                        <span>Programa de referidos</span>
                      </span>
                      {renderProntoBadge()}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Sheet Header */}
                <div className="px-4 pt-2 pb-3 border-b border-slate-100 flex items-center justify-between shrink-0">
                  <LidiniLogo size={24} />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMobileSheetSearchOpen((v) => !v)}
                      aria-label="Buscar en el menú"
                      className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                        mobileSheetSearchOpen
                          ? 'bg-[#ecfdf5] text-[#164e43]'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <IoSearchOutline className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMoreSubmenuOpen(false);
                        setIsMobileSheetOpen(false);
                      }}
                      aria-label="Cerrar menú"
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <IoCloseOutline className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Optional inline search input */}
                {mobileSheetSearchOpen && (
                  <div className="px-4 pt-3 pb-1 shrink-0">
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-[#164e43]/40">
                      <IoSearchOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        autoFocus
                        value={mobileSheetSearchQuery}
                        onChange={(e) => setMobileSheetSearchQuery(e.target.value)}
                        placeholder="Buscar en el menú..."
                        className="flex-1 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
                      />
                      {mobileSheetSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setMobileSheetSearchQuery('')}
                          className="text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Shortcut / App Install Banner */}
                {!isInstalled && !mobileSheetSearchQuery.trim() && (
                  <div className="mx-4 mt-3 p-3 rounded-2xl bg-[#ecfdf5] border border-[#bbf7d0] shrink-0">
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
                            void install();
                          } else {
                            setMobileShortcutStepsOpen((v) => !v);
                          }
                        }}
                        className="px-3 py-1.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
                      >
                        Ver pasos
                      </button>
                    </div>

                    {mobileShortcutStepsOpen && (
                      <p className="mt-2 pt-2 border-t border-[#bbf7d0] text-[11px] text-[#164e43] leading-relaxed">
                        {isIOS
                          ? 'En Safari toca Compartir y selecciona "Agregar a inicio".'
                          : 'En el menú de tu navegador (⋮) toca "Instalar aplicación" o "Agregar a pantalla principal".'}
                      </p>
                    )}
                  </div>
                )}

                {/* Scrollable Full Menu Tree */}
                <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
                  {mobileSheetSearchQuery.trim() ? (
                    (() => {
                      const q = mobileSheetSearchQuery.trim().toLowerCase();
                      const results = searchableItems.filter(
                        (it) =>
                          it.label.toLowerCase().includes(q) ||
                          (it.group && it.group.toLowerCase().includes(q))
                      );
                      return results.length > 0 ? (
                        <div className="space-y-1">
                          {results.map((item) => {
                            const mobSearchCls = `w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm text-left cursor-pointer ${
                              item.comingSoon ? 'text-slate-400' : 'text-slate-800 hover:bg-slate-50 font-medium'
                            }`;
                            const mobSearchInner = (
                              <>
                                <span className="flex items-center gap-3 min-w-0">
                                  {item.icon && <span className="text-slate-500 shrink-0">{item.icon}</span>}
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
                                  setIsMobileSheetOpen(false);
                                }}
                                className={mobSearchCls}
                              >
                                {mobSearchInner}
                              </a>
                            ) : (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  item.onSelect();
                                  if (!item.comingSoon) setIsMobileSheetOpen(false);
                                }}
                                className={mobSearchCls}
                              >
                                {mobSearchInner}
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
                      {/* Helper to render mobile sheet entry cleanly */}
                      {(() => {
                        const renderMobileEntry = (entry: SidebarEntry) => {
                          const hasSubItems = Boolean(entry.subItems && entry.subItems.length > 0);
                          const isSubOpen = hasSubItems && Boolean(expandedSubmenus[entry.id]);
                          const mobEntryInner = (
                            <>
                              <span className={`shrink-0 ${entry.isActive ? 'text-[#164e43]' : entry.comingSoon ? 'text-slate-400' : 'text-slate-500'}`}>
                                {entry.icon}
                              </span>
                              <span className="truncate">{entry.label}</span>
                            </>
                          );
                          const handleMobEntryClick = () => {
                            if (entry.comingSoon) {
                              triggerComingSoon(entry.label);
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
                                setIsMobileSheetOpen(false);
                              }
                              return;
                            }
                            setExpandedSubmenus({});
                            entry.onClick?.();
                            setIsMobileSheetOpen(false);
                          };
                          return (
                            <div key={entry.id} className="space-y-0.5">
                              <div
                                className={`w-full flex items-center justify-between gap-2 rounded-xl transition-colors ${
                                  entry.isActive
                                    ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                                    : entry.comingSoon
                                      ? 'text-slate-400'
                                      : 'text-slate-800 hover:bg-slate-50 font-medium'
                                }`}
                              >
                                {entry.href && !entry.comingSoon ? (
                                  <a
                                    href={entry.href}
                                    onClick={(e) => {
                                      if (!isPlainLeftClick(e)) return;
                                      e.preventDefault();
                                      handleMobEntryClick();
                                    }}
                                    className="flex-1 flex items-center gap-3 px-3 py-2.5 text-sm text-left min-w-0 cursor-pointer"
                                  >
                                    {mobEntryInner}
                                  </a>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={handleMobEntryClick}
                                    className="flex-1 flex items-center gap-3 px-3 py-2.5 text-sm text-left min-w-0 cursor-pointer"
                                  >
                                    {mobEntryInner}
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (entry.comingSoon) {
                                      triggerComingSoon(entry.label);
                                      return;
                                    }
                                    if (hasSubItems) {
                                      setExpandedSubmenus((prev) => (prev[entry.id] ? {} : { [entry.id]: true }));
                                    } else {
                                      setExpandedSubmenus({});
                                      entry.onClick?.();
                                      setIsMobileSheetOpen(false);
                                    }
                                  }}
                                  className="pr-3 py-2.5 flex items-center gap-2 shrink-0 cursor-pointer"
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
                                    const mobSubCls = `w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] text-left cursor-pointer ${
                                      sub.isActive
                                        ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                                        : sub.comingSoon
                                          ? 'text-slate-400'
                                          : 'text-slate-700 hover:bg-slate-50 font-medium'
                                    }`;
                                    const mobSubInner = (
                                      <>
                                        <span className="flex items-center gap-2.5 min-w-0">
                                          {sub.icon && (
                                            <span className={`shrink-0 ${sub.isActive ? 'text-[#164e43]' : 'text-slate-500'}`}>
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
                                              setIsMobileSheetOpen(false);
                                            }}
                                            className={mobSubCls}
                                          >
                                            {mobSubInner}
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
                                                triggerComingSoon(sub.label);
                                                return;
                                              }
                                              sub.onClick();
                                              setIsMobileSheetOpen(false);
                                            }}
                                            className={mobSubCls}
                                          >
                                            {mobSubInner}
                                          </button>
                                        )}

                                        {isNestedOpen && sub.subItems && (
                                          <div className="ml-4 pl-2.5 py-0.5 border-l border-slate-200 space-y-1">
                                            {sub.subItems.map((nested) => {
                                              const mobNestedCls = `w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-[13px] text-left cursor-pointer ${
                                                nested.isActive
                                                  ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                                                  : nested.comingSoon
                                                    ? 'text-slate-400'
                                                    : 'text-slate-700 hover:bg-slate-50 font-medium'
                                              }`;
                                              const mobNestedInner = (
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
                                                    setIsMobileSheetOpen(false);
                                                  }}
                                                  className={mobNestedCls}
                                                >
                                                  {mobNestedInner}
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
                                                    nested.onClick();
                                                    setIsMobileSheetOpen(false);
                                                  }}
                                                  className={mobNestedCls}
                                                >
                                                  {mobNestedInner}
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
                          <>
                            <div className="space-y-0.5">
                              {storeMenuGroups.top.map(renderMobileEntry)}
                            </div>

                            <div className="pt-3 space-y-0.5">
                              <div className="px-3 pb-1 flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                  MI EQUIPO
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setIsMobileTeamModalOpen((v) => !v)}
                                  aria-label="Gestionar tu equipo"
                                  className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                                    isMobileTeamModalOpen
                                      ? 'bg-[#164e43] text-white'
                                      : 'bg-[#ecfdf5] text-[#164e43]'
                                  }`}
                                >
                                  <IoAddOutline className="w-4 h-4" />
                                </button>
                              </div>

                              {isMobileTeamModalOpen && (
                                <div className="mx-1.5 mb-2 p-3 rounded-2xl bg-slate-50/90 border border-slate-200/90 space-y-3 animate-scale-in">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                                      TU EQUIPO
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setIsMobileTeamModalOpen(false)}
                                      className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                                    >
                                      <IoCloseOutline className="w-4 h-4" />
                                    </button>
                                  </div>

                                  <div className="space-y-2.5">
                                    <div className="flex items-center justify-between gap-2.5">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="w-8 h-8 rounded-full bg-[#164e43] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                          IA
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-slate-900 truncate">Vendedor</div>
                                          <div className="text-[11px] text-slate-500">
                                            {effectiveTeamModules.sellerActive ? 'Activo' : 'Pausado'}
                                          </div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleTeamModule('sellerActive', !effectiveTeamModules.sellerActive)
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
                                        <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center shrink-0">
                                          C
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-slate-900 truncate">Comentarios</div>
                                          <div className="text-[11px] text-slate-500 truncate">Responde tus posts</div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleTeamModule(
                                            'showCommentsModule',
                                            !effectiveTeamModules.showCommentsModule,
                                            'Comentarios'
                                          )
                                        }
                                        className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                          effectiveTeamModules.showCommentsModule
                                            ? 'bg-white border border-slate-200 text-slate-700'
                                            : 'bg-[#164e43] text-white'
                                        }`}
                                      >
                                        {effectiveTeamModules.showCommentsModule ? 'Quitar' : 'Sumar'}
                                      </button>
                                    </div>

                                    <div className="flex items-center justify-between gap-2.5">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold flex items-center justify-center shrink-0">
                                          Ca
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-slate-900 truncate">Campañas</div>
                                          <div className="text-[11px] text-slate-500 truncate">Mensajes a clientes</div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleTeamModule(
                                            'showCampaignsModule',
                                            !effectiveTeamModules.showCampaignsModule,
                                            'Campañas'
                                          )
                                        }
                                        className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                          effectiveTeamModules.showCampaignsModule
                                            ? 'bg-white border border-slate-200 text-slate-700'
                                            : 'bg-[#164e43] text-white'
                                        }`}
                                      >
                                        {effectiveTeamModules.showCampaignsModule ? 'Quitar' : 'Sumar'}
                                      </button>
                                    </div>

                                    <div className="flex items-center justify-between gap-2.5">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="w-8 h-8 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-bold flex items-center justify-center shrink-0">
                                          W
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-slate-900 truncate">Mi web</div>
                                          <div className="text-[11px] text-slate-500 truncate">Tu catálogo en un link</div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleTeamModule(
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

                              {storeMenuGroups.equipo.map(renderMobileEntry)}
                            </div>

                            <div className="pt-3 space-y-0.5">
                              <div className="px-3 pb-1">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                  MI NEGOCIO
                                </span>
                              </div>
                              {storeMenuGroups.negocio.map(renderMobileEntry)}

                              <button
                                type="button"
                                onClick={() => setMobileMoreSubmenuOpen(true)}
                                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                              >
                                <span className="flex items-center gap-3">
                                  <IoEllipsisHorizontal className="w-[21px] h-[21px] text-slate-500 shrink-0" />
                                  <span>Más</span>
                                </span>
                                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                              </button>
                            </div>
                          </>
                        );
                      })()}
                    </>
                  )}
                </div>

                {/* Bottom Sticky Footer */}
                <div className="border-t border-slate-100 bg-white px-4 py-2.5 space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={pathFromState({ tab: 'planes' })}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        setIsMobileSheetOpen(false);
                        if (onOpenPlans) {
                          onOpenPlans();
                        } else {
                          navigateTo('planes');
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
                          setIsMobileSheetOpen(false);
                          onNavigateToAdmin();
                        }}
                        className="px-3 py-1 rounded-lg bg-[#164e43] text-white text-[11px] font-bold tracking-wider cursor-pointer"
                      >
                        ADMIN
                      </a>
                    )}
                  </div>

                  {mobileAccountExpanded && (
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
                          setIsMobileSheetOpen(false);
                          navigateTo('configuracion', 'cuenta');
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
                            setIsMobileSheetOpen(false);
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
                          setIsMobileSheetOpen(false);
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
                      onClick={() => setMobileAccountExpanded((v) => !v)}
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
                          mobileAccountExpanded ? 'rotate-0' : 'rotate-180'
                        }`}
                      />
                    </button>

                    <div className="h-7 w-px bg-slate-200 shrink-0" />

                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileSheetOpen(false);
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
      )}

      {/* Confirmation Modal: "¿Quitar [Módulo] de tu equipo?" */}
      {pendingRemoveModule &&
        createPortal(
          <div
            onClick={() => setPendingRemoveModule(null)}
            className="fixed inset-0 z-[150] bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="remove-team-module-title"
              className="w-full max-w-[440px] bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-6 sm:p-7 space-y-5 animate-scale-in"
            >
              <div className="space-y-1.5">
                <h3
                  id="remove-team-module-title"
                  className="text-[18px] font-bold text-slate-900 leading-snug"
                >
                  ¿Quitar {pendingRemoveModule.label} de tu equipo?
                </h3>
                <p className="text-[13.5px] text-slate-500 leading-relaxed">
                  Sale de tu menú. Lo que configuraste queda guardado.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingRemoveModule(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[13.5px] font-semibold text-slate-800 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const mod = pendingRemoveModule;
                    setPendingRemoveModule(null);
                    setTeamPopover(null);
                    setIsMobileTeamModalOpen(false);
                    applyTeamModuleToggle(mod.key, false);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#b44c3f] hover:bg-[#9c3e32] text-white text-[13.5px] font-semibold transition-colors cursor-pointer shadow-2xs"
                >
                  Quitar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
