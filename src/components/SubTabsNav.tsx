import React from 'react';

export interface SubTabItem<T extends string = string> {
  id: T;
  label: string;
  badge?: React.ReactNode;
}

export interface SubTabsNavProps<T extends string = string> {
  tabs: SubTabItem<T>[];
  activeTab: T;
  onChange: (tabId: T) => void;
  rightAction?: React.ReactNode;
  className?: string;
  labelClassName?: string;
}

/**
 * Reusable SubTabs navigation bar for secondary views.
 * Provides unified design, active indicator, typography and responsive scrolling.
 */
export function SubTabsNav<T extends string = string>({
  tabs,
  activeTab,
  onChange,
  rightAction,
  className = '',
  labelClassName = 'text-sm sm:text-base',
}: SubTabsNavProps<T>) {
  return (
    <div
      className={`flex items-center justify-between border-b border-slate-200/90 ${className}`}
    >
      <nav className="flex space-x-5 sm:space-x-7 min-w-0 flex-1 overflow-x-auto [&::-webkit-scrollbar]:hidden [scrollbar-width:none] [-ms-overflow-style:none]">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`shrink-0 py-2.5 text-sm sm:text-base font-semibold transition-all relative cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                isActive
                  ? 'text-[#164e43]'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <span className={labelClassName}>{tab.label}</span>
              {tab.badge}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#164e43] rounded-full" />
              )}
            </button>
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
