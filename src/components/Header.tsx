import React from 'react';
import { 
  IoHelpCircleOutline, 
  IoLogOutOutline, 
  IoOpenOutline, 
  IoWalletOutline,
  IoStorefrontOutline,
  IoShieldCheckmarkOutline
} from 'react-icons/io5';
import { MainTabsNav, MainTabItem } from './MainTabsNav';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activeTab: any;
  onTabChange: (tab: any) => void;
  storeSlug?: string;
  onLogout: () => void;
  onOpenHelp?: () => void;
  balance?: number;
  pendingCount?: number;
  onOpenBalance?: () => void;
  onNavigateToAdmin?: () => void;
  isAdminMode?: boolean;
  adminRole?: string;
  onNavigateToCatalog?: () => void;
  tabs?: MainTabItem[];
}

export const LidiniLogo: React.FC<{ className?: string; size?: number }> = ({ className = '', size = 26 }) => {
  return (
    <div className={`flex items-center gap-2 font-black tracking-tight ${className}`}>
      <svg 
        width={size} 
        height={size} 
        viewBox="0 0 32 32" 
        fill="none" 
        xmlns="http://www.w3.org/2000/svg"
        className="text-[#10b981]"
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
      <span className="text-xl sm:text-2xl font-black tracking-tight text-[#10b981]">
        LIDINI
      </span>
    </div>
  );
};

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
}) => {
  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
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
              title={pendingCount > 0 ? `Tienes ${pendingCount} recarga(s) en proceso de evaluación` : "Ver saldo y realizar recargas"}
            >
              <IoWalletOutline className="w-5 h-5 sm:w-4 sm:h-4 text-emerald-700 group-hover:scale-110 transition-transform shrink-0" />
              <span className="hidden sm:inline font-black tracking-wider text-[11px] sm:text-xs text-emerald-800">SALDO</span>
              {pendingCount > 0 && (
                <span className="inline-flex items-center justify-center bg-amber-500 text-white text-[10px] font-black min-w-4.5 h-4.5 px-1 rounded-full animate-pulse shadow-xs">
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
              <span className="font-bold text-[11px] sm:text-xs tracking-wider">ADMIN</span>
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
