import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ReportesSubTab, Product, StoreVisit } from '../types';
import {
  IoChevronDownOutline,
  IoCheckmarkSharp,
  IoHelpCircleOutline,
} from 'react-icons/io5';

const ALL_REPORT_STATUSES = [
  'Histórico',
  'Pendiente',
  'Confirmado',
  'Cobrados',
  'Enviado',
  'Entregado',
  'Cancelado',
  'Rechazado',
];

type DatePreset = 'todos' | 'hoy' | 'ayer' | '7dias' | '30dias' | 'custom';

interface ReportsViewProps {
  orders?: any[];
  visits?: StoreVisit[];
  products?: Product[];
  categories?: string[];
}

function toLocalYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseOrderDate(order: any): Date | null {
  const raw = order?.createdAt || order?.dateStr;
  if (!raw) return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
  const str = String(raw).trim();
  if (!str) return null;

  const isoAttempt = new Date(str);
  if (!isNaN(isoAttempt.getTime())) return isoAttempt;

  const match = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (match) {
    const [, dd, mm, yyyy] = match;
    const parsed = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function parseVisitDate(visit: StoreVisit): Date | null {
  const raw = visit?.visitedAt;
  if (!raw) return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
  const parsed = new Date(String(raw).trim());
  return isNaN(parsed.getTime()) ? null : parsed;
}

function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `S/ ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  orders = [],
  visits = [],
  products = [],
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ReportesSubTab>('resumen');
  const [datePreset, setDatePreset] = useState<DatePreset>('7dias');
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);

  const todayStr = useMemo(() => toLocalYMD(new Date()), []);
  const sevenDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toLocalYMD(d);
  }, []);
  const thirtyDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toLocalYMD(d);
  }, []);

  const [startDate, setStartDate] = useState(sevenDaysAgoStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [showStatusPopover, setShowStatusPopover] = useState(false);
  const statusPopoverRef = useRef<HTMLDivElement>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([...ALL_REPORT_STATUSES]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (statusPopoverRef.current && !statusPopoverRef.current.contains(event.target as Node)) {
        setShowStatusPopover(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowStatusPopover(false);
        setActiveTooltip(null);
      }
    };

    if (showStatusPopover || activeTooltip) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showStatusPopover, activeTooltip]);

  const toggleStatus = (status: string) => {
    setSelectedStatuses((prev) =>
      prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]
    );
  };

  const handleSelectAllStatuses = () => {
    if (selectedStatuses.length === ALL_REPORT_STATUSES.length) {
      setSelectedStatuses([]);
    } else {
      setSelectedStatuses([...ALL_REPORT_STATUSES]);
    }
  };

  const normalizeStatus = (statusStr: string): string => {
    if (!statusStr) return 'Pendiente';
    if (statusStr === 'Cobrado') return 'Cobrados';
    return statusStr;
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const normStatus = normalizeStatus(order.status);
      const isStatusMatch =
        selectedStatuses.includes(normStatus) || selectedStatuses.includes(order.status);
      if (!isStatusMatch) return false;

      if (datePreset === 'todos') {
        return true;
      }

      const orderDate = parseOrderDate(order);
      if (!orderDate) {
        return false;
      }

      const orderDayStr = toLocalYMD(orderDate);

      if (datePreset === 'hoy') {
        return orderDayStr === todayStr;
      }
      if (datePreset === 'ayer') {
        const y = new Date();
        y.setDate(y.getDate() - 1);
        return orderDayStr === toLocalYMD(y);
      }
      if (datePreset === '7dias') {
        const d7 = new Date();
        d7.setDate(d7.getDate() - 6);
        return orderDayStr >= toLocalYMD(d7) && orderDayStr <= todayStr;
      }
      if (datePreset === '30dias') {
        const d30 = new Date();
        d30.setDate(d30.getDate() - 29);
        return orderDayStr >= toLocalYMD(d30) && orderDayStr <= todayStr;
      }

      if (startDate && orderDayStr < startDate) return false;
      if (endDate && orderDayStr > endDate) return false;

      return true;
    });
  }, [orders, selectedStatuses, datePreset, startDate, endDate, todayStr]);

  // Previous equal-length period comparison for bounded date filters
  const comparisonWindow = useMemo((): { start: string; end: string } | null => {
    const parseYMD = (ymd: string): Date | null => {
      const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return null;
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    };

    if (datePreset === 'todos') return null;

    if (datePreset === 'hoy') {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const y = toLocalYMD(d);
      return { start: y, end: y };
    }
    if (datePreset === 'ayer') {
      const d = new Date();
      d.setDate(d.getDate() - 2);
      const y = toLocalYMD(d);
      return { start: y, end: y };
    }
    if (datePreset === '7dias') {
      const s = new Date();
      s.setDate(s.getDate() - 13);
      const e = new Date();
      e.setDate(e.getDate() - 7);
      return { start: toLocalYMD(s), end: toLocalYMD(e) };
    }
    if (datePreset === '30dias') {
      const s = new Date();
      s.setDate(s.getDate() - 59);
      const e = new Date();
      e.setDate(e.getDate() - 30);
      return { start: toLocalYMD(s), end: toLocalYMD(e) };
    }

    const sDate = parseYMD(startDate);
    const eDate = parseYMD(endDate);
    if (!sDate || !eDate || sDate > eDate) return null;
    const spanDays = Math.round((eDate.getTime() - sDate.getTime()) / 86400000) + 1;
    const prevEnd = new Date(sDate);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - (spanDays - 1));
    return { start: toLocalYMD(prevStart), end: toLocalYMD(prevEnd) };
  }, [datePreset, startDate, endDate]);

  const filteredVisits = useMemo(() => {
    return visits.filter((visit) => {
      if (datePreset === 'todos') return true;
      const dt = parseVisitDate(visit);
      if (!dt) return false;
      const dayStr = toLocalYMD(dt);

      if (datePreset === 'hoy') {
        return dayStr === todayStr;
      }
      if (datePreset === 'ayer') {
        const y = new Date();
        y.setDate(y.getDate() - 1);
        return dayStr === toLocalYMD(y);
      }
      if (datePreset === '7dias') {
        const d7 = new Date();
        d7.setDate(d7.getDate() - 6);
        return dayStr >= toLocalYMD(d7) && dayStr <= todayStr;
      }
      if (datePreset === '30dias') {
        const d30 = new Date();
        d30.setDate(d30.getDate() - 29);
        return dayStr >= toLocalYMD(d30) && dayStr <= todayStr;
      }

      if (startDate && dayStr < startDate) return false;
      if (endDate && dayStr > endDate) return false;
      return true;
    });
  }, [visits, datePreset, startDate, endDate, todayStr]);

  const previousPeriodMetrics = useMemo(() => {
    if (!comparisonWindow) return null;
    const prevValidOrders = orders.filter((order) => {
      if (order.status === 'Cancelado' || order.status === 'Rechazado') return false;
      const normStatus = normalizeStatus(order.status);
      const isStatusMatch =
        selectedStatuses.includes(normStatus) || selectedStatuses.includes(order.status);
      if (!isStatusMatch) return false;
      const dt = parseOrderDate(order);
      if (!dt) return false;
      const ymd = toLocalYMD(dt);
      return ymd >= comparisonWindow.start && ymd <= comparisonWindow.end;
    });

    const prevVisitsCount = visits.filter((visit) => {
      const dt = parseVisitDate(visit);
      if (!dt) return false;
      const ymd = toLocalYMD(dt);
      return ymd >= comparisonWindow.start && ymd <= comparisonWindow.end;
    }).length;

    const revenue = prevValidOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
    const count = prevValidOrders.length;
    const avg = count > 0 ? revenue / count : 0;
    const conversionRate = prevVisitsCount > 0 ? (count / prevVisitsCount) * 100 : 0;
    return { revenue, count, avg, visits: prevVisitsCount, conversionRate };
  }, [orders, visits, selectedStatuses, comparisonWindow]);

  const formatDelta = (curr: number, prev: number | undefined): { text: string; isUp: boolean } | null => {
    if (!previousPeriodMetrics || prev === undefined || prev === 0) return null;
    const pct = ((curr - prev) / prev) * 100;
    if (Math.abs(pct) < 0.05) return null;
    const arrow = pct > 0 ? '↑' : '↓';
    const val = Math.abs(pct);
    const formatted = Number.isInteger(val) ? `${val}%` : `${val.toFixed(2).replace(/\.?0+$/, '')}%`;
    return {
      text: `${arrow} ${formatted}`,
      isUp: pct > 0,
    };
  };

  const validSalesOrders = useMemo(() => {
    return filteredOrders.filter((o) => o.status !== 'Cancelado' && o.status !== 'Rechazado');
  }, [filteredOrders]);

  const totalRevenue = useMemo(() => {
    return validSalesOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  }, [validSalesOrders]);

  const salesCount = validSalesOrders.length;
  const avgTicket = salesCount > 0 ? totalRevenue / salesCount : 0;
  const visitsCount = filteredVisits.length;
  const conversionRate = visitsCount > 0 ? (salesCount / visitsCount) * 100 : 0;
  const formattedConversion =
    conversionRate === 0
      ? '0%'
      : Number.isInteger(conversionRate)
      ? `${conversionRate}%`
      : `${conversionRate.toFixed(2).replace(/\.?0+$/, '')}%`;

  // Product sales aggregation
  const productMetrics = useMemo(() => {
    const map = new Map<string, { name: string; quantity: number; revenue: number; category: string }>();

    validSalesOrders.forEach((order) => {
      (order.items || []).forEach((item: any) => {
        const pName = item.name || 'Producto';
        const qty = Number(item.quantity) || 1;
        const rev = (Number(item.price) || 0) * qty;

        const matchedProd = products.find(
          (p) => (item.productId && p.id === item.productId) || p.name.toLowerCase() === pName.toLowerCase()
        );
        const cat = matchedProd?.category || 'General';

        const existing = map.get(pName) || { name: pName, quantity: 0, revenue: 0, category: cat };
        existing.quantity += qty;
        existing.revenue += rev;
        map.set(pName, existing);
      });
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue || b.quantity - a.quantity);
  }, [validSalesOrders, products]);

  // Category sales aggregation
  const categoryMetrics = useMemo(() => {
    const map = new Map<string, { category: string; quantity: number; revenue: number }>();

    productMetrics.forEach((pm) => {
      const cat = pm.category || 'General';
      const existing = map.get(cat) || { category: cat, quantity: 0, revenue: 0 };
      existing.quantity += pm.quantity;
      existing.revenue += pm.revenue;
      map.set(cat, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue || b.quantity - a.quantity);
  }, [productMetrics]);

  // Payment methods aggregation
  const paymentMethodMetrics = useMemo(() => {
    const map = new Map<string, { method: string; count: number; revenue: number }>();

    validSalesOrders.forEach((order) => {
      const method =
        order.paymentMethod || order.additionalFieldValues?.['Forma de pago'] || 'No especificado';
      const existing = map.get(method) || { method, count: 0, revenue: 0 };
      existing.count += 1;
      existing.revenue += Number(order.amount) || 0;
      map.set(method, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue || b.count - a.count);
  }, [validSalesOrders]);

  // Delivery methods aggregation
  const deliveryMethodMetrics = useMemo(() => {
    const map = new Map<string, { method: string; count: number; revenue: number }>();

    validSalesOrders.forEach((order) => {
      const method =
        order.deliveryMethod ||
        order.additionalFieldValues?.['Método de entrega'] ||
        'No especificado';
      const existing = map.get(method) || { method, count: 0, revenue: 0 };
      existing.count += 1;
      existing.revenue += Number(order.amount) || 0;
      map.set(method, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue || b.count - a.count);
  }, [validSalesOrders]);

  const applyPreset = (preset: Exclude<DatePreset, 'custom'>) => {
    setDatePreset(preset);
    if (preset === 'hoy') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === 'ayer') {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const ymd = toLocalYMD(y);
      setStartDate(ymd);
      setEndDate(ymd);
    } else if (preset === '7dias') {
      setStartDate(sevenDaysAgoStr);
      setEndDate(todayStr);
    } else if (preset === '30dias') {
      setStartDate(thirtyDaysAgoStr);
      setEndDate(todayStr);
    }
  };

  const renderRankIcon = (idx: number) => {
    if (idx === 0) return <span aria-hidden="true" className="text-lg leading-none shrink-0">🥇</span>;
    if (idx === 1) return <span aria-hidden="true" className="text-lg leading-none shrink-0">🥈</span>;
    if (idx === 2) return <span aria-hidden="true" className="text-lg leading-none shrink-0">🥉</span>;
    return (
      <span className="w-5 h-5 rounded-full bg-white text-slate-600 text-xs font-bold tabular-nums flex items-center justify-center shrink-0">
        {idx + 1}
      </span>
    );
  };

  const revDelta = formatDelta(totalRevenue, previousPeriodMetrics?.revenue);
  const visitsDelta = formatDelta(visitsCount, previousPeriodMetrics?.visits);
  const countDelta = formatDelta(salesCount, previousPeriodMetrics?.count);
  const avgDelta = formatDelta(avgTicket, previousPeriodMetrics?.avg);
  const conversionDelta = formatDelta(conversionRate, previousPeriodMetrics?.conversionRate);

  const subTabs: Array<{ id: ReportesSubTab; label: string }> = [
    { id: 'resumen', label: 'Resumen' },
    { id: 'productos', label: 'Productos' },
    { id: 'categorias', label: 'Categorías' },
    { id: 'metodos-pago', label: 'Métodos de pago' },
    { id: 'metodos-envio', label: 'Métodos de envío' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-10 space-y-5">
      {/* Page Header (CSS selector 1) */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          Reportes
        </h1>
      </div>

      {/* Filter Bar (CSS selector 2) */}
      <div className="bg-[#f8fafc] border border-slate-200/80 rounded-xl p-3.5 sm:p-4 relative z-30">
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
          {/* Date Preset Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'ayer', label: 'Ayer' },
                { id: '7dias', label: 'Últimos 7 días' },
                { id: '30dias', label: 'Últimos 30 días' },
              ] as const
            ).map((preset) => {
              const isActive = datePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`no-text-btn px-3 sm:px-3.5 py-1.5 rounded-md border text-[13px]! sm:text-sm! font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#1b4d3e] border-[#1b4d3e] text-white'
                      : 'bg-white border-[#1b4d3e] text-[#1b4d3e] hover:bg-[#eff7f3]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Custom Date Range (Desde / Hasta) */}
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] sm:flex sm:items-center gap-2 md:justify-self-end">
            <span className="text-[13px] sm:text-sm font-bold text-slate-800 shrink-0">
              Desde
            </span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setDatePreset('custom');
              }}
              aria-label="Desde"
              className="bg-white border border-slate-200 focus:border-[#1b4d3e] rounded-md px-2 sm:px-3 py-1.5 text-slate-800 outline-none w-full sm:w-auto min-w-0 text-[13px]! sm:text-sm! font-medium"
            />
            <span className="text-[13px] sm:text-sm font-bold text-slate-800 shrink-0 sm:ml-1">
              Hasta
            </span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setDatePreset('custom');
              }}
              aria-label="Hasta"
              className="bg-white border border-slate-200 focus:border-[#1b4d3e] rounded-md px-2 sm:px-3 py-1.5 text-slate-800 outline-none w-full sm:w-auto min-w-0 text-[13px]! sm:text-sm! font-medium"
            />
          </div>

          {/* Order Status Dropdown */}
          <div className="relative w-full md:w-fit md:col-start-1" ref={statusPopoverRef}>
            <button
              type="button"
              onClick={() => setShowStatusPopover((v) => !v)}
              className="no-text-btn w-full md:w-auto flex items-center justify-between gap-3 bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-3.5 py-2 text-[13px]! sm:text-sm! text-slate-800 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="text-slate-500 font-normal shrink-0">Estado del pedido</span>
                <span className="font-semibold text-slate-900 truncate">
                  {selectedStatuses.length === ALL_REPORT_STATUSES.length
                    ? 'Todos los estados'
                    : `${selectedStatuses.length} seleccionados`}
                </span>
              </span>
              <IoChevronDownOutline
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  showStatusPopover ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showStatusPopover && (
              <div className="absolute left-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-xl border border-slate-200 z-50 p-4 animate-scale-in">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
                  <span className="text-sm font-bold text-slate-900">
                    Estado del pedido
                  </span>
                  <button
                    type="button"
                    onClick={handleSelectAllStatuses}
                    className="no-text-btn text-xs font-semibold text-[#1b4d3e] hover:underline cursor-pointer"
                  >
                    {selectedStatuses.length === ALL_REPORT_STATUSES.length
                      ? 'Desmarcar todos'
                      : 'Seleccionar todos'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {ALL_REPORT_STATUSES.map((status) => {
                    const isChecked = selectedStatuses.includes(status);
                    return (
                      <button
                        key={status}
                        type="button"
                        onClick={() => toggleStatus(status)}
                        className={`no-text-btn flex items-center gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer border ${
                          isChecked
                            ? 'bg-[#eff7f3] border-[#c8e3d5] text-slate-900'
                            : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-[#1b4d3e] text-white'
                              : 'border border-slate-300 bg-white'
                          }`}
                        >
                          {isChecked && <IoCheckmarkSharp className="w-3 h-3" />}
                        </span>
                        <span className="min-w-0 text-sm font-medium truncate">
                          {status}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-medium tabular-nums">
                  <span>
                    {selectedStatuses.length} de {ALL_REPORT_STATUSES.length} estados
                  </span>
                  <span>{filteredOrders.length} pedidos</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subtabs + Active Sage Card */}
      <div>
        <div className="-mx-2 px-2 sm:mx-0 sm:px-0 pb-1.5 md:pb-0 flex items-center overflow-x-auto">
          <nav className="flex items-center min-w-max">
            {subTabs.map((tab) => {
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`no-text-btn px-4 sm:px-5 py-2.5 text-[17px]! sm:text-lg! font-bold transition-colors relative cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#1b4d3e]'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  {isActive && (
                    <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#1b4d3e] rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* SUBTAB 1: RESUMEN */}
        {activeSubTab === 'resumen' && (
          <div className="bg-[#edf5f0] rounded-xl p-4 sm:p-6">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-4">
              Resumen del período
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Total ingresado */}
              <div className="bg-white rounded-xl p-5 shadow-xs relative">
                <div className="flex items-center gap-1.5 text-sm font-medium text-slate-600">
                  <span>Total ingresado</span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveTooltip((prev) => (prev === 'revenue' ? null : 'revenue'))
                    }
                    className="no-text-btn text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Información sobre total ingresado"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {activeTooltip === 'revenue' && (
                  <p className="mt-1.5 text-xs text-slate-500 leading-snug">
                    Suma total de los pedidos válidos dentro del rango seleccionado.
                  </p>
                )}
                <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formatMoney(totalRevenue)}
                </div>
                {revDelta && (
                  <div
                    className={`mt-2 text-xs font-semibold tabular-nums ${
                      revDelta.isUp ? 'text-[#1b4d3e]' : 'text-rose-500'
                    }`}
                  >
                    {revDelta.text}
                  </div>
                )}
              </div>

              {/* Visitas */}
              <div className="bg-white rounded-xl p-5 shadow-xs relative">
                <div className="flex items-center gap-1.5 text-sm font-medium text-slate-600">
                  <span>Visitas</span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveTooltip((prev) => (prev === 'visits' ? null : 'visits'))
                    }
                    className="no-text-btn text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Información sobre visitas"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {activeTooltip === 'visits' && (
                  <p className="mt-1.5 text-xs text-slate-500 leading-snug">
                    Visitas registradas al catálogo público en el período seleccionado.
                  </p>
                )}
                <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {visitsCount.toLocaleString('en-US')}
                </div>
                {visitsDelta && (
                  <div
                    className={`mt-2 text-xs font-semibold tabular-nums ${
                      visitsDelta.isUp ? 'text-[#1b4d3e]' : 'text-rose-500'
                    }`}
                  >
                    {visitsDelta.text}
                  </div>
                )}
              </div>

              {/* Cantidad de ventas */}
              <div className="bg-white rounded-xl p-5 shadow-xs relative">
                <div className="flex items-center gap-1.5 text-sm font-medium text-slate-600">
                  <span>Cantidad de ventas</span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveTooltip((prev) => (prev === 'sales' ? null : 'sales'))
                    }
                    className="no-text-btn text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Información sobre cantidad de ventas"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {activeTooltip === 'sales' && (
                  <p className="mt-1.5 text-xs text-slate-500 leading-snug">
                    Total de pedidos válidos recibidos sin contar cancelados ni rechazados.
                  </p>
                )}
                <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {salesCount}
                </div>
                {countDelta && (
                  <div
                    className={`mt-2 text-xs font-semibold tabular-nums ${
                      countDelta.isUp ? 'text-[#1b4d3e]' : 'text-rose-500'
                    }`}
                  >
                    {countDelta.text}
                  </div>
                )}
              </div>

              {/* Ticket promedio */}
              <div className="bg-white rounded-xl p-5 shadow-xs relative">
                <div className="flex items-center gap-1.5 text-sm font-medium text-slate-600">
                  <span>Ticket promedio</span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveTooltip((prev) => (prev === 'ticket' ? null : 'ticket'))
                    }
                    className="no-text-btn text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Información sobre ticket promedio"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {activeTooltip === 'ticket' && (
                  <p className="mt-1.5 text-xs text-slate-500 leading-snug">
                    Valor promedio por cada pedido válido dentro del rango elegido.
                  </p>
                )}
                <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formatMoney(avgTicket)}
                </div>
                {avgDelta && (
                  <div
                    className={`mt-2 text-xs font-semibold tabular-nums ${
                      avgDelta.isUp ? 'text-[#1b4d3e]' : 'text-rose-500'
                    }`}
                  >
                    {avgDelta.text}
                  </div>
                )}
              </div>

              {/* Ventas/visitas */}
              <div className="bg-white rounded-xl p-5 shadow-xs relative">
                <div className="flex items-center gap-1.5 text-sm font-medium text-slate-600">
                  <span>Ventas/visitas</span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveTooltip((prev) => (prev === 'conversion' ? null : 'conversion'))
                    }
                    className="no-text-btn text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Información sobre ventas por visita"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {activeTooltip === 'conversion' && (
                  <p className="mt-1.5 text-xs text-slate-500 leading-snug">
                    Porcentaje de conversión entre visitas y ventas concretadas.
                  </p>
                )}
                <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formattedConversion}
                </div>
                {conversionDelta && (
                  <div
                    className={`mt-2 text-xs font-semibold tabular-nums ${
                      conversionDelta.isUp ? 'text-[#1b4d3e]' : 'text-rose-500'
                    }`}
                  >
                    {conversionDelta.text}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SUBTAB 2: PRODUCTOS */}
        {activeSubTab === 'productos' && (
          <div className="bg-[#edf5f0] rounded-xl p-4 sm:p-6">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-4">
              Productos más vendidos
            </h2>

            {productMetrics.length === 0 ? (
              <p className="text-sm text-slate-600 py-4">
                No se registraron ventas de productos en este período.
              </p>
            ) : (
              <div className="space-y-3.5">
                {productMetrics.map((p, idx) => (
                  <div
                    key={p.name}
                    className="flex items-start justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {renderRankIcon(idx)}
                      <div className="min-w-0">
                        <div className="text-sm sm:text-base font-bold text-slate-900 leading-snug break-words">
                          {p.name}
                        </div>
                        <div className="text-xs sm:text-sm text-slate-500">
                          {p.category}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm sm:text-base font-bold text-slate-900 tabular-nums">
                        {p.quantity} {p.quantity === 1 ? 'vendido' : 'vendidos'}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-500 tabular-nums">
                        {formatMoney(p.revenue)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUBTAB 3: CATEGORÍAS */}
        {activeSubTab === 'categorias' && (
          <div className="bg-[#edf5f0] rounded-xl p-4 sm:p-6">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-4">
              Categorías más vendidas
            </h2>

            {categoryMetrics.length === 0 ? (
              <p className="text-sm text-slate-600 py-4">
                No se registraron ventas por categoría en este período.
              </p>
            ) : (
              <div className="space-y-3.5">
                {categoryMetrics.map((c, idx) => (
                  <div
                    key={c.category}
                    className="flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {renderRankIcon(idx)}
                      <span className="text-sm sm:text-base font-bold text-slate-900 break-words">
                        {c.category}
                      </span>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm sm:text-base font-bold text-slate-900 tabular-nums">
                        {c.quantity} {c.quantity === 1 ? 'vendido' : 'vendidos'}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-500 tabular-nums">
                        {formatMoney(c.revenue)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUBTAB 4: MÉTODOS DE PAGO */}
        {activeSubTab === 'metodos-pago' && (
          <div className="bg-[#edf5f0] rounded-xl p-4 sm:p-6">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-4">
              Métodos de pago
            </h2>

            {paymentMethodMetrics.length === 0 ? (
              <p className="text-sm text-slate-600 py-4">
                No se registraron pedidos en este período.
              </p>
            ) : (
              <div className="space-y-4">
                {paymentMethodMetrics.map((pm) => {
                  const pct = totalRevenue > 0 ? (pm.revenue / totalRevenue) * 100 : 0;
                  return (
                    <div key={pm.method} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm sm:text-base font-bold text-slate-900 break-words">
                          {pm.method}
                        </span>
                        <span className="text-sm sm:text-base font-bold text-slate-900 tabular-nums shrink-0">
                          {pm.count} {pm.count === 1 ? 'pedido' : 'pedidos'} · {pct.toFixed(0)}%
                        </span>
                      </div>

                      <div className="w-full bg-emerald-950/10 rounded-full h-2.5 overflow-hidden">
                        <div
                          className="bg-[#1b4d3e] h-2.5 rounded-full transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>

                      <div className="text-xs sm:text-sm text-slate-500 tabular-nums">
                        {formatMoney(pm.revenue)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* SUBTAB 5: MÉTODOS DE ENVÍO */}
        {activeSubTab === 'metodos-envio' && (
          <div className="bg-[#edf5f0] rounded-xl p-4 sm:p-6">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-4">
              Métodos de envío
            </h2>

            {deliveryMethodMetrics.length === 0 ? (
              <p className="text-sm text-slate-600 py-4">
                No se registraron pedidos en este período.
              </p>
            ) : (
              <div className="space-y-4">
                {deliveryMethodMetrics.map((dm) => {
                  const pct = totalRevenue > 0 ? (dm.revenue / totalRevenue) * 100 : 0;
                  return (
                    <div key={dm.method} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm sm:text-base font-bold text-slate-900 break-words">
                          {dm.method}
                        </span>
                        <span className="text-sm sm:text-base font-bold text-slate-900 tabular-nums shrink-0">
                          {dm.count} {dm.count === 1 ? 'pedido' : 'pedidos'} · {pct.toFixed(0)}%
                        </span>
                      </div>

                      <div className="w-full bg-emerald-950/10 rounded-full h-2.5 overflow-hidden">
                        <div
                          className="bg-[#1b4d3e] h-2.5 rounded-full transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>

                      <div className="text-xs sm:text-sm text-slate-500 tabular-nums">
                        {formatMoney(dm.revenue)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
