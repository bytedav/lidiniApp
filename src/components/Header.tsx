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
} from 'react-icons/io5';
import { MainTabsNav, MainTabItem, MainSubTabItem, defaultMainTabs } from './MainTabsNav';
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
        <path
          d="M13 26V20H19V26"
          fill="#10b981"
        />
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
      {/* Top utility row */}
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
          {/* Si está en modo admin: botón para ir al catálogo de la tienda */}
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

          {/* Si está en modo normal: botón de Saldo */}
          {!isAdminMode && (
            <button
              type="button"
              onClick={onOpenBalance}
              aria-label="Saldo"
              className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/90 font-bold text-xs sm:text-sm transition-all cursor-pointer shadow-2xs group relative"
              title={pendingCount > 0 ? `Tienes ${pendingCount} recarga(s) en proceso de evaluación` : 'Ver saldo y realizar recargas'}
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

          {/* Botón ADMIN (solo si onNavigateToAdmin está activo y NO estamos ya en admin) */}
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

          {/* Instalar PWA */}
          <PWAInstallButton variant="header" />

          {/* Botón Ayuda (solo en modo tienda) */}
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

          {/* Botón Salir */}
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

      {/* Main navigation tabs bar */}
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
  void balance;
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('lidini_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const [expandedSubmenus, setExpandedSubmenus] = useState<Record<string, boolean>>(() => ({
    [String(activeTab)]: true,
  }));

  const [collapsedFlyout, setCollapsedFlyout] = useState<{
    tab: MainTabItem;
    top: number;
    left: number;
  } | null>(null);
  const flyoutCloseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setExpandedSubmenus((prev) => ({
      ...prev,
      [String(activeTab)]: true,
    }));
    setCollapsedFlyout(null);
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (flyoutCloseTimerRef.current) {
        window.clearTimeout(flyoutCloseTimerRef.current);
      }
    };
  }, []);

  const toggleSidebar = () => {
    setCollapsedFlyout(null);
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('lidini_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const isDefaultStoreNav = !tabs;
  const defaultStoreSubItems: Record<string, MainSubTabItem[]> = {
    inicio: [
      { id: 'general', label: 'General' },
      { id: 'pedidos', label: 'Pedidos', badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined },
    ],
    configuracion: [
      { id: 'informacion-general', label: 'Información general' },
      { id: 'cuenta', label: 'Cuenta' },
      { id: 'personalizacion', label: 'Personalización' },
      { id: 'campos-adicionales', label: 'Campos adicionales' },
      { id: 'metodos-pago', label: 'Métodos de pago' },
      { id: 'cupones', label: 'Cupones y monto mínimo' },
    ],
    promocionar: [
      { id: 'compartir', label: 'Compartir' },
      { id: 'disenos-impresos', label: 'Diseños impresos' },
    ],
  };

  const resolvedTabs: MainTabItem[] = (tabs || defaultMainTabs).map((t) => {
    if (isDefaultStoreNav && !t.subItems && defaultStoreSubItems[t.id]) {
      return {
        ...t,
        badge: t.id === 'inicio' && pendingOrdersCount > 0 ? pendingOrdersCount : t.badge,
        subItems: defaultStoreSubItems[t.id],
      };
    }
    return t;
  });

  // En modo tienda agrupamos las pestañas existentes exactamente como en la estructura lateral de referencia
  const primaryTabOrder = ['inicio', 'productos', 'chatbot'];
  const secondaryTabOrder = ['reportes', 'promocionar', 'configuracion'];

  const primaryTabs = isDefaultStoreNav
    ? primaryTabOrder
        .map((id) => resolvedTabs.find((t) => t.id === id))
        .filter((t): t is MainTabItem => Boolean(t))
    : resolvedTabs;

  const secondaryTabs = isDefaultStoreNav
    ? secondaryTabOrder
        .map((id) => resolvedTabs.find((t) => t.id === id))
        .filter((t): t is MainTabItem => Boolean(t))
    : [];

  const openFlyoutForElement = (tab: MainTabItem, el: HTMLElement) => {
    if (flyoutCloseTimerRef.current) {
      window.clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
    if (!sidebarCollapsed || !tab.subItems || tab.subItems.length === 0) {
      setCollapsedFlyout(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const maxTop = Math.max(12, window.innerHeight - (tab.subItems.length * 36 + 72));
    setCollapsedFlyout({
      tab,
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

  const handleSelectSubItem = (tabId: string, subItemId: string) => {
    setCollapsedFlyout(null);
    if (onSubTabChange) {
      onSubTabChange(tabId, subItemId);
    } else {
      onTabChange(tabId);
    }
  };

  const renderSidebarNavItem = (tab: MainTabItem) => {
    const isActive = activeTab === tab.id;
    const hasSubItems = Boolean(tab.subItems && tab.subItems.length > 0);
    const isSubmenuOpen = !sidebarCollapsed && hasSubItems && Boolean(expandedSubmenus[tab.id]);

    return (
      <div
        key={tab.id}
        className="space-y-0.5"
        onMouseEnter={(e) => {
          if (sidebarCollapsed && hasSubItems) {
            openFlyoutForElement(tab, e.currentTarget);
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
            isActive
              ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/85 font-medium'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              if (sidebarCollapsed && hasSubItems) {
                openFlyoutForElement(tab, e.currentTarget);
              }
              onTabChange(tab.id);
              if (!sidebarCollapsed && hasSubItems) {
                setExpandedSubmenus((prev) => ({
                  ...prev,
                  [tab.id]: activeTab === tab.id ? !prev[tab.id] : true,
                }));
              }
            }}
            title={sidebarCollapsed && !hasSubItems ? tab.label : undefined}
            className={`flex items-center cursor-pointer min-w-0 ${
              sidebarCollapsed
                ? 'justify-center w-10 h-10'
                : 'flex-1 gap-2.5 px-3 py-2 text-sm text-left'
            }`}
          >
            <span className={`shrink-0 ${isActive ? 'text-[#164e43]' : 'text-slate-500'}`}>
              {tab.icon}
            </span>
            {!sidebarCollapsed && <span className="truncate">{tab.label}</span>}
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => {
                if (hasSubItems) {
                  setExpandedSubmenus((prev) => ({
                    ...prev,
                    [tab.id]: !prev[tab.id],
                  }));
                } else {
                  onTabChange(tab.id);
                }
              }}
              aria-label={hasSubItems ? `Mostrar opciones de ${tab.label}` : tab.label}
              className="pr-2.5 py-2 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span className="px-1.5 py-0.5 text-[11px] font-bold bg-amber-500 text-white rounded-full leading-none tabular-nums">
                  {tab.badge}
                </span>
              )}
              {hasSubItems ? (
                isSubmenuOpen ? (
                  <IoChevronDownOutline className={`w-3.5 h-3.5 ${isActive ? 'text-[#164e43]' : 'text-slate-400'}`} />
                ) : (
                  <IoChevronForwardOutline className={`w-3.5 h-3.5 ${isActive ? 'text-[#164e43]' : 'text-slate-400'}`} />
                )
              ) : (
                <IoChevronForwardOutline
                  className={`w-3.5 h-3.5 ${isActive ? 'text-[#164e43]' : 'text-slate-400'}`}
                />
              )}
            </button>
          )}

          {sidebarCollapsed && typeof tab.badge === 'number' && tab.badge > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-amber-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none pointer-events-none">
              {tab.badge}
            </span>
          )}
        </div>

        {/* Submenu vertical tree when expanded */}
        {isSubmenuOpen && tab.subItems && (
          <div className="ml-5 pl-2.5 py-0.5 border-l border-slate-200/90 space-y-0.5">
            {tab.subItems.map((sub) => {
              const isSubActive = isActive && activeSubTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => handleSelectSubItem(tab.id, sub.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer text-left ${
                    isSubActive
                      ? 'bg-white text-[#164e43] font-semibold shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-white/70 font-medium'
                  }`}
                >
                  <span className="truncate">{sub.label}</span>
                  {typeof sub.badge === 'number' && sub.badge > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-500 text-white rounded-full leading-none tabular-nums">
                      {sub.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0">
      {/* Mobile Header (< md): intacto */}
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
          sidebarCollapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        {/* Top logo + help row */}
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
              className="p-1.5 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-white/85 transition-colors cursor-pointer"
              title="Ayuda"
              aria-label="Ayuda"
            >
              <IoHelpCircleOutline className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Store link / Admin context box below logo */}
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
              className="mx-auto flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
            >
              <IoOpenOutline className="w-4 h-4 text-slate-600" />
            </a>
          ) : (
            <a
              href={`https://lidini.com/${storeSlug || ''}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir tienda pública"
              className="flex items-center justify-between gap-2 w-full px-3 py-1.5 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
            >
              <span className="text-sm font-semibold text-slate-800 truncate">
                {storeSlug || 'VER TIENDA'}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 shrink-0">
                {storeSlug && <span>VER TIENDA</span>}
                <IoOpenOutline className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              </span>
            </a>
          )}
        </div>

        {/* Vertical menu links */}
        <nav
          aria-label="Menú principal"
          className={`flex-1 overflow-y-auto py-1 space-y-0.5 ${sidebarCollapsed ? 'px-2' : 'px-2.5'}`}
        >
          {primaryTabs.map(renderSidebarNavItem)}

          {secondaryTabs.length > 0 && (
            <div className="pt-2.5 mt-2 border-t border-slate-200/70 space-y-0.5">
              {!sidebarCollapsed && (
                <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  MI NEGOCIO
                </div>
              )}
              {secondaryTabs.map(renderSidebarNavItem)}
            </div>
          )}
        </nav>

        {/* Bottom sidebar footer */}
        <div className={`mt-auto border-t border-slate-200/70 space-y-1.5 ${sidebarCollapsed ? 'p-2' : 'p-2.5'}`}>
          {!isAdminMode && (
            <button
              type="button"
              onClick={onOpenBalance}
              aria-label="Saldo"
              title={
                pendingCount > 0
                  ? `Tienes ${pendingCount} recarga(s) en proceso de evaluación`
                  : 'Ver saldo y realizar recargas'
              }
              className={`flex items-center rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/90 font-bold text-xs transition-colors cursor-pointer relative ${
                sidebarCollapsed
                  ? 'w-10 h-10 mx-auto justify-center'
                  : 'w-full justify-between px-3 py-1.5'
              }`}
            >
              <span className="flex items-center gap-2">
                <IoWalletOutline className="w-4 h-4 text-emerald-700 shrink-0" />
                {!sidebarCollapsed && <span className="tracking-wider">SALDO</span>}
              </span>
              {pendingCount > 0 && (
                <span
                  className={`inline-flex items-center justify-center bg-amber-500 text-white text-[11px] font-bold min-w-4.5 h-4.5 px-1 rounded-full animate-pulse ${
                    sidebarCollapsed ? 'absolute -top-1 -right-1' : ''
                  }`}
                >
                  {pendingCount}
                </span>
              )}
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

          <div
            className={`pt-1.5 border-t border-slate-200/70 flex items-center ${
              sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
            }`}
          >
            {!sidebarCollapsed && (
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0 uppercase">
                  {(storeSlug?.[0] || (isAdminMode ? 'A' : 'L')).toUpperCase()}
                </div>
                <span className="text-xs font-semibold text-slate-700 truncate">
                  {storeSlug || (isAdminMode ? adminRole || 'Admin' : 'Mi tienda')}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onLogout}
              title="Salir"
              className={`flex items-center gap-1 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-white/85 transition-colors cursor-pointer shrink-0 ${
                sidebarCollapsed ? 'w-10 h-10 justify-center' : 'px-2 py-1 text-xs font-semibold'
              }`}
            >
              <IoLogOutOutline className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span>Salir</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Collapsed Rail Floating Submenu Popover (matching reference screenshots) */}
      {sidebarCollapsed && collapsedFlyout && collapsedFlyout.tab.subItems && (
        <div
          onMouseEnter={cancelCloseFlyout}
          onMouseLeave={scheduleCloseFlyout}
          style={{ top: `${collapsedFlyout.top}px`, left: `${collapsedFlyout.left}px` }}
          className="hidden md:block fixed z-50 w-56 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-2.5 animate-scale-in"
        >
          <div className="flex items-center gap-2.5 px-2 py-1.5 mb-1.5 text-sm font-bold text-slate-900">
            <span className="text-[#164e43] shrink-0">{collapsedFlyout.tab.icon}</span>
            <span className="truncate">{collapsedFlyout.tab.label}</span>
          </div>

          <div className="ml-3 pl-3 border-l border-slate-200 space-y-0.5">
            {collapsedFlyout.tab.subItems.map((sub) => {
              const isSubActive =
                activeTab === collapsedFlyout.tab.id && activeSubTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => handleSelectSubItem(collapsedFlyout.tab.id, sub.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer text-left ${
                    isSubActive
                      ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span className="truncate">{sub.label}</span>
                  {typeof sub.badge === 'number' && sub.badge > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-500 text-white rounded-full leading-none tabular-nums">
                      {sub.badge}
                    </span>
                  )}
                </button>
              );
            })}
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
          {/* Desktop top strip integrated inside the rounded panel (no border-b box or title) */}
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



