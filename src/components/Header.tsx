import React, { useState, useRef, useEffect } from 'react';
import {
  IoHelpCircleOutline,
  IoLogOutOutline,
  IoOpenOutline,
  IoWalletOutline,
  IoStorefrontOutline,
  IoChevronForwardOutline,
  IoChevronDownOutline,
  IoShieldCheckmarkOutline,
  IoHomeOutline,
  IoChatbubbleEllipsesOutline,
  IoReceiptOutline,
  IoCubeOutline,
  IoGlobeOutline,
  IoPricetagOutline,
  IoPeopleOutline,
  IoTrendingUpOutline,
  IoGitNetworkOutline,
  IoExtensionPuzzleOutline,
  IoEllipsisHorizontal,
  IoLogoWhatsapp,
  IoLogoInstagram,
  IoLogoTiktok,
  IoChatbubbleOutline,
  IoPaperPlaneOutline,
  IoMegaphoneOutline,
  IoQrCodeOutline,
  IoImagesOutline,
  IoCarOutline,
  IoCardOutline,
  IoSparklesOutline,
  IoNotificationsOutline,
  IoGridOutline,
  IoSettingsOutline,
  IoKeyOutline,
  IoBookOutline,
  IoGiftOutline,
  IoPersonCircleOutline,
  IoAddOutline,
} from 'react-icons/io5';
import { MainTabsNav, MainTabItem, defaultMainTabs } from './MainTabsNav';
import { PWAInstallButton } from './PWAInstallButton';

export interface HeaderProps {
  activeTab: any;
  onTabChange: (tab: any) => void;
  storeSlug?: string;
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
  chatbotFilter?: 'all' | 'unattended';
  onChatbotFilterChange?: (filter: 'all' | 'unattended') => void;
  onOpenPlans?: () => void;
}

interface SidebarSubEntry {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: number;
  badgeText?: string;
  comingSoon?: boolean;
  isActive?: boolean;
  rightDotColor?: string;
  onClick?: () => void;
}

interface SidebarEntry {
  id: string;
  label: string;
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
              href={`https://lidini.com/${storeSlug || ''}`}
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
            <button
              type="button"
              onClick={onNavigateToCatalog}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs sm:text-sm transition-all cursor-pointer border border-slate-200"
            >
              <IoStorefrontOutline className="w-4 h-4 text-[#164e43]" />
              <span className="hidden sm:inline">Mi Catálogo</span>
            </button>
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
            <button
              type="button"
              onClick={onNavigateToAdmin}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#164034] text-white font-bold text-xs sm:text-sm transition-all cursor-pointer shadow-xs"
              title="Panel Administrativo Central (/admin)"
            >
              <span className="font-bold text-xs tracking-wider">ADMIN</span>
            </button>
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

