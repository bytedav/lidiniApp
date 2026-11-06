import React from 'react';
import { 
  IoHomeOutline, 
  IoCubeOutline, 
  IoBarChartOutline, 
  IoSettingsOutline, 
  IoShareSocialOutline, 
  IoGiftOutline, 
  IoHelpCircleOutline, 
  IoLogOutOutline, 
  IoOpenOutline,
  IoChatbubbleEllipsesOutline
} from 'react-icons/io5';
import { MainTab } from '../types';

interface HeaderProps {
  activeTab: MainTab;
  onTabChange: (tab: MainTab) => void;
  storeSlug?: string;
  onLogout: () => void;
  onOpenHelp: () => void;
}

export const LidiniLogo: React.FC<{ className?: string; size?: number }> = ({ className = '', size = 26 }) => {
  return (
    <div className={`flex items-center gap-2 font-black tracking-tight ${className}`}>
      {/* Storefront roof icon matching screenshots */}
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
}) => {
  const tabs: { id: MainTab; label: string; icon: React.ReactNode; hideLabelOnMobile?: boolean }[] = [
    { id: 'inicio', label: 'Inicio', icon: <IoHomeOutline className="w-4 h-4" /> },
    { id: 'productos', label: 'Productos', icon: <IoCubeOutline className="w-4 h-4" /> },
    { id: 'reportes', label: 'Reportes', icon: <IoBarChartOutline className="w-4 h-4" /> },
    { id: 'configuracion', label: 'Configuración', icon: <IoSettingsOutline className="w-4 h-4" />, hideLabelOnMobile: true },
    { id: 'promocionar', label: 'Promocionar', icon: <IoShareSocialOutline className="w-4 h-4" /> },
    { id: 'invita-y-gana', label: 'Invita y gana', icon: <IoGiftOutline className="w-4 h-4" /> },
    { id: 'chatbot', label: 'Chatbot', icon: <IoChatbubbleEllipsesOutline className="w-4 h-4" /> },
  ];

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      {/* Top utility row */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between">
        <div className="flex items-center gap-2 sm:gap-4">
          <LidiniLogo size={24} />
          <a
            href={`https://lidini.com/${storeSlug || 'demon1'}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors border border-slate-200/80 cursor-pointer"
          >
            <span>Ver sitio</span>
            <IoOpenOutline className="w-3.5 h-3.5 text-slate-500" />
          </a>
        </div>

        <div className="flex items-center gap-3 sm:gap-5 text-sm font-medium text-slate-700">
          <button
            onClick={onOpenHelp}
            className="flex items-center gap-1.5 hover:text-slate-900 transition-colors cursor-pointer p-1"
            title="Ayuda"
          >
            <IoHelpCircleOutline className="w-5 h-5 sm:w-4 sm:h-4 text-slate-700" />
            <span className="hidden md:inline">Ayuda</span>
          </button>

          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 hover:text-slate-900 transition-colors cursor-pointer p-1"
            title="Salir"
          >
            <IoLogOutOutline className="w-5 h-5 sm:w-4 sm:h-4 text-slate-700" />
            <span className="hidden md:inline">Salir</span>
          </button>
        </div>
      </div>

      {/* Main navigation tabs bar */}
      <div className="bg-[#f0fdf4]/50 border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
          <nav className="flex space-x-1 sm:space-x-3 overflow-x-auto no-scrollbar py-1">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onTabChange(tab.id)}
                  className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold rounded-t-lg transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-white text-[#164e43] border-t-2 border-r border-l border-slate-200 border-t-[#164e43] shadow-[0_1px_0_0_#ffffff]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <span className={isActive ? 'text-[#164e43]' : 'text-slate-500'}>
                    {tab.icon}
                  </span>
                  <span className={tab.hideLabelOnMobile ? 'hidden md:inline' : 'inline'}>
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </header>
  );
};
