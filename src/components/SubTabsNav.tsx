import React from 'react';
import { motion } from 'motion/react';
import { isPlainLeftClick } from '../routing/dashboardRoutes';
import { Button } from './ui/button';

export interface SubTabItem<T extends string = string> {
  id: T;
  label: string;
  badge?: React.ReactNode;
  href?: string;
}

export interface SubTabsNavProps<T extends string = string> {
  tabs: SubTabItem<T>[];
  activeTab: T;
  onChange: (tabId: T) => void;
  getTabHref?: (tabId: T) => string | undefined;
  rightAction?: React.ReactNode;
  className?: string;
  labelClassName?: string;
}

/**
 * Reusable SubTabs navigation bar for secondary views.
 * Provides unified design, Motion active indicator, typography and responsive scrolling.
 */
export function SubTabsNav<T extends string = string>({
  tabs,
  activeTab,
  onChange,
  getTabHref,
  rightAction,
  className = '',
  labelClassName = 'text-sm sm:text-base',
}: SubTabsNavProps<T>) {
  const layoutGroupId = React.useId();

  return (
    <div
      className={`flex items-center justify-between border-b border-slate-200/90 ${className}`}
    >
      <nav
        role="tablist"
        aria-label="Subsecciones"
        className="flex space-x-5 sm:space-x-7 min-w-0 flex-1 overflow-x-auto [&::-webkit-scrollbar]:hidden [scrollbar-width:none] [-ms-overflow-style:none]"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const href = tab.href ?? getTabHref?.(tab.id);
          const itemClassName = `shrink-0 py-2.5 text-sm sm:text-base font-semibold transition-colors relative cursor-pointer whitespace-nowrap flex items-center gap-2 ${
            isActive
              ? 'text-[#164e43]'
              : 'text-slate-500 hover:text-slate-900'
          }`;
          const content = (
            <>
              <span className={labelClassName}>{tab.label}</span>
              {tab.badge}
              {isActive && (
                <motion.span
                  layoutId={`subtab-indicator-${layoutGroupId}`}
                  transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#164e43] rounded-full"
                />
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
                  onChange(tab.id);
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
              onClick={() => onChange(tab.id)}
              className={`${itemClassName} h-auto px-0 hover:bg-transparent`}
            >
              {content}
            </Button>
          );
        })}
      </nav>

      {rightAction && (
        <div className="shrink-0 pl-4">
          {rightAction}
        </div>
      )}
    </div>
  );
}
