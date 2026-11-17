import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IoAddOutline,
  IoCalendarOutline,
  IoChatbubbleEllipsesOutline,
  IoCheckmarkSharp,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoWhatsapp,
  IoPaperPlaneOutline,
  IoPricetagOutline,
  IoRefreshOutline,
  IoSearchOutline,
  IoSettingsOutline,
  MenuMessengerIcon,
} from '../../components/Icons';

export type InboxChannelId =
  | 'all'
  | 'whatsapp'
  | 'instagram'
  | 'messenger'
  | 'tiktok'
  | 'telegram'
  | 'webchat';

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
}

export interface DateRangeFilter {
  start: string | null; // YYYY-MM-DD
  end: string | null; // YYYY-MM-DD
}

interface InboxFiltersBarProps {
  totalCount: number;
  selectedChannel: InboxChannelId;
  onSelectChannel: (channel: InboxChannelId) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  tags: InboxTagItem[];
  selectedTagIds: string[];
  onToggleTagFilter: (tagId: string) => void;
  onCreateTag: (label: string) => void;
  onDeleteTag: (tagId: string) => void;
  onResetTagFilters: () => void;
  onSyncTags: () => void;
  appliedDateRange: DateRangeFilter;
  onApplyDateRange: (range: DateRangeFilter) => void;
  selectedPriorities: PriorityFilterOption[];
  onTogglePriority: (priority: PriorityFilterOption) => void;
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

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildCalendarCells(year: number, month: number): Array<{
  dateIso: string;
  day: number;
  inCurrentMonth: boolean;
}> {
  const firstOfMonth = new Date(year, month, 1);
  // Convert Sun=0..Sat=6 to Mon=0..Sun=6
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
  tags,
  selectedTagIds,
  onToggleTagFilter,
  onCreateTag,
  onDeleteTag,
  onResetTagFilters,
  onSyncTags,
  appliedDateRange,
  onApplyDateRange,
  selectedPriorities,
  onTogglePriority,
  onResetAllFilters,
  onOpenSellerConfig,
  onToggleListCompact,
  adSources = [],
  selectedAdSource = null,
  onSelectAdSource,
}) => {
  const [openPopover, setOpenPopover] = useState<'tags' | 'calendar' | 'filters' | null>(null);
  const [tagSearch, setTagSearch] = useState('');
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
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

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftDateRange(appliedDateRange);
  }, [appliedDateRange]);

  useEffect(() => {
    if (!openPopover) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openPopover]);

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

  const handleConfirmCreateTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagInput.trim();
    if (!clean) return;
    onCreateTag(clean);
    setNewTagInput('');
    setIsAddingTag(false);
  };

  const channelButtons: Array<{
    id: InboxChannelId;
    label: string;
    icon?: React.ReactNode;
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
      icon: <IoLogoInstagram className="w-[17px] h-[17px] text-[#e1306c]" />,
    },
    {
      id: 'messenger',
      label: 'Messenger',
      icon: <MenuMessengerIcon className="w-[17px] h-[17px] text-[#0084ff]" />,
    },
    {
      id: 'tiktok',
      label: 'TikTok',
      icon: <IoLogoTiktok className="w-[16px] h-[16px] text-slate-900" />,
    },
    {
      id: 'telegram',
      label: 'Telegram',
      icon: <IoPaperPlaneOutline className="w-[16px] h-[16px] text-[#0ea5e9]" />,
    },
    {
      id: 'webchat',
      label: 'Chat web',
      icon: <IoChatbubbleEllipsesOutline className="w-[17px] h-[17px] text-[#10b981]" />,
    },
  ];

  return (
    <div ref={containerRef} className="px-3.5 pt-3.5 pb-3 border-b border-slate-100 bg-white relative z-20 shrink-0">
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
          const isActive = selectedChannel === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              title={ch.label}
              onClick={() => onSelectChannel(ch.id)}
              className={`h-7 flex items-center justify-center rounded-lg transition-all cursor-pointer ${
                ch.id === 'all' ? 'px-2.5 text-[11.5px] font-semibold' : 'flex-1 min-w-0 px-1'
              } ${
                isActive
                  ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/70'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
              }`}
            >
              {ch.icon ? ch.icon : <span>{ch.label}</span>}
            </button>
          );
        })}
      </div>

      {/* Fila de 3 botones de filtro + Popovers */}
      <div className="grid grid-cols-3 gap-1.5 mb-2.5 relative">
        {/* Botón Etiquetas */}
        <button
          type="button"
          onClick={() => setOpenPopover((p) => (p === 'tags' ? null : 'tags'))}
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
          onClick={() => setOpenPopover((p) => (p === 'calendar' ? null : 'calendar'))}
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
          onClick={() => setOpenPopover((p) => (p === 'filters' ? null : 'filters'))}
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

        {/* POPOVER: ETIQUETAS */}
        {openPopover === 'tags' && (
          <div className="absolute left-0 top-full mt-2 w-[270px] sm:w-[290px] bg-white rounded-2xl border border-slate-200 shadow-xl p-3.5 z-50 animate-scale-in">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-bold text-slate-900">Etiquetas</h3>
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
                    className="w-7 h-7 rounded-lg text-slate-600 hover:text-[#164e43] hover:bg-[#ecfdf5] inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <IoRefreshOutline className={`w-4 h-4 ${syncSpinning ? 'animate-spin' : ''}`} />
                  </button>
                  {showSyncTooltip && (
                    <span className="absolute right-0 bottom-full mb-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 shadow-md text-[11px] font-medium text-slate-700 whitespace-nowrap pointer-events-none">
                      Sincronizar etiquetas
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsAddingTag((prev) => !prev)}
                  aria-label="Crear etiqueta"
                  title="Nueva etiqueta"
                  className="w-7 h-7 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white inline-flex items-center justify-center transition-colors cursor-pointer shadow-2xs"
                >
                  <IoAddOutline className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isAddingTag && (
              <form onSubmit={handleConfirmCreateTag} className="mb-2.5 flex items-center gap-1.5">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  placeholder="Nombre de etiqueta..."
                  autoFocus
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-[#f0fdf4]/40 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]"
                />
                <button
                  type="submit"
                  disabled={!newTagInput.trim()}
                  className="px-2.5 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  Crear
                </button>
              </form>
            )}

            <div className="mb-3">
              <input
                type="text"
                value={tagSearch}
                onChange={(e) => setTagSearch(e.target.value)}
                placeholder="Buscar etiqueta"
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-[#164e43]"
              />
            </div>

            <div className="min-h-[110px] max-h-[190px] overflow-y-auto mb-3">
              {filteredTags.length === 0 ? (
                <div className="py-4 text-xs text-slate-500">
                  No hay etiquetas registradas
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredTags.map((tag) => {
                    const checked = selectedTagIds.includes(tag.id);
                    return (
                      <div
                        key={tag.id}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 group"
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
                                : 'bg-white border-emerald-700/45'
                            }`}
                          >
                            {checked && <IoCheckmarkSharp className="w-3 h-3" />}
                          </span>
                          <span className="text-xs font-medium text-slate-800 truncate">
                            {tag.label}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTag(tag.id)}
                          aria-label={`Eliminar etiqueta ${tag.label}`}
                          className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer transition-opacity"
                        >
                          <IoCloseOutline className="w-3.5 h-3.5" />
                        </button>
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
              className="w-full py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
            >
              Reiniciar filtros
            </button>
          </div>
        )}

        {/* POPOVER: SELECCIONAR FECHAS (CALENDARIO) */}
        {openPopover === 'calendar' && (
          <div className="absolute left-0 sm:left-4 top-full mt-2 w-[276px] sm:w-[292px] bg-white rounded-2xl border border-slate-200 shadow-xl p-4 z-50 animate-scale-in">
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
          </div>
        )}

        {/* POPOVER: FILTROS */}
        {openPopover === 'filters' && (
          <div className="absolute right-0 md:left-16 md:right-auto top-full mt-2 w-[275px] sm:w-[300px] bg-white rounded-2xl border border-slate-200 shadow-xl p-4 z-50 animate-scale-in">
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
          </div>
        )}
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
  );
};
