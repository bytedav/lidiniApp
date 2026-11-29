import React, { useMemo, useRef, useState } from 'react';
import {
  IoAddOutline,
  IoCalendarOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoFunnelOutline,
  IoLogoWhatsapp,
  IoPencilOutline,
  IoPricetagOutline,
  IoRefreshOutline,
  IoSearchOutline,
  IoSettingsOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';
import { Button } from '@/src/components/ui/button';
import { Badge } from '@/src/components/ui/badge';
import { Input } from '@/src/components/ui/input';
import { Checkbox } from '@/src/components/ui/checkbox';
import { Card } from '@/src/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover';
import { Sheet, SheetContent, SheetTitle } from '@/src/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';

export type InboxChannelId = 'all' | 'whatsapp';

export type PriorityFilterOption =
  | 'todos'
  | 'no_leidos'
  | 'pausados'
  | 'vendedor_activo'
  | 'frios'
  | 'tibios'
  | 'calientes';

export interface InboxTagItem {
  id: string;
  label: string;
  color?: string;
}

export interface DateRangeFilter {
  start: string | null; // YYYY-MM-DD
  end: string | null; // YYYY-MM-DD
}

export interface TagColorSwatch {
  hex: string;
  swatchClass: string;
  badgeClass: string;
  label: string;
}

export const TAG_COLOR_SWATCHES: TagColorSwatch[] = [
  {
    hex: '#e0e7ff',
    swatchClass: 'bg-[#e0e7ff]',
    badgeClass: 'bg-[#e0e7ff] text-[#3730a3] border-[#c7d2fe]',
    label: 'Azul suave',
  },
  {
    hex: '#cffafe',
    swatchClass: 'bg-[#cffafe]',
    badgeClass: 'bg-[#cffafe] text-[#0e7490] border-[#a5f3fc]',
    label: 'Celeste',
  },
  {
    hex: '#d1fae5',
    swatchClass: 'bg-[#d1fae5]',
    badgeClass: 'bg-[#d1fae5] text-[#164e43] border-[#a7f3d0]',
    label: 'Esmeralda',
  },
  {
    hex: '#ffedd5',
    swatchClass: 'bg-[#ffedd5]',
    badgeClass: 'bg-[#ffedd5] text-[#9a3412] border-[#fed7aa]',
    label: 'Naranja',
  },
  {
    hex: '#dcfce7',
    swatchClass: 'bg-[#dcfce7]',
    badgeClass: 'bg-[#dcfce7] text-[#166534] border-[#bbf7d0]',
    label: 'Menta',
  },
  {
    hex: '#ecfccb',
    swatchClass: 'bg-[#ecfccb]',
    badgeClass: 'bg-[#ecfccb] text-[#3f6212] border-[#d9f99d]',
    label: 'Lima',
  },
  {
    hex: '#fef3c7',
    swatchClass: 'bg-[#fef3c7]',
    badgeClass: 'bg-[#fef3c7] text-[#92400e] border-[#fde68a]',
    label: 'Ámbar',
  },
  {
    hex: '#ffe4e6',
    swatchClass: 'bg-[#ffe4e6]',
    badgeClass: 'bg-[#ffe4e6] text-[#9f1239] border-[#fecdd3]',
    label: 'Rosa',
  },
];

export function resolveTagBadgeClass(color?: string | null): string {
  const clean = String(color || '').trim().toLowerCase();
  const match = TAG_COLOR_SWATCHES.find((s) => s.hex === clean);
  if (match) return match.badgeClass;
  return 'bg-[#ecfdf5] text-[#164e43] border-emerald-200/80';
}

interface InboxFiltersBarProps {
  totalCount: number;
  selectedChannel: InboxChannelId;
  onSelectChannel: (channel: InboxChannelId) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  inboxFilter?: 'all' | 'unattended' | 'sales';
  onInboxFilterChange?: (filter: 'all' | 'unattended' | 'sales') => void;
  unattendedCount?: number;
  onOpenSalesPronto?: () => void;
  tags: InboxTagItem[];
  selectedTagIds: string[];
  onToggleTagFilter: (tagId: string) => void;
  onCreateTag: (label: string, color?: string) => void;
  onUpdateTag?: (tagId: string, label: string, color: string) => void;
  onDeleteTag: (tagId: string) => void;
  onResetTagFilters: () => void;
  onSyncTags: () => void;
  appliedDateRange: DateRangeFilter;
  onApplyDateRange: (range: DateRangeFilter) => void;
  selectedPriorities: PriorityFilterOption[];
  onTogglePriority: (priority: PriorityFilterOption) => void;
  onSetPriorities?: (priorities: PriorityFilterOption[]) => void;
  onResetAllFilters: () => void;
  onOpenSellerConfig: () => void;
  onToggleListCompact?: () => void;
  isCompactHeader?: boolean;
  canManageGlobalTags?: boolean;
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const WEEKDAYS_ES = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const PRIORITY_ITEMS: Array<{ id: PriorityFilterOption; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'no_leidos', label: 'No leídos' },
  { id: 'pausados', label: 'Pausados' },
  { id: 'vendedor_activo', label: 'Vendedor activo' },
  { id: 'frios', label: 'Fríos' },
  { id: 'tibios', label: 'Tibios' },
  { id: 'calientes', label: 'Calientes' },
];

type MobileDatePresetId =
  | 'hoy'
  | 'ayer'
  | 'ultimos_7'
  | 'ultimos_30'
  | 'este_mes'
  | 'personalizado';

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysIso(baseDate: Date, deltaDays: number): string {
  const copy = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + deltaDays);
  return toIsoDate(copy);
}

