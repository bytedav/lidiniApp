import React from 'react';
import { 
  Home, 
  Package, 
  BarChart2, 
  Settings, 
  Share2, 
  Gift, 
  MessageCircle, 
  HelpCircle, 
  LogOut, 
  ExternalLink 
} from 'lucide-react';
import { MainTab } from '../types';

interface HeaderProps {
  activeTab: MainTab;
  onTabChange: (tab: MainTab) => void;
  onOpenStorefront: () => void;
  onLogout: () => void;
  onOpenHelp: () => void;
}

export const LidiniLogo: React.FC<{ className?: string; size?: number }> = ({ className = '', size = 28 }) => {
  return (
    <div className={`flex items-center gap-2 font-black tracking-tight ${className}`}>
      {/* Storefront roof icon */}
      <svg 
        width={size} 
        height={size} 
        viewBox="0 0 32 32" 
        fill="none" 
        xmlns="http://www.w3.org/2000/svg"
        className="text-[#34d399]"
      >
        <path 
          d="M4 14V11C4 9.89543 4.89543 9 6 9H26C27.1046 9 28 9.89543 28 11V14C28 15.6569 26.6569 17 25 17C23.3431 17 22 15.6569 22 14C22 15.6569 20.6569 17 19 17C17.3431 17 16 15.6569 16 14C16 15.6569 14.6569 17 13 17C11.3431 17 10 15.6569 10 14C10 15.6569 8.65685 17 7 17C5.34315 17 4 15.6569 4 14Z" 
          fill="#34d399" 
        />
        <path 
          d="M6 17V24C6 25.1046 6.89543 26 8 26H24C25.1046 26 26 25.1046 26 24V17" 
          stroke="#34d399" 
          strokeWidth="2.5" 
          strokeLinecap="round" 
        />
        <path 
          d="M12 26V20H20V26" 
          fill="#34d399" 
        />
      </svg>
      <span className="text-2xl font-extrabold tracking-tight text-[#166534]">
        LIDINI
      </span>
    </div>
  );
};

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  onOpenStorefront,
  onLogout,
  onOpenHelp,
}) => {
  const tabs: { id: MainTab; label: string; icon: React.ReactNode }[] = [
    { id: 'inicio', label: 'Inicio', icon: <Home className="w-4 h-4" /> },
    { id: 'productos', label: 'Productos', icon: <Package className="w-4 h-4" /> },
    { id: 'reportes', label: 'Reportes', icon: <BarChart2 className="w-4 h-4" /> },
    { id: 'configuracion', label: 'Configuración', icon: <Settings className="w-4 h-4" /> },
    { id: 'promocionar', label: 'Promocionar', icon: <Share2 className="w-4 h-4" /> },
    { id: 'invita-y-gana', label: 'Invita y gana', icon: <Gift className="w-4 h-4" /> },
    { id: 'chatbot', label: 'Chatbot', icon: <MessageCircle className="w-4 h-4" /> },
  ];

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      {/* Top utility row */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <LidiniLogo />
          <button
            onClick={onOpenStorefront}
            className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors border border-slate-200/80 cursor-pointer"
          >
            <span>Ver sitio</span>
            <ExternalLink className="w-3 h-3 text-slate-500" />
          </button>
        </div>

        <div className="flex items-center gap-5 text-sm font-medium text-slate-700">
          <button
            onClick={onOpenHelp}
            className="flex items-center gap-1.5 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            <span>Ayuda</span>
          </button>

          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Salir</span>
          </button>
        </div>
      </div>

      {/* Main navigation tabs bar */}
      <div className="bg-[#f0fdf4]/50 border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="flex space-x-1 sm:space-x-3 overflow-x-auto no-scrollbar py-1">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onTabChange(tab.id)}
                  className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-t-lg transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-white text-[#164e43] border-t-2 border-r border-l border-slate-200 border-t-[#164e43] shadow-[0_1px_0_0_#ffffff]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <span className={isActive ? 'text-[#164e43]' : 'text-slate-500'}>
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </header>
  );
};
