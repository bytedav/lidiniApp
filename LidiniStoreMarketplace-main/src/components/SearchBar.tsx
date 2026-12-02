import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Search, ChevronDown, X, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Category } from '../types/store';
import { useTheme } from '../context/ThemeContext';

interface SearchBarProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  categories: Category[];
  hasTopAnnouncement?: boolean;
  searchPlaceholder?: string;
}

interface VirtualizedCategoryListProps {
  entries: Array<{ id: string; name: string }>;
  selectedCategory: string;
  primaryColor: string;
  variant: 'desktop' | 'mobile';
  onSelect: (id: string) => void;
}

const VirtualizedCategoryList: React.FC<VirtualizedCategoryListProps> = React.memo(({
  entries,
  selectedCategory,
  primaryColor,
  variant,
  onSelect,
}) => {
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const isMobile = variant === 'mobile';

  const rowVirtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => (isMobile ? 56 : 44),
    overscan: 6,
    getItemKey: (index) => entries[index]?.id ?? index,
  });

  const virtualItems = rowVirtualizer.getVirtualItems();

  return (
    <div
      ref={setScrollEl}
      data-lenis-prevent=""
      className={
        isMobile
          ? 'max-h-[calc(75vh-5rem)] w-full overflow-y-auto p-2.5'
          : 'max-h-80 w-full overflow-y-auto'
      }
    >
      <div
        className="relative w-full"
        style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
      >
        {virtualItems.map((virtualRow) => {
          const entry = entries[virtualRow.index];
          if (!entry) return null;
          const isSelected = selectedCategory === entry.id;

          return (
            <div
              key={entry.id}
              data-index={virtualRow.index}
              ref={rowVirtualizer.measureElement}
              className={`absolute top-0 left-0 w-full ${isMobile ? 'pb-1' : ''}`}
              style={{
                transform: `translateY(${virtualRow.start}px)`,
              }}
            >
              {isMobile ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onSelect(entry.id)}
                  className={`w-full h-auto px-4 py-3.5 rounded-xl justify-between text-left text-base font-semibold ${
                    isSelected
                      ? 'font-bold'
                      : 'text-slate-800 dark:text-neutral-200 active:bg-slate-100 dark:active:bg-neutral-800'
                  }`}
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'rgba(var(--brand-primary-rgb), 0.1)',
                          color: primaryColor,
                        }
                      : {}
                  }
                >
                  <span className="truncate pr-3">{entry.name}</span>
                  {isSelected && (
                    <Check className="w-5 h-5 shrink-0" style={{ color: primaryColor }} />
                  )}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onSelect(entry.id)}
                  className={`w-full min-w-0 h-auto px-3.5 py-2.5 justify-between text-left text-base font-semibold rounded-lg ${
                    isSelected
                      ? 'font-bold hover:bg-transparent'
                      : 'text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-700/60'
                  }`}
                  style={isSelected ? { color: primaryColor } : {}}
                >
                  <span className="truncate">{entry.name}</span>
                  {isSelected && (
                    <Check className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
                  )}
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

export const SearchBar: React.FC<SearchBarProps> = React.memo(({
  searchTerm,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  categories,
  hasTopAnnouncement = false,
  searchPlaceholder = 'Buscar...',
}) => {
  const { primaryColor } = useTheme();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 640px)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const categoryEntries = useMemo(
    () => [
      { id: 'all', name: 'Todas las categorías' },
      ...categories.map((c) => ({ id: c.id, name: c.name })),
    ],
    [categories]
  );

  const selectedCategoryName =
    selectedCategory === 'all'
      ? 'Categorías'
      : categories.find((c) => c.id === selectedCategory)?.name || 'Categorías';

  const handleChooseCategory = (catId: string) => {
    onSelectCategory(catId);
    setDropdownOpen(false);
  };

  const dismissMobileKeyboard = () => {
    searchInputRef.current?.blur();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    dismissMobileKeyboard();
  };

  const categoryTrigger = (
    <Button
      type="button"
      variant="ghost"
      onClick={!isDesktop ? () => setDropdownOpen(true) : undefined}
      className="w-full sm:w-auto h-auto rounded-none flex items-center justify-between sm:justify-start gap-2 px-4 py-3 sm:py-2.5 text-sm sm:text-base font-semibold text-slate-700 dark:text-neutral-200 hover:text-slate-900 dark:hover:text-white hover:bg-transparent dark:hover:bg-transparent whitespace-nowrap"
    >
      <span className="truncate max-w-[140px] sm:max-w-[200px]">
        {selectedCategoryName}
      </span>
      <ChevronDown
        className={`w-4 h-4 text-slate-400 dark:text-neutral-400 shrink-0 transition-transform ${
          dropdownOpen ? 'rotate-180' : ''
        }`}
      />
    </Button>
  );

  return (
    <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#1b1b1b]/95 backdrop-blur-md transition-colors">
      <div
        className={`w-full max-w-[1152px] mx-auto px-0 sm:px-4 ${
          hasTopAnnouncement ? 'pt-0 pb-2.5' : 'pt-0 pb-2.5 sm:py-2.5'
        }`}
      >
        {/* Unified Search & Category Bar */}
        <div
          className={`flex items-center bg-slate-100/80 dark:bg-[#262626] border-y sm:border border-x-0 sm:border-x border-slate-200/80 dark:border-neutral-700/80 text-sm overflow-visible relative transition-colors ${
            hasTopAnnouncement
              ? 'rounded-none sm:rounded-b-xl sm:rounded-t-none border-t-0'
              : 'rounded-none sm:rounded-xl'
          }`}
        >
          {/* Category Selector: Popover on sm+, Bottom Sheet on mobile */}
          <div className="relative w-1/2 sm:w-auto">
            {isDesktop ? (
              <Popover open={dropdownOpen} onOpenChange={setDropdownOpen}>
                <PopoverTrigger asChild>{categoryTrigger}</PopoverTrigger>
                <PopoverContent
                  align="start"
                  sideOffset={8}
                  data-lenis-prevent=""
                  className="w-72 p-1.5 overflow-hidden bg-white dark:bg-[#2a2a2a] border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl"
                >
                  <VirtualizedCategoryList
                    entries={categoryEntries}
                    selectedCategory={selectedCategory}
                    primaryColor={primaryColor}
                    variant="desktop"
                    onSelect={handleChooseCategory}
                  />
                </PopoverContent>
              </Popover>
            ) : (
              categoryTrigger
            )}
          </div>

          {/* Vertical Divider */}
          <Separator orientation="vertical" className="h-5 bg-slate-300 dark:bg-neutral-700 shrink-0" />

          {/* Search Input */}
          <form
            action="."
            onSubmit={handleSearchSubmit}
            className="relative flex-1 flex items-center"
          >
            <Search className="w-4 h-4 text-slate-400 dark:text-neutral-400 ml-3.5 pointer-events-none shrink-0" />
            <Input
              ref={searchInputRef}
              type="search"
              enterKeyHint="search"
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.keyCode === 13) {
                  e.preventDefault();
                  e.currentTarget.blur();
                  dismissMobileKeyboard();
                }
              }}
              placeholder={searchPlaceholder || 'Buscar...'}
              className="h-auto w-full border-0 bg-transparent dark:bg-transparent pl-2.5 pr-9 py-2.5 text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-400 focus-visible:ring-0 focus-visible:border-transparent shadow-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
            />
            {searchTerm && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 text-slate-400 dark:text-neutral-400 hover:text-slate-600 dark:hover:text-white"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-4 h-4" />
              </Button>
            )}
          </form>
        </div>
      </div>

      {/* Mobile Bottom Sheet (< 640px) */}
      {!isDesktop && (
        <Sheet open={dropdownOpen} onOpenChange={setDropdownOpen}>
          <SheetContent
            side="bottom"
            className="sm:hidden overflow-hidden bg-white dark:bg-[#212121] rounded-t-2xl border-t border-slate-200 dark:border-neutral-700/80 max-h-[75vh] p-0 gap-0 pb-[env(safe-area-inset-bottom)]"
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-neutral-600 mx-auto mt-2.5 mb-1 shrink-0" />
            <SheetHeader className="px-5 py-3 pr-16 border-b border-slate-100 dark:border-neutral-800 text-left">
              <SheetTitle className="text-base font-bold text-slate-900 dark:text-white">
                Categorías
              </SheetTitle>
            </SheetHeader>

            <VirtualizedCategoryList
              entries={categoryEntries}
              selectedCategory={selectedCategory}
              primaryColor={primaryColor}
              variant="mobile"
              onSelect={handleChooseCategory}
            />
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
});