      <MainTabsNav activeTab={activeTab} onTabChange={onTabChange} tabs={tabs} />
    </header>
  );
};

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  banner,
  activeTab,
  activeSubTab,
  onTabChange,
  onSubTabChange,
  chatbotFilter = 'all',
  onChatbotFilterChange,
  onOpenPlans,
  storeSlug,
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

  const [expandedSubmenus, setExpandedSubmenus] = useState<Record<string, boolean>>({});
  const [comingSoonNotice, setComingSoonNotice] = useState<string | null>(null);

  const [collapsedFlyout, setCollapsedFlyout] = useState<{
    entry: SidebarEntry;
    top: number;
    left: number;
  } | null>(null);
  const flyoutCloseTimerRef = useRef<number | null>(null);

  const [morePopover, setMorePopover] = useState<{ top: number; left: number } | null>(null);
  const morePopoverRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);

  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const triggerComingSoon = (label: string) => {
    setComingSoonNotice(`"${label}" estará disponible pronto`);
    window.setTimeout(() => {
      setComingSoonNotice((prev) =>
        prev === `"${label}" estará disponible pronto` ? null : prev
      );
    }, 2200);
  };

  useEffect(() => {
    setCollapsedFlyout(null);
    setMorePopover(null);
    setIsAccountMenuOpen(false);
  }, [activeTab, activeSubTab]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        morePopoverRef.current &&
        !morePopoverRef.current.contains(target) &&
        moreTriggerRef.current &&
        !moreTriggerRef.current.contains(target)
      ) {
        setMorePopover(null);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setIsAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    return () => {
      if (flyoutCloseTimerRef.current) {
        window.clearTimeout(flyoutCloseTimerRef.current);
      }
    };
  }, []);

  const toggleSidebar = () => {
    setCollapsedFlyout(null);
    setMorePopover(null);
    setIsAccountMenuOpen(false);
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
    setMorePopover(null);
    if (subTab && onSubTabChange) {
      onSubTabChange(tab, subTab);
    } else {
      onTabChange(tab);
    }
  };

  const isDefaultStoreNav = !tabs;

  // Estructura completa del menú lateral en modo tienda (siguiendo el diseño y orden de las capturas)
  const storeMenuGroups: {
    top: SidebarEntry[];
    equipo: SidebarEntry[];
    negocio: SidebarEntry[];
  } = {
    top: [
      {
        id: 'inicio',
        label: 'Inicio',
        icon: <IoHomeOutline className="w-[18px] h-[18px]" />,
        isActive: activeTab === 'inicio' && activeSubTab !== 'pedidos',
        onClick: () => navigateTo('inicio', 'general'),
      },
      {
        id: 'conversaciones',
        label: 'Conversaciones',
        icon: <IoChatbubbleEllipsesOutline className="w-[18px] h-[18px]" />,
        isActive: activeTab === 'chatbot',
        onClick: () => {
          onChatbotFilterChange?.('all');
          navigateTo('chatbot');
        },
        subItems: [
          {
            id: 'conv-todas',
            label: 'Todas',
            isActive: activeTab === 'chatbot' && chatbotFilter === 'all',
            onClick: () => {
              onChatbotFilterChange?.('all');
              navigateTo('chatbot');
            },
          },
          {
            id: 'conv-no-atendidas',
            label: 'No atendidas',
            isActive: activeTab === 'chatbot' && chatbotFilter === 'unattended',
            onClick: () => {
              onChatbotFilterChange?.('unattended');
              navigateTo('chatbot');
            },
          },
          {
            id: 'conv-ventas',
            label: 'Ventas',
            badgeText: 'Pronto',
            comingSoon: true,
          },
          {
            id: 'conv-recordatorios',
            label: 'Recordatorios',
            badgeText: 'Pronto',
            comingSoon: true,
          },
        ],
      },
      {
        id: 'pedidos',
        label: 'Pedidos',
        icon: <IoReceiptOutline className="w-[18px] h-[18px]" />,
        badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
        isActive: activeTab === 'inicio' && activeSubTab === 'pedidos',
        onClick: () => navigateTo('inicio', 'pedidos'),
        subItems: [
          {
            id: 'todos-pedidos',
            label: 'Todos los pedidos',
            icon: <IoReceiptOutline className="w-4 h-4" />,
            badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
            isActive: activeTab === 'inicio' && activeSubTab === 'pedidos',
            onClick: () => navigateTo('inicio', 'pedidos'),
          },
          {
            id: 'caja',
            label: 'Caja',
            icon: <IoQrCodeOutline className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
        ],
      },
      {
        id: 'productos',
        label: 'Productos',
        icon: <IoCubeOutline className="w-[18px] h-[18px]" />,
        isActive: activeTab === 'productos',
        onClick: () => navigateTo('productos'),
        subItems: [
          {
            id: 'mis-productos',
            label: 'Mis productos',
            icon: <IoCubeOutline className="w-4 h-4" />,
            isActive: activeTab === 'productos',
            onClick: () => navigateTo('productos'),
          },
          {
            id: 'catalogo-visual',
            label: 'Catálogo visual',
            icon: <IoImagesOutline className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
        ],
      },
    ],
    equipo: [
      {
        id: 'vendedor',
        label: 'Vendedor',
        icon: <IoStorefrontOutline className="w-[18px] h-[18px]" />,
        isActive:
          activeTab === 'configuracion' &&
          (activeSubTab === 'informacion-general' ||
            activeSubTab === 'campos-adicionales' ||
            activeSubTab === 'metodos-pago'),
        subItems: [
          {
            id: 'tu-negocio',
            label: 'Tu negocio',
            icon: <IoStorefrontOutline className="w-4 h-4" />,
            isActive: activeTab === 'configuracion' && activeSubTab === 'informacion-general',
            onClick: () => navigateTo('configuracion', 'informacion-general'),
          },
          {
            id: 'envios-plazos',
            label: 'Envíos y plazos',
            icon: <IoCarOutline className="w-4 h-4" />,
            isActive: activeTab === 'configuracion' && activeSubTab === 'campos-adicionales',
            onClick: () => navigateTo('configuracion', 'campos-adicionales'),
          },
          {
            id: 'metodos-pago',
            label: 'Métodos de pago',
            icon: <IoCardOutline className="w-4 h-4" />,
            isActive: activeTab === 'configuracion' && activeSubTab === 'metodos-pago',
            onClick: () => navigateTo('configuracion', 'metodos-pago'),
          },
          {
            id: 'agente-ai',
            label: 'Agente AI',
            icon: <IoSparklesOutline className="w-4 h-4" />,
            isActive: false,
            onClick: () => {
              onChatbotFilterChange?.('all');
              navigateTo('chatbot');
            },
          },
          {
            id: 'vendedor-recordatorios',
            label: 'Recordatorios',
            icon: <IoNotificationsOutline className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
          {
            id: 'preguntas-frecuentes',
            label: 'Preguntas frecuentes',
            icon: <IoHelpCircleOutline className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
          {
            id: 'plantillas',
            label: 'Plantillas',
            icon: <IoGridOutline className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
        ],
      },
      {
        id: 'mi-web',
        label: 'Mi web',
        icon: <IoGlobeOutline className="w-[18px] h-[18px]" />,
        isActive: activeTab === 'configuracion' && activeSubTab === 'personalizacion',
        onClick: () => navigateTo('configuracion', 'personalizacion'),
      },
    ],
    negocio: [
      {
        id: 'promociones',
        label: 'Promociones',
        icon: <IoPricetagOutline className="w-[18px] h-[18px]" />,
        isActive:
          activeTab === 'promocionar' ||
          (activeTab === 'configuracion' && activeSubTab === 'cupones'),
        onClick: () => navigateTo('promocionar', 'compartir'),
        subItems: [
          {
            id: 'promo-cupones',
            label: 'Cupones y monto mínimo',
            isActive: activeTab === 'configuracion' && activeSubTab === 'cupones',
            onClick: () => navigateTo('configuracion', 'cupones'),
          },
          {
            id: 'promo-compartir',
            label: 'Compartir catálogo',
            isActive: activeTab === 'promocionar' && activeSubTab === 'compartir',
            onClick: () => navigateTo('promocionar', 'compartir'),
          },
          {
            id: 'promo-impresos',
            label: 'Diseños impresos',
            isActive: activeTab === 'promocionar' && activeSubTab === 'disenos-impresos',
            onClick: () => navigateTo('promocionar', 'disenos-impresos'),
          },
        ],
      },
      {
        id: 'contactos',
        label: 'Contactos',
        icon: <IoPeopleOutline className="w-[18px] h-[18px]" />,
        badgeText: 'Pronto',
        comingSoon: true,
      },
      {
        id: 'metricas',
        label: 'Métricas',
        icon: <IoTrendingUpOutline className="w-[18px] h-[18px]" />,
        isActive: activeTab === 'reportes',
        onClick: () => navigateTo('reportes'),
      },
      {
        id: 'canales',
        label: 'Canales',
        icon: <IoGitNetworkOutline className="w-[18px] h-[18px]" />,
        rightIcon: <IoLogoWhatsapp className="w-4 h-4 text-[#16a34a]" />,
        subItems: [
          {
            id: 'canal-whatsapp',
            label: 'WhatsApp',
            icon: <IoLogoWhatsapp className="w-4 h-4 text-[#16a34a]" />,
            rightDotColor: 'bg-[#10b981]',
            onClick: () => {
              onChatbotFilterChange?.('all');
              navigateTo('chatbot');
            },
          },
          {
            id: 'canal-instagram',
            label: 'Instagram',
            icon: <IoLogoInstagram className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
          {
            id: 'canal-messenger',
            label: 'Messenger',
            icon: <IoChatbubbleOutline className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
          {
            id: 'canal-tiktok',
            label: 'TikTok',
            icon: <IoLogoTiktok className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
          {
            id: 'canal-telegram',
            label: 'Telegram',
            icon: <IoPaperPlaneOutline className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
          {
            id: 'canal-chatweb',
            label: 'Chat web',
            icon: <IoChatbubbleEllipsesOutline className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
          {
            id: 'canal-metaads',
            label: 'Meta Ads',
            icon: <IoMegaphoneOutline className="w-4 h-4" />,
            badgeText: 'Pronto',
            comingSoon: true,
          },
        ],
      },
      {
        id: 'integraciones',
        label: 'Integraciones',
        icon: <IoExtensionPuzzleOutline className="w-[18px] h-[18px]" />,
        badgeText: 'Pronto',
        comingSoon: true,
      },
    ],
  };

  // Auto-expand active menu branch when route changes
  useEffect(() => {
    if (!isDefaultStoreNav) return;
    const allEntries = [
      ...storeMenuGroups.top,
      ...storeMenuGroups.equipo,
      ...storeMenuGroups.negocio,
    ];
    const activeParent = allEntries.find(
      (entry) => entry.subItems && entry.subItems.some((sub) => sub.isActive)
    );
    if (activeParent) {
      setExpandedSubmenus((prev) =>
        prev[activeParent.id] ? prev : { ...prev, [activeParent.id]: true }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, activeSubTab, chatbotFilter]);

  const adminEntries: SidebarEntry[] = (tabs || defaultMainTabs).map((t) => ({
    id: t.id,
    label: t.label,
    icon: t.icon,
    badge: t.badge,
    isActive: activeTab === t.id,
    onClick: () => onTabChange(t.id),
  }));

  const openFlyoutForElement = (entry: SidebarEntry, el: HTMLElement) => {
    if (flyoutCloseTimerRef.current) {
      window.clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
    if (!sidebarCollapsed || !entry.subItems || entry.subItems.length === 0) {
      setCollapsedFlyout(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const maxTop = Math.max(12, window.innerHeight - (entry.subItems.length * 36 + 76));
    setCollapsedFlyout({
      entry,
      top: Math.min(Math.max(12, rect.top - 8), maxTop),
      left: rect.right + 10,
    });
  };

  const scheduleCloseFlyout = () => {
    if (flyoutCloseTimerRef.current) {
      window.clearTimeout(flyoutCloseTimerRef.current);
    }
    flyoutCloseTimerRef.current = window.setTimeout(() => {
      setCollapsedFlyout(null);
    }, 140);
  };

  const cancelCloseFlyout = () => {
    if (flyoutCloseTimerRef.current) {
      window.clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
  };

  const toggleMorePopover = (el: HTMLElement) => {
    setCollapsedFlyout(null);
    if (morePopover) {
      setMorePopover(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const panelHeight = 408;
    const top = Math.max(16, Math.min(rect.top - 220, window.innerHeight - panelHeight - 16));
    setMorePopover({
      top,
      left: rect.right + 10,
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

    return (
      <div
        key={entry.id}
        className="space-y-0.5"
        onMouseEnter={(e) => {
          if (sidebarCollapsed && hasSubItems) {
            openFlyoutForElement(entry, e.currentTarget);
          }
        }}
        onMouseLeave={() => {
          if (sidebarCollapsed && hasSubItems) {
            scheduleCloseFlyout();
          }
        }}
      >
        <div
          className={`w-full flex items-center transition-colors rounded-xl ${
            sidebarCollapsed
              ? 'justify-center w-10 h-10 mx-auto relative'
              : 'justify-between gap-1'
          } ${
            entry.isActive
              ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
              : entry.comingSoon
                ? 'text-slate-400 hover:text-slate-600 hover:bg-white/60 font-medium'
                : 'text-slate-700 hover:text-slate-950 hover:bg-white/85 font-medium'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              if (entry.comingSoon) {
                triggerComingSoon(entry.label);
                return;
              }
              if (sidebarCollapsed && hasSubItems) {
                openFlyoutForElement(entry, e.currentTarget);
              }
              if (entry.onClick) {
                entry.onClick();
              }
              if (!sidebarCollapsed && hasSubItems) {
                setExpandedSubmenus((prev) => ({
                  ...prev,
                  [entry.id]: entry.onClick ? (entry.isActive ? !prev[entry.id] : true) : !prev[entry.id],
                }));
              }
            }}
            title={sidebarCollapsed ? entry.label : undefined}
            className={`flex items-center cursor-pointer min-w-0 ${
              sidebarCollapsed
                ? 'justify-center w-10 h-10'
                : 'flex-1 gap-2.5 px-2.5 py-2 text-[13.5px] text-left'
            }`}
          >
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
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => {
                if (entry.comingSoon) {
                  triggerComingSoon(entry.label);
                  return;
                }
                if (hasSubItems) {
                  setExpandedSubmenus((prev) => ({
                    ...prev,
                    [entry.id]: !prev[entry.id],
                  }));
                } else if (entry.onClick) {
                  entry.onClick();
                }
              }}
              aria-label={entry.label}
              className="pr-2.5 py-2 flex items-center gap-1.5 shrink-0 cursor-pointer"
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
            {entry.subItems.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  if (sub.comingSoon) {
                    triggerComingSoon(sub.label);
                    return;
                  }
                  sub.onClick?.();
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[13px] transition-colors cursor-pointer text-left ${
                  sub.isActive
                    ? 'bg-white text-[#164e43] font-semibold shadow-2xs border border-slate-200/70'
                    : sub.comingSoon
                      ? 'text-slate-400 hover:text-slate-600 hover:bg-white/60 font-medium'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/75 font-medium'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {sub.icon && (
                    <span className={`shrink-0 ${sub.isActive ? 'text-[#164e43]' : sub.comingSoon ? 'text-slate-400' : 'text-slate-500'}`}>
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
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0">
      {/* Subtle toast notification for Pronto options */}
      {comingSoonNotice && (
        <div className="fixed bottom-5 right-5 z-[60] bg-[#164e43] text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 animate-fade-in pointer-events-none">
          <IoSparklesOutline className="w-4 h-4 text-[#10b981] shrink-0" />
          <span>{comingSoonNotice}</span>
        </div>
      )}

      {/* Mobile Header (< md): intact */}
      <Header
        className="md:hidden"
        activeTab={activeTab}
        onTabChange={onTabChange}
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

      {/* Laptop / Desktop Left Sidebar (>= md) */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-[#f8fafc] sticky top-0 h-[100dvh] z-30 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {/* Top logo + help button */}
        <div
          className={`flex items-center pt-3.5 pb-2 shrink-0 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3.5'
          }`}
        >
          <LidiniLogo size={24} showText={!sidebarCollapsed} />

          {!sidebarCollapsed && !isAdminMode && onOpenHelp && (
            <button
              type="button"
              onClick={onOpenHelp}
              className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-white/90 transition-colors cursor-pointer"
              title="Ayuda"
              aria-label="Ayuda"
            >
              <IoHelpCircleOutline className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Store / Admin selector pill */}
        <div className={`pb-2.5 shrink-0 ${sidebarCollapsed ? 'px-2' : 'px-3'}`}>
          {isAdminMode ? (
            sidebarCollapsed ? (
              onNavigateToCatalog ? (
                <button
                  type="button"
                  onClick={onNavigateToCatalog}
                  title="Mi Catálogo"
                  className="mx-auto flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#164e43] transition-colors cursor-pointer"
                >
                  <IoStorefrontOutline className="w-4 h-4" />
                </button>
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
                  <button
                    type="button"
                    onClick={onNavigateToCatalog}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors cursor-pointer border border-slate-200"
                  >
                    <span className="flex items-center gap-1.5">
                      <IoStorefrontOutline className="w-4 h-4 text-[#164e43]" />
                      <span>Mi Catálogo</span>
                    </span>
                    <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                )}
              </div>
            )
          ) : sidebarCollapsed ? (
            <a
              href={`https://lidini.com/${storeSlug || ''}`}
              target="_blank"
              rel="noopener noreferrer"
              title={`VER TIENDA (${storeSlug || 'lidini.com'})`}
              className="mx-auto flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
            >
              <IoOpenOutline className="w-4 h-4 text-slate-600" />
            </a>
          ) : (
            <a
              href={`https://lidini.com/${storeSlug || ''}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir tienda pública"
              className="flex items-center justify-between gap-2 w-full px-3 py-2 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer shadow-2xs"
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

        {/* Scrollable Vertical Menu */}
        <nav
          aria-label="Menú principal"
          className={`flex-1 overflow-y-auto py-1 space-y-0.5 ${sidebarCollapsed ? 'px-2' : 'px-2.5'}`}
        >
          {isDefaultStoreNav ? (
            <>
              <div className="space-y-0.5">{storeMenuGroups.top.map(renderSidebarEntry)}</div>

              {/* MI EQUIPO */}
              <div className="pt-3.5 mt-2 space-y-0.5">
                {!sidebarCollapsed && (
                  <div className="px-2.5 pb-1 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      MI EQUIPO
                    </span>
                    <button
                      type="button"
                      onClick={() => navigateTo('configuracion', 'cuenta')}
                      title="Configuración de cuenta"
                      className="w-5 h-5 rounded-md bg-[#f0fdf4] hover:bg-emerald-100 text-[#164e43] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {storeMenuGroups.equipo.map(renderSidebarEntry)}
              </div>

              {/* MI NEGOCIO */}
              <div className="pt-3.5 mt-2 space-y-0.5">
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
                  onClick={(e) => toggleMorePopover(e.currentTarget)}
                  title={sidebarCollapsed ? 'Más opciones' : undefined}
                  className={`w-full flex items-center transition-colors rounded-xl cursor-pointer ${
                    sidebarCollapsed
                      ? 'justify-center w-10 h-10 mx-auto'
                      : 'justify-between gap-1 px-2.5 py-2 text-[13.5px] text-left'
                  } ${
                    morePopover || (activeTab === 'configuracion' && activeSubTab === 'cuenta')
                      ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/85 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <IoEllipsisHorizontal className="w-[18px] h-[18px] text-slate-500 shrink-0" />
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
        <div className={`mt-auto border-t border-slate-200/80 space-y-1 ${sidebarCollapsed ? 'p-2' : 'px-2.5 py-2.5'}`}>
          {!isAdminMode && (
            <button
              type="button"
              onClick={() => {
                if (onOpenPlans) {
                  onOpenPlans();
                } else {
                  navigateTo('inicio', 'general');
                }
              }}
              title={sidebarCollapsed ? 'Planes y precios' : undefined}
              className={`flex items-center rounded-xl text-slate-700 hover:text-slate-950 hover:bg-white/85 font-medium text-[13.5px] transition-colors cursor-pointer ${
                sidebarCollapsed ? 'w-10 h-10 mx-auto justify-center' : 'w-full gap-2.5 px-2.5 py-1.5'
              }`}
            >
              <IoPricetagOutline className="w-[18px] h-[18px] text-slate-500 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">Planes y precios</span>}
            </button>
          )}

          {!isAdminMode && onNavigateToAdmin && (
            <button
              type="button"
              onClick={onNavigateToAdmin}
              title="Panel Administrativo Central (/admin)"
              className={`flex items-center justify-center gap-1.5 rounded-xl bg-[#164e43] hover:bg-[#164034] text-white font-bold text-xs tracking-wider transition-colors cursor-pointer ${
                sidebarCollapsed ? 'w-10 h-10 mx-auto' : 'w-full px-3 py-1.5'
              }`}
            >
              {sidebarCollapsed ? <IoShieldCheckmarkOutline className="w-4 h-4" /> : <span>ADMIN</span>}
            </button>
          )}

          {sidebarCollapsed && !isAdminMode && onOpenHelp && (
            <button
              type="button"
              onClick={onOpenHelp}
              title="Ayuda"
              className="w-10 h-10 mx-auto flex items-center justify-center rounded-xl text-slate-600 hover:text-slate-900 hover:bg-white/85 transition-colors cursor-pointer"
            >
              <IoHelpCircleOutline className="w-5 h-5" />
            </button>
          )}

          {/* Account + Saldo split footer */}
          <div ref={accountMenuRef} className="relative pt-1 border-t border-slate-200/70">
            {sidebarCollapsed ? (
              <div className="flex flex-col items-center gap-1">
                {!isAdminMode && (
                  <button
                    type="button"
                    onClick={onOpenBalance}
                    title={`Saldo: S/ ${balance.toFixed(2)}`}
                    className="w-10 h-10 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#164e43] flex items-center justify-center cursor-pointer relative transition-colors"
                  >
                    <IoWalletOutline className="w-4 h-4" />
                    {pendingCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLogout}
                  title="Cerrar sesión"
                  className="w-10 h-10 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-white/85 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <IoLogOutOutline className="w-4 h-4" />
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

            {/* Account Dropdown Menu */}
            {isAccountMenuOpen && !sidebarCollapsed && (
              <div className="absolute left-0 right-0 bottom-full mb-2 bg-white rounded-2xl border border-slate-200/90 shadow-xl p-1.5 z-50 animate-scale-in">
                {!isAdminMode && (
                  <>
                    <button
                      type="button"
                      onClick={() => navigateTo('configuracion', 'cuenta')}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                    >
                      <IoPersonCircleOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Mi cuenta</span>
                    </button>
                    <a
                      href={`https://lidini.com/${storeSlug || ''}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setIsAccountMenuOpen(false)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                    >
                      <IoOpenOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Abrir tienda</span>
                    </a>
                    <div className="my-1 border-t border-slate-100" />
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer text-left"
                >
                  <IoLogOutOutline className="w-4 h-4 shrink-0" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Collapsed Rail Floating Submenu Popover */}
      {sidebarCollapsed && collapsedFlyout && collapsedFlyout.entry.subItems && (
        <div
          onMouseEnter={cancelCloseFlyout}
          onMouseLeave={scheduleCloseFlyout}
          style={{ top: `${collapsedFlyout.top}px`, left: `${collapsedFlyout.left}px` }}
          className="hidden md:block fixed z-50 w-60 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-2.5 animate-scale-in"
        >
          <div className="flex items-center gap-2.5 px-2 py-1.5 mb-1.5 text-sm font-bold text-slate-900">
            <span className="text-[#164e43] shrink-0">{collapsedFlyout.entry.icon}</span>
            <span className="truncate">{collapsedFlyout.entry.label}</span>
          </div>

          <div className="ml-3 pl-3 border-l border-slate-200 space-y-0.5">
            {collapsedFlyout.entry.subItems.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  if (sub.comingSoon) {
                    triggerComingSoon(sub.label);
                    return;
                  }
                  setCollapsedFlyout(null);
                  sub.onClick?.();
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[13px] transition-colors cursor-pointer text-left ${
                  sub.isActive
                    ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                    : sub.comingSoon
                      ? 'text-slate-400 hover:text-slate-600 hover:bg-slate-50 font-medium'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
                }`}
              >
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
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* "Más" Floating Multi-Section Popover (matching screenshot 103015) */}
      {morePopover && (
        <div
          ref={morePopoverRef}
          style={{ top: `${morePopover.top}px`, left: `${morePopover.left}px` }}
          className="hidden md:block fixed z-50 w-64 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-2 animate-scale-in"
        >
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => navigateTo('configuracion', 'informacion-general')}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <IoSettingsOutline className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Configuración</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('configuracion', 'cuenta')}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <IoPersonCircleOutline className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Cuenta</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMorePopover(null);
                onOpenBalance?.();
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoWalletOutline className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Saldo</span>
              </span>
              <span className="text-xs font-bold text-[#164e43] tabular-nums">
                S/ {balance.toFixed(2)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => triggerComingSoon('Claves API')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoKeyOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Claves API</span>
              </span>
              {renderProntoBadge()}
            </button>
          </div>

          <div className="my-2 border-t border-slate-100" />
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            AYUDA
          </div>
          <div className="space-y-0.5">
            {onOpenHelp && (
              <button
                type="button"
                onClick={() => {
                  setMorePopover(null);
                  onOpenHelp();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer text-left transition-colors"
              >
                <IoHelpCircleOutline className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Centro de ayuda</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => triggerComingSoon('Tutoriales')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoBookOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Tutoriales</span>
              </span>
              {renderProntoBadge()}
            </button>
            <button
              type="button"
              onClick={() => triggerComingSoon('Mis tickets')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoChatbubbleOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Mis tickets</span>
              </span>
              {renderProntoBadge()}
            </button>
          </div>

          <div className="my-2 border-t border-slate-100" />
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            BENEFICIOS
          </div>
          <div className="space-y-0.5">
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
              onClick={() => triggerComingSoon('Beneficios para ti')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IoSparklesOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Beneficios para ti</span>
              </span>
              {renderProntoBadge()}
            </button>
          </div>
        </div>
      )}

      {/* Right Main Area: unified rounded panel on desktop */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 md:p-2 md:pl-0">
        <div
          className={`flex-1 flex flex-col min-w-0 min-h-0 md:bg-white md:rounded-2xl md:border md:border-slate-200/90 md:shadow-2xs ${
            activeTab === 'chatbot' ? 'md:overflow-hidden' : 'md:overflow-x-clip'
          }`}
        >
          {/* Desktop top strip integrated inside the rounded panel */}
          <div className="hidden md:flex items-center justify-between px-4 lg:px-6 pt-3 pb-1 shrink-0">
            <button
              type="button"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
              aria-label={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
              className="p-1.5 -ml-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <SidebarToggleIcon className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton variant="header" />
            </div>
          </div>

          {banner}

          {children}
        </div>
      </div>
    </div>
  );
};