function buildCalendarCells(year: number, month: number): Array<{
  dateIso: string;
  day: number;
  inCurrentMonth: boolean;
}> {
  const firstOfMonth = new Date(year, month, 1);
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const startCellDate = new Date(year, month, 1 - startOffset);

  const cells: Array<{ dateIso: string; day: number; inCurrentMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      startCellDate.getFullYear(),
      startCellDate.getMonth(),
      startCellDate.getDate() + i
    );
    cells.push({
      dateIso: toIsoDate(cellDate),
      day: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === month,
    });
  }
  return cells;
}

export const InboxFiltersBar: React.FC<InboxFiltersBarProps> = ({
  totalCount,
  selectedChannel,
  onSelectChannel,
  searchQuery,
  onSearchChange,
  inboxFilter = 'all',
  onInboxFilterChange,
  unattendedCount = 0,
  tags,
  selectedTagIds,
  onToggleTagFilter,
  onCreateTag,
  onUpdateTag,
  onDeleteTag,
  onResetTagFilters,
  onSyncTags,
  appliedDateRange,
  onApplyDateRange,
  selectedPriorities,
  onTogglePriority,
  onSetPriorities,
  onResetAllFilters,
  onOpenSellerConfig,
  onToggleListCompact,
  canManageGlobalTags = true,
}) => {
  const [openPopover, setOpenPopover] = useState<'tags' | 'calendar' | 'filters' | null>(null);
  const [mobileSheet, setMobileSheet] = useState<'filters' | 'tags' | null>(null);

  const [tagSearch, setTagSearch] = useState('');
  const [tagEditorMode, setTagEditorMode] = useState<'create' | 'edit' | null>(null);
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [tagNameInput, setTagNameInput] = useState('');
  const [tagColorInput, setTagColorInput] = useState<string>(TAG_COLOR_SWATCHES[0].hex);
  const [syncSpinning, setSyncSpinning] = useState(false);
  const [showSyncTooltip, setShowSyncTooltip] = useState(false);

  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => toIsoDate(today), [today]);
  const twoYearsAgoIso = useMemo(() => {
    const d = new Date(today.getFullYear() - 2, today.getMonth(), today.getDate());
    return toIsoDate(d);
  }, [today]);

  const [calendarYear, setCalendarYear] = useState(() => today.getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(() => today.getMonth());
  const [draftDateRange, setDraftDateRange] = useState<DateRangeFilter>(appliedDateRange);

  const [mobileDraftPriorities, setMobileDraftPriorities] =
    useState<PriorityFilterOption[]>(selectedPriorities);
  const [mobileDraftPreset, setMobileDraftPreset] = useState<MobileDatePresetId | null>(null);
  const [showMobileCustomCalendar, setShowMobileCustomCalendar] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  const calendarCells = useMemo(
    () => buildCalendarCells(calendarYear, calendarMonth),
    [calendarYear, calendarMonth]
  );

  const minYearMonth = (today.getFullYear() - 2) * 12 + today.getMonth();
  const maxYearMonth = today.getFullYear() * 12 + today.getMonth();
  const currentYearMonth = calendarYear * 12 + calendarMonth;

  const handlePrevMonth = () => {
    if (currentYearMonth <= minYearMonth) return;
    if (calendarMonth === 0) {
      setCalendarYear((y) => y - 1);
      setCalendarMonth(11);
    } else {
      setCalendarMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentYearMonth >= maxYearMonth) return;
    if (calendarMonth === 11) {
      setCalendarYear((y) => y + 1);
      setCalendarMonth(0);
    } else {
      setCalendarMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (dateIso: string) => {
    if (dateIso > todayIso || dateIso < twoYearsAgoIso) return;
    if (!draftDateRange.start || (draftDateRange.start && draftDateRange.end)) {
      setDraftDateRange({ start: dateIso, end: null });
      return;
    }
    if (dateIso < draftDateRange.start) {
      setDraftDateRange({ start: dateIso, end: draftDateRange.start });
    } else {
      setDraftDateRange({ start: draftDateRange.start, end: dateIso });
    }
  };

  const filteredTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) return tags;
    return tags.filter((t) => t.label.toLowerCase().includes(q));
  }, [tags, tagSearch]);

  const hasDateFilter = Boolean(appliedDateRange.start);
  const hasTagFilter = selectedTagIds.length > 0;
  const hasPriorityFilter =
    selectedPriorities.length > 0 &&
    !(selectedPriorities.length === 1 && selectedPriorities[0] === 'todos');

  const datePillLabel = useMemo(() => {
    if (!appliedDateRange.start) return 'Calendario';
    const fmt = (iso: string) => {
      const [, m, d] = iso.split('-');
      return `${d}/${m}`;
    };
    if (appliedDateRange.end && appliedDateRange.end !== appliedDateRange.start) {
      return `${fmt(appliedDateRange.start)}-${fmt(appliedDateRange.end)}`;
    }
    return fmt(appliedDateRange.start);
  }, [appliedDateRange]);

  const openCreateTagView = () => {
    if (!canManageGlobalTags) return;
    setTagEditorMode('create');
    setEditingTagId(null);
    setTagNameInput('');
    setTagColorInput(TAG_COLOR_SWATCHES[0].hex);
  };

  const openEditTagView = (tag: InboxTagItem) => {
    if (!canManageGlobalTags) return;
    const matched = TAG_COLOR_SWATCHES.find(
      (s) => s.hex.toLowerCase() === String(tag.color || '').trim().toLowerCase()
    );
    setTagEditorMode('edit');
    setEditingTagId(tag.id);
    setTagNameInput(tag.label);
    setTagColorInput(matched ? matched.hex : TAG_COLOR_SWATCHES[2].hex);
  };

  const handleSubmitTagForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageGlobalTags) return;
    const clean = tagNameInput.trim();
    if (!clean) return;
    if (tagEditorMode === 'edit' && editingTagId) {
      onUpdateTag?.(editingTagId, clean, tagColorInput);
    } else {
      onCreateTag(clean, tagColorInput);
    }
    setTagEditorMode(null);
    setEditingTagId(null);
    setTagNameInput('');
  };

  const detectDatePreset = (range: DateRangeFilter): MobileDatePresetId | null => {
    if (!range.start) return null;
    const end = range.end || range.start;
    const yesterday = addDaysIso(today, -1);
    const last7 = addDaysIso(today, -6);
    const last30 = addDaysIso(today, -29);
    const firstOfMonth = toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1));
    if (range.start === todayIso && end === todayIso) return 'hoy';
    if (range.start === yesterday && end === yesterday) return 'ayer';
    if (range.start === last7 && end === todayIso) return 'ultimos_7';
    if (range.start === last30 && end === todayIso) return 'ultimos_30';
    if (range.start === firstOfMonth && end === todayIso) return 'este_mes';
    return 'personalizado';
  };

  const openMobileFiltersSheet = () => {
    setDraftDateRange(appliedDateRange);
    setMobileDraftPriorities(selectedPriorities);
    const detected = detectDatePreset(appliedDateRange);
    setMobileDraftPreset(detected);
    setShowMobileCustomCalendar(detected === 'personalizado');
    setMobileSheet('filters');
  };

  const openMobileTagsSheet = () => {
    setTagEditorMode(null);
    setEditingTagId(null);
    setMobileSheet('tags');
  };

  const handleSelectMobilePreset = (preset: MobileDatePresetId) => {
    if (preset === 'personalizado') {
      setMobileDraftPreset('personalizado');
      setShowMobileCustomCalendar((prev) => !prev);
      return;
    }
    setShowMobileCustomCalendar(false);
    if (mobileDraftPreset === preset) {
      setMobileDraftPreset(null);
      setDraftDateRange({ start: null, end: null });
      return;
    }
    setMobileDraftPreset(preset);
    if (preset === 'hoy') {
      setDraftDateRange({ start: todayIso, end: todayIso });
    } else if (preset === 'ayer') {
      const y = addDaysIso(today, -1);
      setDraftDateRange({ start: y, end: y });
    } else if (preset === 'ultimos_7') {
      setDraftDateRange({ start: addDaysIso(today, -6), end: todayIso });
    } else if (preset === 'ultimos_30') {
      setDraftDateRange({ start: addDaysIso(today, -29), end: todayIso });
    } else if (preset === 'este_mes') {
      const firstOfMonth = toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1));
      setDraftDateRange({ start: firstOfMonth, end: todayIso });
    }
  };

  const toggleMobileDraftPriority = (prio: PriorityFilterOption) => {
    if (prio === 'todos') {
      setMobileDraftPriorities(['todos']);
      return;
    }
    setMobileDraftPriorities((prev) => {
      const withoutAll = prev.filter((p) => p !== 'todos');
      const next = withoutAll.includes(prio)
        ? withoutAll.filter((p) => p !== prio)
        : [...withoutAll, prio];
      return next.length === 0 ? ['todos'] : next;
    });
  };

  const applyMobileFilters = () => {
    onApplyDateRange(draftDateRange);
    if (onSetPriorities) {
      onSetPriorities(mobileDraftPriorities);
    } else {
      mobileDraftPriorities.forEach((p) => {
        if (!selectedPriorities.includes(p)) onTogglePriority(p);
      });
    }
    setMobileSheet(null);
  };

  const resetMobileFilters = () => {
    setDraftDateRange({ start: null, end: null });
    setMobileDraftPreset(null);
    setShowMobileCustomCalendar(false);
    setMobileDraftPriorities(['todos']);
    onResetAllFilters();
    setMobileSheet(null);
  };

  const channelButtons: Array<{
    id: string;
    label: string;
    icon?: React.ReactNode;
    comingSoon?: boolean;
  }> = [
    { id: 'all', label: 'Todos' },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      icon: <IoLogoWhatsapp className="w-5 h-5 md:w-[1.0625rem] md:h-[1.0625rem] text-[#16a34a]" />,
    },
  ];

  // Reusable Etiquetas Panel Body (shared cleanly between Desktop Popover & Mobile Bottom Sheet)
  const renderTagsPanelContent = (isMobileVariant: boolean) => {
    if (canManageGlobalTags && tagEditorMode !== null) {
      const isEditing = tagEditorMode === 'edit';
      return (
        <form onSubmit={handleSubmitTagForm} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                setTagEditorMode(null);
                setEditingTagId(null);
                setTagNameInput('');
              }}
              aria-label="Volver a etiquetas"
              className="-ml-1"
            >
              <IoChevronBackOutline className="w-4 h-4" />
            </Button>
            <h4 className="text-sm font-bold text-slate-900 text-center flex-1">
              {isEditing ? 'Editar etiqueta' : 'Nueva etiqueta'}
            </h4>
            <span className="w-7" aria-hidden="true" />
          </div>

          <Input
            type="text"
            value={tagNameInput}
            onChange={(e) => setTagNameInput(e.target.value)}
            placeholder="Nombre de la etiqueta"
            autoFocus
            maxLength={60}
            className={isMobileVariant ? 'h-11 text-base' : 'h-8 text-xs'}
          />

          {/* 8 circular pastel color swatches */}
          <div className="flex items-center justify-between gap-1.5 py-1">
            {TAG_COLOR_SWATCHES.map((swatch) => {
              const selected = tagColorInput.toLowerCase() === swatch.hex;
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() => setTagColorInput(swatch.hex)}
                  aria-label={`Color ${swatch.label}`}
                  aria-pressed={selected}
                  className={`${
                    isMobileVariant ? 'w-9 h-9 relative before:content-[""] before:absolute before:-inset-1' : 'w-6 h-6'
                  } rounded-full ${swatch.swatchClass} cursor-pointer transition-all shrink-0 ${
                    selected
                      ? 'ring-2 ring-[#164e43] ring-offset-2 scale-105'
                      : 'hover:scale-105 border border-black/5'
                  }`}
                />
              );
            })}
          </div>

          <Button
            type="submit"
            disabled={!tagNameInput.trim()}
            size={isMobileVariant ? 'lg' : 'sm'}
            className="w-full"
          >
            {isEditing ? 'Guardar cambios' : 'Agregar etiqueta'}
          </Button>
        </form>
      );
    }

    return (
      <>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className={`${isMobileVariant ? 'text-base' : 'text-sm'} font-bold text-slate-900`}>
            Etiquetas
          </h3>
          <div className="flex items-center gap-1.5 relative">
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size={isMobileVariant ? 'icon' : 'icon-xs'}
                onMouseEnter={() => setShowSyncTooltip(true)}
                onMouseLeave={() => setShowSyncTooltip(false)}
                onFocus={() => setShowSyncTooltip(true)}
                onBlur={() => setShowSyncTooltip(false)}
                onClick={() => {
                  setSyncSpinning(true);
                  onSyncTags();
                  window.setTimeout(() => setSyncSpinning(false), 600);
                }}
                aria-label="Sincronizar etiquetas"
                className="text-slate-600 hover:text-[#164e43] hover:bg-[#ecfdf5]"
              >
                <IoRefreshOutline className={`w-4 h-4 ${syncSpinning ? 'animate-spin' : ''}`} />
              </Button>
              {showSyncTooltip && !isMobileVariant && (
                <span className="absolute right-0 top-full mt-1.5 z-20 px-2.5 py-1 rounded-lg bg-white border border-slate-200 shadow-md text-[0.6875rem] font-medium text-slate-700 whitespace-nowrap pointer-events-none">
                  Sincronizar etiquetas
                </span>
              )}
            </div>

            {canManageGlobalTags && (
              <Button
                type="button"
                size={isMobileVariant ? 'icon' : 'icon-xs'}
                onClick={openCreateTagView}
                aria-label="Crear etiqueta"
                title="Nueva etiqueta"
              >
                <IoAddOutline className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="mb-3">
          <Input
            type="text"
            value={tagSearch}
            onChange={(e) => setTagSearch(e.target.value)}
            placeholder="Buscar etiqueta"
            className={isMobileVariant ? 'h-11 text-base' : 'h-8 text-xs'}
          />
        </div>

        <div
          className={`${
            isMobileVariant ? 'min-h-[7.5rem] max-h-[40dvh]' : 'min-h-[6.875rem] max-h-[13.125rem]'
          } overflow-y-auto mb-3`}
        >
          {filteredTags.length === 0 ? (
            <div className="py-4 text-sm md:text-[0.8125rem] text-slate-500">
              No hay etiquetas registradas
            </div>
          ) : (
            <div className="space-y-1">
              {filteredTags.map((tag) => {
                const checked = selectedTagIds.includes(tag.id);
                const badgeClass = resolveTagBadgeClass(tag.color);
                return (
                  <div
                    key={tag.id}
                    className={`flex items-center justify-between gap-2 px-1.5 ${
                      isMobileVariant ? 'py-2 min-h-11' : 'py-1.5'
                    } rounded-xl hover:bg-slate-50 transition-colors`}
                  >
                    <label className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => onToggleTagFilter(tag.id)}
                      />
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold truncate max-w-full ${badgeClass}`}
                      >
                        {tag.label}
                      </span>
                    </label>

                    {canManageGlobalTags && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size={isMobileVariant ? 'icon' : 'icon-xs'}
                          onClick={() => openEditTagView(tag)}
                          aria-label={`Editar etiqueta ${tag.label}`}
                          title="Editar etiqueta"
                          className="text-slate-500 hover:text-[#164e43] hover:bg-[#ecfdf5]"
                        >
                          <IoPencilOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size={isMobileVariant ? 'icon' : 'icon-xs'}
                          onClick={() => onDeleteTag(tag.id)}
                          aria-label={`Eliminar etiqueta ${tag.label}`}
                          title="Eliminar etiqueta"
                          className="text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <IoTrashOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size={isMobileVariant ? 'default' : 'sm'}
          onClick={() => {
            onResetTagFilters();
            setTagSearch('');
          }}
          className="w-full"
        >
          Reiniciar filtros
        </Button>
      </>
    );
  };

  return (
    <div ref={containerRef} className="px-3 pt-2.5 pb-2 border-b border-slate-100 bg-white md:rounded-tl-2xl relative z-20 shrink-0">
      {/* =====================================================================
          MOBILE INBOX HEADER (< md)
         ===================================================================== */}
      <div className="md:hidden space-y-2">
        {/* Fila 1: Conversaciones + badge verde + botón engranaje circular */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[1.25rem] font-bold text-slate-900 tracking-tight truncate">
              Conversaciones
            </h2>
            <Badge variant="primary" appearance="solid" size="md" className="tabular-nums shrink-0">
              {totalCount}
            </Badge>
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onOpenSellerConfig}
            title="Configuración del vendedor"
            aria-label="Configuración del vendedor"
            className="w-11 h-11 rounded-full hover:bg-[#f0fdf4] hover:border-emerald-300 text-slate-700 hover:text-[#164e43] shrink-0"
          >
            <IoSettingsOutline className="w-5 h-5" />
          </Button>
        </div>

        {/* Fila 2: Buscador pill + 2 botones circulares (Filtros y Etiquetas) */}
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 flex items-center min-w-0">
            <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none z-10" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar conversaciones..."
              className="w-full h-11 pl-9 pr-9 rounded-full bg-slate-100/80 focus-visible:bg-white text-base"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-1 w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openMobileFiltersSheet}
            aria-label="Filtros"
            title="Filtros"
            className={`relative w-11 h-11 rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer select-none active:scale-[0.98] shrink-0 ${
              hasDateFilter || hasPriorityFilter
                ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43]'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <IoFunnelOutline className="w-5 h-5" />
            {(hasDateFilter || hasPriorityFilter) && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#164e43]" />
            )}
          </button>

          <button
            type="button"
            onClick={openMobileTagsSheet}
            aria-label="Etiquetas"
            title="Etiquetas"
            className={`relative w-11 h-11 rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer select-none active:scale-[0.98] shrink-0 ${
              hasTagFilter
                ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43]'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <IoPricetagOutline className="w-5 h-5" />
            {hasTagFilter && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#164e43]" />
            )}
          </button>
        </div>

        {/* Fila 3: Chips horizontales Todas | Ventas | No atendidas */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <Button
            type="button"
            size="sm"
            variant={inboxFilter === 'all' ? 'default' : 'outline'}
            onClick={() => onInboxFilterChange?.('all')}
            className="h-11 px-4 rounded-full shrink-0"
          >
            Todas
          </Button>
          <Button
            type="button"
            size="sm"
            variant={inboxFilter === 'sales' ? 'default' : 'outline'}
            onClick={() => onInboxFilterChange?.(inboxFilter === 'sales' ? 'all' : 'sales')}
            className="h-11 px-4 rounded-full shrink-0"
          >
            Ventas
          </Button>
          <Button
            type="button"
            size="sm"
            variant={inboxFilter === 'unattended' ? 'default' : 'outline'}
            onClick={() => onInboxFilterChange?.(inboxFilter === 'unattended' ? 'all' : 'unattended')}
            className="h-11 px-4 rounded-full shrink-0 gap-1.5"
          >
            <span>No atendidas</span>
            {(unattendedCount ?? 0) > 0 && (
              <span
                className={`min-w-5 h-5 px-1.5 rounded-full text-xs font-bold inline-flex items-center justify-center tabular-nums ${
                  inboxFilter === 'unattended'
                    ? 'bg-white/20 text-white'
                    : 'bg-rose-700 text-white'
                }`}
              >
                {unattendedCount}
              </span>
            )}
          </Button>
        </div>

        {/* Fila 4: Selector de canales */}
        <Tabs
          value={selectedChannel}
          onValueChange={(val) => {
            if (val === 'all' || val === 'whatsapp') {
              onSelectChannel(val as InboxChannelId);
            }
          }}
        >
          <TabsList
            aria-label="Canales de conversación"
            className="w-full h-auto p-1 rounded-2xl bg-slate-100/90 flex items-center justify-between gap-0.5"
          >
            {channelButtons.map((ch) => (
              <TabsTrigger
                key={ch.id}
                value={ch.id}
                title={ch.comingSoon ? `${ch.label} · Pronto` : ch.label}
                onClick={(e) => {
                  if (ch.comingSoon) {
                    e.preventDefault();
                    notifyAction(`"${ch.label}" estará disponible pronto`, 'pronto');
                  }
                }}
                className={`h-11 flex flex-col items-center justify-center rounded-xl transition-all cursor-pointer shadow-none data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs data-[state=active]:ring-1 data-[state=active]:ring-slate-200/70 ${
                  ch.id === 'all' ? 'px-3.5 text-sm font-semibold flex-none' : 'flex-1 min-w-0 px-0.5'
                } ${
                  ch.comingSoon
                    ? 'text-slate-400 hover:bg-white/50'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
                }`}
              >
                {ch.icon ? ch.icon : <span>{ch.label}</span>}
                {ch.comingSoon && (
                  <span className="text-xs font-semibold leading-none text-slate-400 mt-0.5">
                    Pronto
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* =====================================================================
          DESKTOP / LAPTOP INBOX HEADER (>= md)
         ===================================================================== */}
      <div className="hidden md:block">
        {/* Cabecera superior izquierda */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onToggleListCompact}
              title="Panel de conversaciones"
              aria-label="Panel de conversaciones"
              className="-ml-1 text-slate-500 hover:text-slate-800 shrink-0"
            >
              <svg viewBox="0 0 24 24" className="w-[1.0625rem] h-[1.0625rem]" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <line x1="9" y1="4" x2="9" y2="20" />
              </svg>
            </Button>
            <h2 className="text-[1.0625rem] font-bold text-slate-900 tracking-tight truncate">
              Conversaciones
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Badge variant="primary" appearance="solid" size="md" className="tabular-nums">
              {totalCount}
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              onClick={onOpenSellerConfig}
              title="Configuración del vendedor"
              aria-label="Configuración del vendedor"
              className="rounded-full hover:bg-[#f0fdf4] hover:border-emerald-300 text-slate-700 hover:text-[#164e43]"
            >
              <IoSettingsOutline className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Selector de canales */}
        <Tabs
          value={selectedChannel}
          onValueChange={(val) => {
            if (val === 'all' || val === 'whatsapp') {
              onSelectChannel(val as InboxChannelId);
            }
          }}
          className="mb-2.5"
        >
          <TabsList
            aria-label="Canales de conversación"
            className="w-full h-auto p-1 rounded-xl bg-slate-100/90 flex items-center justify-between gap-0.5"
          >
            {channelButtons.map((ch) => (
              <TabsTrigger
                key={ch.id}
                value={ch.id}
                title={ch.comingSoon ? `${ch.label} · Pronto` : ch.label}
                onClick={(e) => {
                  if (ch.comingSoon) {
                    e.preventDefault();
                    notifyAction(`"${ch.label}" estará disponible pronto`, 'pronto');
                  }
                }}
                className={`h-8 flex flex-col items-center justify-center rounded-lg transition-all cursor-pointer shadow-none data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs data-[state=active]:ring-1 data-[state=active]:ring-slate-200/70 ${
                  ch.id === 'all' ? 'px-2.5 text-[0.71875rem] font-semibold flex-none' : 'flex-1 min-w-0 px-0.5'
                } ${
                  ch.comingSoon
                    ? 'text-slate-400 hover:bg-white/50'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
                }`}
              >
                {ch.icon ? ch.icon : <span>{ch.label}</span>}
                {ch.comingSoon && (
                  <span className="text-[0.625rem] font-semibold leading-none text-slate-400 mt-0.5">
                    Pronto
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {/* Fila de 3 botones de filtro + Popovers */}
        <div className="grid grid-cols-3 gap-1.5 mb-2.5 relative">
          {/* POPOVER: ETIQUETAS (Desktop) */}
          <Popover
            open={openPopover === 'tags'}
            onOpenChange={(open) => {
              if (open) {
                setTagEditorMode(null);
                setEditingTagId(null);
              }
              setOpenPopover(open ? 'tags' : null);
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                className={`h-8 px-2 rounded-xl border text-[0.71875rem] font-medium inline-flex items-center justify-between gap-1 transition-colors cursor-pointer min-w-0 ${
                  openPopover === 'tags' || hasTagFilter
                    ? 'bg-[#ecfdf5] border-emerald-300 text-[#164e43] font-semibold'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-1 min-w-0">
                  <IoPricetagOutline className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    Etiquetas{hasTagFilter ? ` (${selectedTagIds.length})` : ''}
                  </span>
                </span>
                <IoChevronDownOutline className="w-3 h-3 shrink-0 opacity-75" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[18.25rem] sm:w-[18.75rem] p-3.5">
              {renderTagsPanelContent(false)}
            </PopoverContent>
          </Popover>

          {/* POPOVER: SELECCIONAR FECHAS (Calendario Desktop) */}
          <Popover
            open={openPopover === 'calendar'}
            onOpenChange={(open) => {
              if (open) setDraftDateRange(appliedDateRange);
              setOpenPopover(open ? 'calendar' : null);
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                className={`h-8 px-2 rounded-xl border text-[0.71875rem] font-medium inline-flex items-center justify-between gap-1 transition-colors cursor-pointer min-w-0 ${
                  openPopover === 'calendar' || hasDateFilter
                    ? 'bg-[#ecfdf5] border-emerald-300 text-[#164e43] font-semibold'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-1 min-w-0">
                  <IoCalendarOutline className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{datePillLabel}</span>
                </span>
                <IoChevronDownOutline className="w-3 h-3 shrink-0 opacity-75" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[17.75rem] sm:w-[18.25rem] p-3">
              <h3 className="text-sm font-bold text-slate-900">Seleccionar fechas</h3>
              <p className="text-[0.6875rem] text-slate-500 mt-0.5 mb-3">
                Puedes seleccionar desde hace 2 años hasta hoy
              </p>

              {/* Navegación mes / año */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={handlePrevMonth}
                  disabled={currentYearMonth <= minYearMonth}
                  aria-label="Mes anterior"
                >
                  <IoChevronBackOutline className="w-4 h-4" />
                </Button>
                <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                  {MONTH_NAMES_ES[calendarMonth]} {calendarYear}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={handleNextMonth}
                  disabled={currentYearMonth >= maxYearMonth}
                  aria-label="Mes siguiente"
                >
                  <IoChevronForwardOutline className="w-4 h-4" />
                </Button>
              </div>

              {/* Cabecera días de la semana */}
              <div className="grid grid-cols-7 gap-1 text-center mb-1">
                {WEEKDAYS_ES.map((wd) => (
                  <span key={wd} className="text-[0.6875rem] font-bold text-slate-700 py-1">
                    {wd}
                  </span>
                ))}
              </div>

              {/* Grilla de días */}
              <div className="grid grid-cols-7 gap-y-1 text-center mb-3">
                {calendarCells.map((cell) => {
                  const isDisabled = cell.dateIso > todayIso || cell.dateIso < twoYearsAgoIso;
                  const isStart = draftDateRange.start === cell.dateIso;
                  const isEnd = draftDateRange.end === cell.dateIso;
                  const isSelectedEdge = isStart || isEnd;
                  const isInRange =
                    Boolean(draftDateRange.start && draftDateRange.end) &&
                    cell.dateIso > draftDateRange.start! &&
                    cell.dateIso < draftDateRange.end!;
                  const isToday = cell.dateIso === todayIso;

                  return (
                    <button
                      key={cell.dateIso}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => handleSelectDay(cell.dateIso)}
                      className={`h-8 w-8 mx-auto rounded-full text-xs tabular-nums flex items-center justify-center transition-colors ${
                        isDisabled
                          ? 'text-slate-300 cursor-not-allowed'
                          : isSelectedEdge
                            ? 'bg-[#164e43] text-white font-semibold cursor-pointer'
                            : isInRange
                              ? 'bg-[#ecfdf5] text-[#164e43] font-medium cursor-pointer'
                              : isToday
                                ? 'border border-[#164e43] text-[#164e43] font-semibold hover:bg-[#ecfdf5] cursor-pointer'
                                : cell.inCurrentMonth
                                  ? 'text-slate-800 hover:bg-slate-100 cursor-pointer'
                                  : 'text-slate-400 hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              {/* Leyenda en verde */}
              <div className="flex items-center gap-4 text-[0.6875rem] text-slate-600 mb-3.5 px-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#164e43] inline-block" />
                  <span>Seleccionado</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#d1fae5] border border-emerald-300 inline-block" />
                  <span>Rango</span>
                </span>
              </div>

              <div className="space-y-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    onApplyDateRange(draftDateRange);
                    setOpenPopover(null);
                  }}
                  className="w-full"
                >
                  Aplicar
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const empty = { start: null, end: null };
                    setDraftDateRange(empty);
                    onApplyDateRange(empty);
                    setOpenPopover(null);
                  }}
                  className="w-full"
                >
                  Reiniciar
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          {/* POPOVER: FILTROS (Desktop) */}
          <Popover
            open={openPopover === 'filters'}
            onOpenChange={(open) => setOpenPopover(open ? 'filters' : null)}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                className={`h-8 px-2 rounded-xl border text-[0.71875rem] font-medium inline-flex items-center justify-between gap-1 transition-colors cursor-pointer min-w-0 ${
                  openPopover === 'filters' || hasPriorityFilter
                    ? 'bg-[#ecfdf5] border-emerald-300 text-[#164e43] font-semibold'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-1 min-w-0">
                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 6h16M7 12h10M10 18h4" strokeLinecap="round" />
                  </svg>
                  <span className="truncate">Filtros</span>
                </span>
                <IoChevronDownOutline className="w-3 h-3 shrink-0 opacity-75" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[17.8125rem] sm:w-[18.75rem] p-3">
              <h3 className="text-xs font-bold text-slate-900 mb-2">Prioridad</h3>

              <div className="space-y-2 mb-3">
                {PRIORITY_ITEMS.map((item) => {
                  const isChecked =
                    item.id === 'todos'
                      ? selectedPriorities.length === 0 || selectedPriorities.includes('todos')
                      : selectedPriorities.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className="w-full flex items-center gap-2.5 text-left group cursor-pointer"
                    >
                      <Checkbox
                        checked={isChecked}
                        onCheckedChange={() => onTogglePriority(item.id)}
                      />
                      <span className="text-[0.8125rem] text-slate-800 font-medium">
                        {item.label}
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onResetAllFilters();
                    setOpenPopover(null);
                  }}
                >
                  Reiniciar filtros
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Buscador */}
        <div className="relative flex items-center">
          <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none z-10" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar conversaciones..."
            className="pl-9 pr-8 text-[0.8125rem]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <IoCloseOutline className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* =====================================================================
          MOBILE BOTTOM SHEET: FILTROS
         ===================================================================== */}
      <Sheet
        open={mobileSheet === 'filters'}
        onOpenChange={(open) => {
          if (!open) setMobileSheet(null);
        }}
      >
        <SheetContent
          side="bottom"
          className="md:hidden max-h-[94dvh] p-0 gap-0 flex flex-col overflow-hidden"
        >
          <div className="w-9 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

          <div className="px-4 py-2.5 pr-12 flex items-center gap-3 shrink-0">
            <SheetTitle className="text-base font-bold text-slate-900">
              Filtros
            </SheetTitle>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 space-y-3.5">
            {/* Calendario */}
            <section>
              <h4 className="text-xs font-bold text-slate-500 mb-2">Calendario</h4>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'hoy', label: 'Hoy' },
                    { id: 'ayer', label: 'Ayer' },
                    { id: 'ultimos_7', label: 'Últimos 7 días' },
                    { id: 'ultimos_30', label: 'Últimos 30 días' },
                    { id: 'este_mes', label: 'Este mes' },
                    { id: 'personalizado', label: 'Personalizado' },
                  ] as Array<{ id: MobileDatePresetId; label: string }>
                ).map((preset) => {
                  const active = mobileDraftPreset === preset.id;
                  return (
                    <Button
                      key={preset.id}
                      type="button"
                      variant={active ? 'soft' : 'outline'}
                      onClick={() => handleSelectMobilePreset(preset.id)}
                      className={`min-h-11 text-sm ${
                        active ? 'border-[#164e43]' : ''
                      }`}
                    >
                      {preset.label}
                    </Button>
                  );
                })}
              </div>

              {showMobileCustomCalendar && (
                <Card className="mt-3 p-3.5 shadow-none">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={handlePrevMonth}
                      disabled={currentYearMonth <= minYearMonth}
                      aria-label="Mes anterior"
                    >
                      <IoChevronBackOutline className="w-4 h-4" />
                    </Button>
                    <span className="text-sm font-bold text-slate-900 tabular-nums">
                      {MONTH_NAMES_ES[calendarMonth]} {calendarYear}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={handleNextMonth}
                      disabled={currentYearMonth >= maxYearMonth}
                      aria-label="Mes siguiente"
                    >
                      <IoChevronForwardOutline className="w-4 h-4" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center mb-1">
                    {WEEKDAYS_ES.map((wd) => (
                      <span key={wd} className="text-xs font-bold text-slate-600 py-1">
                        {wd}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-y-1 text-center mb-2">
                    {calendarCells.map((cell) => {
                      const isDisabled = cell.dateIso > todayIso || cell.dateIso < twoYearsAgoIso;
                      const isStart = draftDateRange.start === cell.dateIso;
                      const isEnd = draftDateRange.end === cell.dateIso;
                      const isSelectedEdge = isStart || isEnd;
                      const isInRange =
                        Boolean(draftDateRange.start && draftDateRange.end) &&
                        cell.dateIso > draftDateRange.start! &&
                        cell.dateIso < draftDateRange.end!;
                      const isToday = cell.dateIso === todayIso;

                      return (
                        <button
                          key={cell.dateIso}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => {
                            setMobileDraftPreset('personalizado');
                            handleSelectDay(cell.dateIso);
                          }}
                          className={`h-11 w-11 mx-auto rounded-full text-xs tabular-nums flex items-center justify-center transition-colors ${
                            isDisabled
                              ? 'text-slate-300 cursor-not-allowed'
                              : isSelectedEdge
                                ? 'bg-[#164e43] text-white font-semibold cursor-pointer'
                                : isInRange
                                  ? 'bg-[#ecfdf5] text-[#164e43] font-medium cursor-pointer'
                                  : isToday
                                    ? 'border border-[#164e43] text-[#164e43] font-semibold cursor-pointer'
                                    : cell.inCurrentMonth
                                      ? 'text-slate-800 hover:bg-slate-100 cursor-pointer'
                                      : 'text-slate-400 hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          {cell.day}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-4 text-xs text-slate-600 pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#164e43] inline-block" />
                      <span>Seleccionado</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#d1fae5] border border-emerald-300 inline-block" />
                      <span>Rango</span>
                    </span>
                  </div>
                </Card>
              )}
            </section>

            {/* Prioridad */}
            <section>
              <h4 className="text-xs font-bold text-slate-500 mb-2.5">Prioridad</h4>
              <Card className="divide-y divide-slate-100 overflow-hidden shadow-none">
                {PRIORITY_ITEMS.map((item) => {
                  const isChecked =
                    item.id === 'todos'
                      ? mobileDraftPriorities.length === 0 || mobileDraftPriorities.includes('todos')
                      : mobileDraftPriorities.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className="w-full min-h-12 px-3.5 flex items-center gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Checkbox
                        checked={isChecked}
                        onCheckedChange={() => toggleMobileDraftPriority(item.id)}
                        className="size-5 rounded-md"
                      />
                      <span className="text-sm font-medium text-slate-800">{item.label}</span>
                    </label>
                  );
                })}
              </Card>
            </section>
          </div>

          <div className="px-4 py-2.5 border-t border-slate-100 bg-white grid grid-cols-2 gap-2.5 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={resetMobileFilters}
              className="h-12"
            >
              Reiniciar filtros
            </Button>
            <Button
              type="button"
              size="lg"
              onClick={applyMobileFilters}
              className="h-12"
            >
              Aplicar
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* =====================================================================
          MOBILE BOTTOM SHEET: ETIQUETAS
         ===================================================================== */}
      <Sheet
        open={mobileSheet === 'tags'}
        onOpenChange={(open) => {
          if (!open) setMobileSheet(null);
        }}
      >
        <SheetContent
          side="bottom"
          className="md:hidden min-h-[70dvh] max-h-[90dvh] p-0 gap-0 flex flex-col overflow-hidden pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <div className="w-9 h-1 rounded-full bg-slate-200 mx-auto mt-2 shrink-0" />

          <div className="px-3.5 pt-2 pb-2.5 flex items-center justify-center shrink-0">
            <SheetTitle className="text-base font-bold text-slate-900">
              Etiquetas
            </SheetTitle>
          </div>

          <div className="px-3.5 flex-1 overflow-y-auto">
            <Card className="p-3 shadow-none">
              {renderTagsPanelContent(true)}
            </Card>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};
