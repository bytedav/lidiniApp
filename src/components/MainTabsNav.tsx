import React from 'react';
import { 
  IoHomeOutline, 
  IoCubeOutline, 
  IoBarChartOutline, 
  IoSettingsOutline, 
  IoShareSocialOutline,
  IoLogoWhatsapp,
  MenuPromocionesIcon
} from './Icons';

import { isPlainLeftClick } from '../routing/dashboardRoutes';

export interface MainSubTabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: number;
  badgeText?: string;
  comingSoon?: boolean;
  targetTab?: string;
  targetSubTab?: string;
  href?: string;
}

export interface MainTabItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  badgeText?: string;
  comingSoon?: boolean;
  rightIcon?: React.ReactNode;
  hideLabelOnMobile?: boolean;
  href?: string;
  subItems?: MainSubTabItem[];
}

export interface MainTabsNavProps {
  activeTab: string;
  onTabChange: (tab: any) => void;
  className?: string;
  tabs?: MainTabItem[];
  getTabHref?: (tabId: string) => string | undefined;
}

export const defaultMainTabs: MainTabItem[] = [
  { id: 'inicio', label: 'Inicio', icon: <IoHomeOutline className="w-4 h-4" /> },
  { id: 'productos', label: 'Productos', icon: <IoCubeOutline className="w-4 h-4" /> },
  { id: 'promociones', label: 'Promociones', icon: <MenuPromocionesIcon className="w-4 h-4" /> },
  { id: 'reportes', label: 'Reportes', icon: <IoBarChartOutline className="w-4 h-4" /> },
  { id: 'configuracion', label: 'Configuración', icon: <IoSettingsOutline className="w-4 h-4" /> },
  { id: 'promocionar', label: 'Promocionar', icon: <IoShareSocialOutline className="w-4 h-4" /> },
  { id: 'chatbot', label: 'Chatbot', icon: <IoLogoWhatsapp className="w-4 h-4 text-[#16a34a]" /> },
];

export const MainTabsNav: React.FC<MainTabsNavProps> = ({
  activeTab,
  onTabChange,
  className = '',
  tabs = defaultMainTabs,
  getTabHref,
}) => {
  return (
    <div className={`bg-[#f0fdf4]/50 border-t border-slate-100 ${className}`}>
      <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
        <nav className="flex space-x-1 sm:space-x-3 overflow-x-auto pt-1 pb-1.5 md:py-1">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const href = tab.href ?? getTabHref?.(tab.id);
            const itemClassName = `flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 text-base font-semibold rounded-t-lg transition-all whitespace-nowrap cursor-pointer shrink-0 ${
              isActive
                ? 'bg-white text-[#164e43] border-t-2 border-r border-l border-slate-200 border-t-[#164e43] shadow-[0_1px_0_0_#ffffff]'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`;
            const content = (
              <>
                <span className={isActive ? 'text-[#164e43]' : 'text-slate-500'}>
                  {tab.icon}
                </span>
                <span className={tab.hideLabelOnMobile ? 'hidden md:inline' : 'inline'}>
                  {tab.label}
                </span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="px-1.5 py-0.5 text-xs font-bold bg-amber-500 text-white rounded-full leading-none">
                    {tab.badge}
                  </span>
                )}
              </>
            );
            if (href) {
              return (
                <a
                  key={tab.id}
                  href={href}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onTabChange(tab.id);
                  }}
                  className={itemClassName}
                >
                  {content}
                </a>
              );
            }
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={itemClassName}
              >
                {content}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
