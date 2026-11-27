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
import { Badge } from './ui/badge';
import { Button } from './ui/button';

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
  { id: 'inicio', label: 'Inicio', icon: <IoHomeOutline className="size-5 md:size-4" /> },
  { id: 'productos', label: 'Productos', icon: <IoCubeOutline className="size-5 md:size-4" /> },
  { id: 'promociones', label: 'Promociones', icon: <MenuPromocionesIcon className="size-5 md:size-4" /> },
  { id: 'reportes', label: 'Reportes', icon: <IoBarChartOutline className="size-5 md:size-4" /> },
  { id: 'configuracion', label: 'Configuración', icon: <IoSettingsOutline className="size-5 md:size-4" /> },
  { id: 'promocionar', label: 'Promocionar', icon: <IoShareSocialOutline className="size-5 md:size-4" /> },
  { id: 'chatbot', label: 'Chatbot', icon: <IoLogoWhatsapp className="size-5 md:size-4 text-[#16a34a]" /> },
];

export const MainTabsNav: React.FC<MainTabsNavProps> = ({
  activeTab,
  onTabChange,
  className = '',
  tabs = defaultMainTabs,
  getTabHref,
}) => {
  return (
    <div className={`bg-background border-t border-slate-200/70 ${className}`}>
      <div className="max-w-[92.5rem] mx-auto px-3 sm:px-4">
        <nav
          role="tablist"
          aria-label="Navegación principal"
          className="flex space-x-1 sm:space-x-1.5 overflow-x-auto no-scrollbar pt-1 pb-1 md:py-0.5"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const href = tab.href ?? getTabHref?.(tab.id);
            const itemClassName = `min-h-11 md:min-h-9 flex items-center gap-1.5 px-3 sm:px-3.5 py-2 md:py-1.5 text-base md:text-sm font-semibold rounded-t-lg transition-all whitespace-nowrap cursor-pointer shrink-0 select-none active:scale-[0.98] ${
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
                  <Badge variant="warning" size="xs" className="rounded-full leading-none">
                    {tab.badge}
                  </Badge>
                )}
              </>
            );
            if (href) {
              return (
                <a
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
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
              <Button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                variant="ghost"
                onClick={() => onTabChange(tab.id)}
                className={`${itemClassName} h-auto`}
              >
                {content}
              </Button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
