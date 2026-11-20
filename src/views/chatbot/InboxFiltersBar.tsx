import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IoAddOutline,
  IoCalendarOutline,
  IoChatbubbleEllipsesOutline,
  IoCheckmarkSharp,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoFunnelOutline,
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoWhatsapp,
  IoPaperPlaneOutline,
  IoPencilOutline,
  IoPricetagOutline,
  IoRefreshOutline,
  IoSearchOutline,
  IoSettingsOutline,
  IoTrashOutline,
  MenuMessengerIcon,
} from '../../components/Icons';
import { AnchoredPopover } from '../../components/AnchoredPopover';
import { notifyAction } from '../../components/ActionToast';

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
  adSources?: string[];
  selectedAdSource?: string | null;
  onSelectAdSource?: (adSource: string | null) => void;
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
  onOpenSalesPronto,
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
  adSources = [],
  selectedAdSource = null,
  onSelectAdSource,
}) => {
  const [openPopover, setOpenPopover] = useState<'tags' | 'calendar' | 'filters' | null>(null);
  const [popoverAnchorEl, setPopoverAnchorEl] = useState<HTMLElement | null>(null);
  const [mobileSheet, setMobileSheet] = useState<'filters' | 'tags' | null>(null);

  // Shared tag search & editor state (for both Desktop popover and Mobile bottom sheet)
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

  // Mobile filters sheet staged drafts (committed on "Aplicar")
  const [mobileDraftPriorities, setMobileDraftPriorities] =
    useState<PriorityFilterOption[]>(selectedPriorities);
  const [mobileDraftAdSource, setMobileDraftAdSource] = useState<string | null>(selectedAdSource);
  const [mobileDraftPreset, setMobileDraftPreset] = useState<MobileDatePresetId | null>(null);
  const [showMobileCustomCalendar, setShowMobileCustomCalendar] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftDateRange(appliedDateRange);
  }, [appliedDateRange]);

  useEffect(() => {
    if (!mobileSheet) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSheet(null);
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
    };
  }, [mobileSheet]);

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
    Boolean(selectedAdSource) ||
    (selectedPriorities.length > 0 &&
      !(selectedPriorities.length === 1 && selectedPriorities[0] === 'todos'));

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
    setTagEditorMode('create');
    setEditingTagId(null);
    setTagNameInput('');
    setTagColorInput(TAG_COLOR_SWATCHES[0].hex);
  };

  const openEditTagView = (tag: InboxTagItem) => {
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
    setMobileDraftAdSource(selectedAdSource);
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
    onSelectAdSource?.(mobileDraftAdSource);
    setMobileSheet(null);
  };

  const resetMobileFilters = () => {
    setDraftDateRange({ start: null, end: null });
    setMobileDraftPreset(null);
    setShowMobileCustomCalendar(false);
    setMobileDraftPriorities(['todos']);
    setMobileDraftAdSource(null);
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
      icon: <IoLogoWhatsapp className="w-[17px] h-[17px] text-[#16a34a]" />,
    },
    {
      id: 'instagram',
      label: 'Instagram',
      icon: <IoLogoInstagram className="w-[15px] h-[15px] text-[#e1306c]/75" />,
      comingSoon: true,
    },
    {
      id: 'messenger',
      label: 'Messenger',
      icon: <MenuMessengerIcon className="w-[15px] h-[15px] text-[#0084ff]/75" />,
      comingSoon: true,
    },
    {
      id: 'tiktok',
      label: 'TikTok',
      icon: <IoLogoTiktok className="w-[14px] h-[14px] text-slate-700/75" />,
      comingSoon: true,
    },
    {
      id: 'telegram',
      label: 'Telegram',
      icon: <IoPaperPlaneOutline className="w-[14px] h-[14px] text-[#0ea5e9]/75" />,
      comingSoon: true,
    },
    {
      id: 'webchat',
      label: 'Chat web',
      icon: <IoChatbubbleEllipsesOutline className="w-[15px] h-[15px] text-[#10b981]/75" />,
      comingSoon: true,
    },
  ];

  // Reusable Etiquetas Panel Body (shared cleanly between Desktop Popover & Mobile Bottom Sheet)
  const renderTagsPanelContent = (isMobileVariant: boolean) => {
    if (tagEditorMode !== null) {
      const isEditing = tagEditorMode === 'edit';
      return (
        <form onSubmit={handleSubmitTagForm} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setTagEditorMode(null);
                setEditingTagId(null);
                setTagNameInput('');
              }}
              aria-label="Volver a etiquetas"
              className="w-8 h-8 -ml-1 rounded-lg text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <IoChevronBackOutline className="w-4 h-4" />
            </button>
            <h4 className="text-sm font-bold text-slate-900 text-center flex-1">
              {isEditing ? 'Editar etiqueta' : 'Nueva etiqueta'}
            </h4>
            <span className="w-7" aria-hidden="true" />
          </div>

          <input
            type="text"
            value={tagNameInput}
            onChange={(e) => setTagNameInput(e.target.value)}
            placeholder="Nombre de la etiqueta"
            autoFocus
            maxLength={60}
            className={`w-full px-3.5 ${
              isMobileVariant ? 'py-2.5 text-sm' : 'py-2 text-xs'
            } rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43] transition-colors`}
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
                    isMobileVariant ? 'w-8 h-8' : 'w-6 h-6'
                  } rounded-full ${swatch.swatchClass} cursor-pointer transition-all shrink-0 ${
                    selected
                      ? 'ring-2 ring-[#164e43] ring-offset-2 scale-105'
                      : 'hover:scale-105 border border-black/5'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="submit"
            disabled={!tagNameInput.trim()}
            className={`w-full ${
              isMobileVariant ? 'py-3 text-sm' : 'py-2 text-xs'
            } rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold transition-colors cursor-pointer shadow-2xs`}
          >
            {isEditing ? 'Guardar cambios' : 'Agregar etiqueta'}
          </button>
        </form>
      );
    }

    return (
      <>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className={`${isMobileVariant ? 'text-[15px]' : 'text-sm'} font-bold text-slate-900`}>
            Etiquetas
          </h3>
          <div className="flex items-center gap-1.5 relative">
            <div className="relative">
              <button
                type="button"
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
                className={`${
                  isMobileVariant ? 'w-9 h-9' : 'w-7 h-7'
                } rounded-lg text-slate-600 hover:text-[#164e43] hover:bg-[#ecfdf5] inline-flex items-center justify-center transition-colors cursor-pointer`}
              >
                <IoRefreshOutline className={`w-4 h-4 ${syncSpinning ? 'animate-spin' : ''}`} />
              </button>
              {showSyncTooltip && !isMobileVariant && (
                <span className="absolute right-0 top-full mt-1.5 z-20 px-2.5 py-1 rounded-lg bg-white border border-slate-200 shadow-md text-[11px] font-medium text-slate-700 whitespace-nowrap pointer-events-none">
                  Sincronizar etiquetas
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={openCreateTagView}
              aria-label="Crear etiqueta"
              title="Nueva etiqueta"
              className={`${
                isMobileVariant ? 'w-9 h-9 rounded-xl' : 'w-7 h-7 rounded-lg'
              } bg-[#164e43] hover:bg-[#123e35] text-white inline-flex items-center justify-center transition-colors cursor-pointer shadow-2xs`}
            >
              <IoAddOutline className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mb-3">
          <input
            type="text"
            value={tagSearch}
            onChange={(e) => setTagSearch(e.target.value)}
            placeholder="Buscar etiqueta"
            className={`w-full px-3 ${
              isMobileVariant ? 'py-2.5 text-sm' : 'py-1.5 text-xs'
            } rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]`}
          />
        </div>

        <div
          className={`${
            isMobileVariant ? 'min-h-[120px] max-h-[40dvh]' : 'min-h-[110px] max-h-[210px]'
          } overflow-y-auto mb-3`}
        >
          {filteredTags.length === 0 ? (
            <div className="py-4 text-xs sm:text-[13px] text-slate-500">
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
                      isMobileVariant ? 'py-2' : 'py-1.5'
                    } rounded-xl hover:bg-slate-50 transition-colors`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTagFilter(tag.id)}
                      className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0 ${
                          checked
                            ? 'bg-[#164e43] border-[#164e43] text-white'
                            : 'bg-white border-emerald-700/35'
                        }`}
                      >
                        {checked && <IoCheckmarkSharp className="w-3 h-3" />}
                      </span>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold truncate max-w-full ${badgeClass}`}
                      >
                        {tag.label}
                      </span>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditTagView(tag)}
                        aria-label={`Editar etiqueta ${tag.label}`}
                        title="Editar etiqueta"
                        className={`${
                          isMobileVariant ? 'w-9 h-9' : 'w-7 h-7'
                        } rounded-lg text-slate-500 hover:text-[#164e43] hover:bg-[#ecfdf5] inline-flex items-center justify-center cursor-pointer transition-colors`}
                      >
                        <IoPencilOutline className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTag(tag.id)}
                        aria-label={`Eliminar etiqueta ${tag.label}`}
                        title="Eliminar etiqueta"
                        className={`${
                          isMobileVariant ? 'w-9 h-9' : 'w-7 h-7'
                        } rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer transition-colors`}
                      >
                        <IoTrashOutline className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            onResetTagFilters();
            setTagSearch('');
          }}
          className={`w-full ${
            isMobileVariant ? 'py-2.5 text-sm' : 'py-2 text-xs'
          } rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-800 transition-colors cursor-pointer`}
        >
          Reiniciar filtros
        </button>
      </>
    );
  };

  return (
    <div ref={containerRef} className="px-3.5 pt-3.5 pb-3 border-b border-slate-100 bg-white md:rounded-tl-2xl relative z-20 shrink-0">
      {/* =====================================================================
          MOBILE INBOX HEADER (< md) — Referencia móvil exacta en verde LIDINI
         ===================================================================== */}
      <div className="md:hidden space-y-3">
        {/* Fila 1: Conversaciones + badge verde + botón engranaje circular */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[20px] font-bold text-slate-900 tracking-tight truncate">
              Conversaciones
            </h2>
            <span className="min-w-[26px] h-6 px-2 rounded-full bg-[#164e43] text-white text-xs font-bold inline-flex items-center justify-center tabular-nums shrink-0">
              {totalCount}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenSellerConfig}
            title="Configuración del vendedor"
            aria-label="Configuración del vendedor"
            className="w-10 h-10 rounded-full border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-emerald-300 text-slate-700 hover:text-[#164e43] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <IoSettingsOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Fila 2: Buscador pill + 2 botones circulares (Filtros y Etiquetas) */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 flex items-center min-w-0">
            <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar conversaciones..."
              className="w-full h-11 pl-10 pr-8 rounded-full border border-slate-200/80 bg-slate-100/80 focus:bg-white text-sm text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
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
            className={`relative w-11 h-11 rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              hasDateFilter || hasPriorityFilter
                ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43]'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <IoFunnelOutline className="w-[18px] h-[18px]" />
            {(hasDateFilter || hasPriorityFilter) && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#164e43]" />
            )}
          </button>

          <button
            type="button"
            onClick={openMobileTagsSheet}
            aria-label="Etiquetas"
            title="Etiquetas"
            className={`relative w-11 h-11 rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              hasTagFilter
                ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43]'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <IoPricetagOutline className="w-[18px] h-[18px]" />
            {hasTagFilter && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#164e43]" />
            )}
          </button>
        </div>

        {/* Fila 3: Chips horizontales Todas | Ventas | No atendidas */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => onInboxFilterChange?.('all')}
            className={`h-9 px-4 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              inboxFilter === 'all'
                ? 'bg-[#164e43] text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Todas
          </button>
          <button
            type="button"
            onClick={() => onInboxFilterChange?.(inboxFilter === 'sales' ? 'all' : 'sales')}
            className={`h-9 px-4 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              inboxFilter === 'sales'
                ? 'bg-[#164e43] text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Ventas
          </button>
          <button
            type="button"
            onClick={() => onInboxFilterChange?.(inboxFilter === 'unattended' ? 'all' : 'unattended')}
            className={`h-9 px-4 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1.5 ${
              inboxFilter === 'unattended'
                ? 'bg-[#164e43] text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>No atendidas</span>
            {(unattendedCount ?? 0) > 0 && (
              <span
                className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold inline-flex items-center justify-center tabular-nums ${
                  inboxFilter === 'unattended'
                    ? 'bg-white/20 text-white'
                    : 'bg-rose-700 text-white'
                }`}
              >
                {unattendedCount}
              </span>
            )}
          </button>
        </div>

        {/* Fila 4: Selector de canales */}
        <div
          role="tablist"
          aria-label="Canales de conversación"
          className="p-1 rounded-2xl bg-slate-100/90 flex items-center justify-between gap-0.5"
        >
          {channelButtons.map((ch) => {
            const isActive = !ch.comingSoon && selectedChannel === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                title={ch.comingSoon ? `${ch.label} · Pronto` : ch.label}
                onClick={() => {
                  if (ch.comingSoon) {
                    notifyAction(`"${ch.label}" estará disponible pronto`, 'pronto');
                    return;
                  }
                  onSelectChannel(ch.id as InboxChannelId);
                }}
                className={`h-10 flex flex-col items-center justify-center rounded-xl transition-all cursor-pointer ${
                  ch.id === 'all' ? 'px-3 text-xs font-semibold' : 'flex-1 min-w-0 px-0.5'
                } ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/70'
                    : ch.comingSoon
                      ? 'text-slate-400 hover:bg-white/50'
                      : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
                }`}
              >
                {ch.icon ? ch.icon : <span>{ch.label}</span>}
                {ch.comingSoon && (
                  <span className="text-[8px] font-semibold leading-none text-slate-400 mt-0.5">
                    Pronto
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* =====================================================================
          DESKTOP / LAPTOP INBOX HEADER (>= md)
         ===================================================================== */}
      <div className="hidden md:block">
        {/* Cabecera superior izquierda: icono + Conversaciones + badge verde + engranaje */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onToggleListCompact}
              title="Panel de conversaciones"
              aria-label="Panel de conversaciones"
              className="p-1 -ml-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <svg viewBox="0 0 24 24" className="w-[17px] h-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <line x1="9" y1="4" x2="9" y2="20" />
              </svg>
            </button>
            <h2 className="text-[17px] font-bold text-slate-900 tracking-tight truncate">
              Conversaciones
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="min-w-[28px] h-6 px-2.5 rounded-full bg-[#164e43] text-white text-xs font-bold inline-flex items-center justify-center tabular-nums">
              {totalCount}
            </span>
            <button
              type="button"
              onClick={onOpenSellerConfig}
              title="Configuración del vendedor"
              aria-label="Configuración del vendedor"
              className="w-7 h-7 rounded-full border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-emerald-300 text-slate-700 hover:text-[#164e43] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <IoSettingsOutline className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Selector de canales */}
        <div
          role="tablist"
          aria-label="Canales de conversación"
          className="p-1 rounded-xl bg-slate-100/90 flex items-center justify-between gap-0.5 mb-2.5"
        >
          {channelButtons.map((ch) => {
            const isActive = !ch.comingSoon && selectedChannel === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                title={ch.comingSoon ? `${ch.label} · Pronto` : ch.label}
                onClick={() => {
                  if (ch.comingSoon) {
                    notifyAction(`"${ch.label}" estará disponible pronto`, 'pronto');
                    return;
                  }
                  onSelectChannel(ch.id as InboxChannelId);
                }}
                className={`h-8 flex flex-col items-center justify-center rounded-lg transition-all cursor-pointer ${
                  ch.id === 'all' ? 'px-2.5 text-[11.5px] font-semibold' : 'flex-1 min-w-0 px-0.5'
                } ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/70'
                    : ch.comingSoon
                      ? 'text-slate-400 hover:bg-white/50'
                      : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
                }`}
              >
                {ch.icon ? ch.icon : <span>{ch.label}</span>}
                {ch.comingSoon && (
                  <span className="text-[7.5px] font-semibold leading-none text-slate-400 mt-0.5">
                    Pronto
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Fila de 3 botones de filtro + Popovers */}
        <div className="grid grid-cols-3 gap-1.5 mb-2.5 relative">
          {/* Botón Etiquetas */}
          <button
            type="button"
            onClick={(e) => {
              setPopoverAnchorEl(e.currentTarget);
              setTagEditorMode(null);
              setEditingTagId(null);
              setOpenPopover((p) => (p === 'tags' ? null : 'tags'));
            }}
            className={`h-8 px-2 rounded-xl border text-[11.5px] font-medium inline-flex items-center justify-between gap-1 transition-colors cursor-pointer min-w-0 ${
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

          {/* Botón Calendario */}
          <button
            type="button"
            onClick={(e) => {
              setPopoverAnchorEl(e.currentTarget);
              setOpenPopover((p) => (p === 'calendar' ? null : 'calendar'));
            }}
            className={`h-8 px-2 rounded-xl border text-[11.5px] font-medium inline-flex items-center justify-between gap-1 transition-colors cursor-pointer min-w-0 ${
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

          {/* Botón Filtros */}
          <button
            type="button"
            onClick={(e) => {
              setPopoverAnchorEl(e.currentTarget);
              setOpenPopover((p) => (p === 'filters' ? null : 'filters'));
            }}
            className={`h-8 px-2 rounded-xl border text-[11.5px] font-medium inline-flex items-center justify-between gap-1 transition-colors cursor-pointer min-w-0 ${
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

          {/* POPOVER: ETIQUETAS (Desktop) */}
          <AnchoredPopover
            open={openPopover === 'tags'}
            anchorEl={popoverAnchorEl}
            onClose={() => setOpenPopover(null)}
            placement="bottom-start"
            zIndex={130}
            className="w-[292px] sm:w-[300px] bg-white rounded-2xl border border-slate-200 shadow-xl p-3.5 animate-scale-in"
          >
            {renderTagsPanelContent(false)}
          </AnchoredPopover>

          {/* POPOVER: SELECCIONAR FECHAS (Calendario Desktop) */}
          <AnchoredPopover
            open={openPopover === 'calendar'}
            anchorEl={popoverAnchorEl}
            onClose={() => setOpenPopover(null)}
            placement="bottom-start"
            zIndex={130}
            className="w-[284px] sm:w-[292px] bg-white rounded-2xl border border-slate-200 shadow-xl p-4 animate-scale-in"
          >
            <h3 className="text-sm font-bold text-slate-900">Seleccionar fechas</h3>
            <p className="text-[11px] text-slate-500 mt-0.5 mb-3">
              Puedes seleccionar desde hace 2 años hasta hoy
            </p>

            {/* Navegación mes / año */}
            <div className="flex items-center justify-between gap-2 mb-3">
              <button
                type="button"
                onClick={handlePrevMonth}
                disabled={currentYearMonth <= minYearMonth}
                aria-label="Mes anterior"
                className="w-7 h-7 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
              >
                <IoChevronBackOutline className="w-4 h-4" />
              </button>
              <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                {MONTH_NAMES_ES[calendarMonth]} {calendarYear}
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                disabled={currentYearMonth >= maxYearMonth}
                aria-label="Mes siguiente"
                className="w-7 h-7 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
              >
                <IoChevronForwardOutline className="w-4 h-4" />
              </button>
            </div>

            {/* Cabecera días de la semana */}
            <div className="grid grid-cols-7 gap-1 text-center mb-1">
              {WEEKDAYS_ES.map((wd) => (
                <span key={wd} className="text-[11px] font-bold text-slate-700 py-1">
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
            <div className="flex items-center gap-4 text-[11px] text-slate-600 mb-3.5 px-0.5">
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
              <button
                type="button"
                onClick={() => {
                  onApplyDateRange(draftDateRange);
                  setOpenPopover(null);
                }}
                className="w-full py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Aplicar
              </button>
              <button
                type="button"
                onClick={() => {
                  const empty = { start: null, end: null };
                  setDraftDateRange(empty);
                  onApplyDateRange(empty);
                  setOpenPopover(null);
                }}
                className="w-full py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                Reiniciar
              </button>
            </div>
          </AnchoredPopover>

          {/* POPOVER: FILTROS (Desktop) */}
          <AnchoredPopover
            open={openPopover === 'filters'}
            anchorEl={popoverAnchorEl}
            onClose={() => setOpenPopover(null)}
            placement="bottom-start"
            zIndex={130}
            className="w-[285px] sm:w-[300px] bg-white rounded-2xl border border-slate-200 shadow-xl p-4 animate-scale-in"
          >
            <h3 className="text-xs font-bold text-slate-900 mb-3">Prioridad</h3>

            <div className="space-y-2.5 mb-3.5">
              {PRIORITY_ITEMS.map((item) => {
                const isChecked =
                  item.id === 'todos'
                    ? selectedPriorities.length === 0 || selectedPriorities.includes('todos')
                    : selectedPriorities.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTogglePriority(item.id)}
                    className="w-full flex items-center gap-2.5 text-left group cursor-pointer"
                  >
                    <span
                      className={`w-[17px] h-[17px] rounded-[5px] border flex items-center justify-center transition-colors shrink-0 ${
                        isChecked
                          ? 'bg-[#164e43] border-[#164e43] text-white'
                          : 'bg-white border-emerald-700/45 group-hover:border-[#164e43]'
                      }`}
                    >
                      {isChecked && <IoCheckmarkSharp className="w-3 h-3" />}
                    </span>
                    <span className="text-xs sm:text-[13px] text-slate-800 font-medium">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-slate-100 pt-3 mb-3.5">
              <h3 className="text-xs font-bold text-slate-900 mb-1.5">Anuncios</h3>
              {adSources.length === 0 ? (
                <p className="text-[11.5px] text-slate-500 leading-relaxed">
                  Aquí podrás filtrar las conversaciones que lleguen por tus anuncios.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {adSources.map((src) => {
                    const checked = selectedAdSource === src;
                    return (
                      <button
                        key={src}
                        type="button"
                        onClick={() => onSelectAdSource?.(checked ? null : src)}
                        className="w-full flex items-center gap-2.5 text-left group cursor-pointer"
                      >
                        <span
                          className={`w-[17px] h-[17px] rounded-[5px] border flex items-center justify-center transition-colors shrink-0 ${
                            checked
                              ? 'bg-[#164e43] border-[#164e43] text-white'
                              : 'bg-white border-emerald-700/45 group-hover:border-[#164e43]'
                          }`}
                        >
                          {checked && <IoCheckmarkSharp className="w-3 h-3" />}
                        </span>
                        <span className="text-xs sm:text-[13px] text-slate-800 font-medium truncate">
                          {src}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onResetAllFilters();
                  setOpenPopover(null);
                }}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                Reiniciar filtros
              </button>
            </div>
          </AnchoredPopover>
        </div>

        {/* Buscador */}
        <div className="relative flex items-center">
          <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar conversaciones..."
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-[13px] text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43] transition-colors"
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
          MOBILE BOTTOM SHEET: FILTROS (Calendario, Anuncios, Prioridad)
         ===================================================================== */}
      {mobileSheet === 'filters' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-filters-title"
            onClick={() => setMobileSheet(null)}
            className="md:hidden fixed inset-0 z-[9999] bg-black/45 backdrop-blur-[1px] flex flex-col justify-end animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-h-[94dvh] rounded-t-3xl shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Drag handle */}
              <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

              {/* Header */}
              <div className="px-4 py-3 flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileSheet(null)}
                  aria-label="Cerrar filtros"
                  className="w-9 h-9 -ml-1 rounded-full text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
                <h3 id="mobile-filters-title" className="text-base font-bold text-slate-900">
                  Filtros
                </h3>
              </div>

              {/* Scrollable body */}
              <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-6 space-y-5">
                {/* Calendario */}
                <section>
                  <h4 className="text-xs font-bold text-slate-500 mb-2.5">Calendario</h4>
                  <div className="grid grid-cols-2 gap-2.5">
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
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectMobilePreset(preset.id)}
                          className={`min-h-[46px] px-3 rounded-xl border text-[13px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                              : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Calendario personalizado inline cuando toca Personalizado */}
                  {showMobileCustomCalendar && (
                    <div className="mt-3 rounded-2xl border border-slate-200 p-3.5 bg-white">
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <button
                          type="button"
                          onClick={handlePrevMonth}
                          disabled={currentYearMonth <= minYearMonth}
                          aria-label="Mes anterior"
                          className="w-9 h-9 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                        >
                          <IoChevronBackOutline className="w-4 h-4" />
                        </button>
                        <span className="text-sm font-bold text-slate-900 tabular-nums">
                          {MONTH_NAMES_ES[calendarMonth]} {calendarYear}
                        </span>
                        <button
                          type="button"
                          onClick={handleNextMonth}
                          disabled={currentYearMonth >= maxYearMonth}
                          aria-label="Mes siguiente"
                          className="w-9 h-9 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                        >
                          <IoChevronForwardOutline className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-7 gap-1 text-center mb-1">
                        {WEEKDAYS_ES.map((wd) => (
                          <span key={wd} className="text-[11px] font-bold text-slate-600 py-1">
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
                              className={`h-9 w-9 mx-auto rounded-full text-xs tabular-nums flex items-center justify-center transition-colors ${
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

                      <div className="flex items-center gap-4 text-[11px] text-slate-600 pt-1">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#164e43] inline-block" />
                          <span>Seleccionado</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#d1fae5] border border-emerald-300 inline-block" />
                          <span>Rango</span>
                        </span>
                      </div>
                    </div>
                  )}
                </section>

                {/* Anuncios */}
                <section>
                  <h4 className="text-xs font-bold text-slate-500 mb-2.5">Anuncios</h4>
                  <div className="rounded-2xl border border-slate-200 p-4 bg-white">
                    {adSources.length === 0 ? (
                      <p className="text-[13px] text-slate-500 leading-relaxed">
                        Aquí podrás filtrar las conversaciones que lleguen por tus anuncios.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {adSources.map((src) => {
                          const checked = mobileDraftAdSource === src;
                          return (
                            <button
                              key={src}
                              type="button"
                              onClick={() => setMobileDraftAdSource(checked ? null : src)}
                              className="w-full flex items-center gap-3 text-left cursor-pointer min-h-[36px]"
                            >
                              <span
                                className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                                  checked
                                    ? 'bg-[#164e43] border-[#164e43] text-white'
                                    : 'bg-white border-emerald-700/45'
                                }`}
                              >
                                {checked && <IoCheckmarkSharp className="w-3.5 h-3.5" />}
                              </span>
                              <span className="text-sm font-medium text-slate-800 truncate">{src}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>

                {/* Prioridad */}
                <section>
                  <h4 className="text-xs font-bold text-slate-500 mb-2.5">Prioridad</h4>
                  <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 bg-white overflow-hidden">
                    {PRIORITY_ITEMS.map((item) => {
                      const isChecked =
                        item.id === 'todos'
                          ? mobileDraftPriorities.length === 0 || mobileDraftPriorities.includes('todos')
                          : mobileDraftPriorities.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleMobileDraftPriority(item.id)}
                          className="w-full min-h-[48px] px-4 flex items-center gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                              isChecked
                                ? 'bg-[#164e43] border-[#164e43] text-white'
                                : 'bg-white border-emerald-700/45'
                            }`}
                          >
                            {isChecked && <IoCheckmarkSharp className="w-3.5 h-3.5" />}
                          </span>
                          <span className="text-sm font-medium text-slate-800">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Sticky footer */}
              <div className="px-4 py-3 border-t border-slate-100 bg-white grid grid-cols-2 gap-3 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={resetMobileFilters}
                  className="min-h-[46px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors cursor-pointer"
                >
                  Reiniciar filtros
                </button>
                <button
                  type="button"
                  onClick={applyMobileFilters}
                  className="min-h-[46px] rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold transition-colors cursor-pointer shadow-2xs"
                >
                  Aplicar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* =====================================================================
          MOBILE BOTTOM SHEET: ETIQUETAS (Lista / Nueva / Editar)
         ===================================================================== */}
      {mobileSheet === 'tags' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-tags-title"
            onClick={() => setMobileSheet(null)}
            className="md:hidden fixed inset-0 z-[9999] bg-black/45 backdrop-blur-[1px] flex flex-col justify-end animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full min-h-[75dvh] max-h-[92dvh] rounded-t-3xl shadow-2xl flex flex-col overflow-hidden pb-[max(1rem,env(safe-area-inset-bottom))]"
            >
              {/* Drag handle */}
              <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

              {/* Centered Header */}
              <div className="px-4 pt-2 pb-3 flex items-center justify-between shrink-0">
                <span className="w-9" aria-hidden="true" />
                <h3 id="mobile-tags-title" className="text-base font-bold text-slate-900">
                  Etiquetas
                </h3>
                <button
                  type="button"
                  onClick={() => setMobileSheet(null)}
                  aria-label="Cerrar etiquetas"
                  className="w-9 h-9 -mr-1 rounded-full text-slate-600 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 flex-1 overflow-y-auto">
                <div className="rounded-2xl border border-slate-200 p-4 bg-white">
                  {renderTagsPanelContent(true)}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
