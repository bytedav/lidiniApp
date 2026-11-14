import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ReportesSubTab, Product } from '../types';
import { SubTabsNav } from '../components/SubTabsNav';
import {
  IoChevronDownOutline,
  IoCheckmarkSharp,
  IoCubeOutline,
  IoCardOutline,
  IoBicycleOutline,
  IoCartOutline,
  IoDownloadOutline,
  IoSearchOutline,
  IoStatsChartOutline,
  IoRefreshOutline,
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

  // Soporte DD/MM/YYYY [HH:mm...]
  const match = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (match) {
    const [, dd, mm, yyyy] = match;
    const parsed = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `S/ ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDayLabel(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}`;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  orders = [],
  products = [],
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ReportesSubTab>('resumen');
  const [datePreset, setDatePreset] = useState<DatePreset>('todos');
  const [productQuery, setProductQuery] = useState('');
  const [inspectedDay, setInspectedDay] = useState<string | null>(null);

  const todayStr = useMemo(() => toLocalYMD(new Date()), []);
  const thirtyDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toLocalYMD(d);
  }, []);

  const [startDate, setStartDate] = useState(thirtyDaysAgoStr);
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
      }
    };

    if (showStatusPopover) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showStatusPopover]);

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

  // Previous equal-length period comparison for bounded date presets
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

    const revenue = prevValidOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
    const count = prevValidOrders.length;
    const avg = count > 0 ? revenue / count : 0;
    const units = prevValidOrders.reduce(
      (sum, o) =>
        sum +
        (o.items || []).reduce((itemSum: number, item: any) => itemSum + (Number(item.quantity) || 1), 0),
      0
    );
    return { revenue, count, avg, units };
  }, [orders, selectedStatuses, comparisonWindow]);

  const formatDelta = (curr: number, prev: number | undefined): { text: string; tone: 'up' | 'down' | 'neutral' } | null => {
    if (!previousPeriodMetrics || prev === undefined) return null;
    if (prev === 0 && curr === 0) return { text: 'Sin cambios vs período anterior', tone: 'neutral' };
    if (prev === 0 && curr > 0) return { text: '↑ Nuevo vs período anterior', tone: 'up' };
    const pct = ((curr - prev) / prev) * 100;
    if (Math.abs(pct) < 0.05) return { text: '0% vs período anterior', tone: 'neutral' };
    const arrow = pct > 0 ? '↑' : '↓';
    return {
      text: `${arrow} ${Math.abs(pct).toFixed(1)}% vs período anterior`,
      tone: pct > 0 ? 'up' : 'down',
    };
  };

  const validSalesOrders = useMemo(() => {
    return filteredOrders.filter((o) => o.status !== 'Cancelado' && o.status !== 'Rechazado');
  }, [filteredOrders]);

  const cancelledCount = filteredOrders.length - validSalesOrders.length;

  const totalRevenue = useMemo(() => {
    return validSalesOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  }, [validSalesOrders]);

  const salesCount = validSalesOrders.length;
  const avgTicket = salesCount > 0 ? totalRevenue / salesCount : 0;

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

  const totalUnitsSold = useMemo(
    () => productMetrics.reduce((acc, p) => acc + p.quantity, 0),
    [productMetrics]
  );

  const visibleProductMetrics = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return productMetrics;
    return productMetrics.filter(
      (p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  }, [productMetrics, productQuery]);

  // Category sales aggregation
  const categoryMetrics = useMemo(() => {
    const map = new Map<
      string,
      { category: string; quantity: number; revenue: number; productCount: number }
    >();

    productMetrics.forEach((pm) => {
      const cat = pm.category || 'General';
      const existing = map.get(cat) || { category: cat, quantity: 0, revenue: 0, productCount: 0 };
      existing.quantity += pm.quantity;
      existing.revenue += pm.revenue;
      existing.productCount += 1;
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

  // Status distribution for Resumen
  const statusMetrics = useMemo(() => {
    const map = new Map<string, { status: string; count: number; revenue: number }>();
    filteredOrders.forEach((order) => {
      const s = normalizeStatus(order.status);
      const curr = map.get(s) || { status: s, count: 0, revenue: 0 };
      curr.count += 1;
      curr.revenue += Number(order.amount) || 0;
      map.set(s, curr);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count || b.revenue - a.revenue);
  }, [filteredOrders]);

  // Complete timeline trend data for Resumen (fills bounded calendar days cleanly)
  const dailyTrend = useMemo(() => {
    const byDay = new Map<string, { day: string; revenue: number; orders: number }>();
    validSalesOrders.forEach((order) => {
      const dt = parseOrderDate(order);
      if (!dt) return;
      const ymd = toLocalYMD(dt);
      const curr = byDay.get(ymd) || { day: ymd, revenue: 0, orders: 0 };
      curr.revenue += Number(order.amount) || 0;
      curr.orders += 1;
      byDay.set(ymd, curr);
    });

    const buildRangeDays = (startYmd: string, endYmd: string, maxDays: number) => {
      const parseYMD = (ymd: string) => {
        const [y, m, d] = ymd.split('-').map(Number);
        return new Date(y, m - 1, d);
      };
      const s = parseYMD(startYmd);
      const e = parseYMD(endYmd);
      if (isNaN(s.getTime()) || isNaN(e.getTime()) || s > e) return [];
      const totalDays = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
      const offset = totalDays > maxDays ? totalDays - maxDays : 0;
      const cursor = new Date(s);
      cursor.setDate(cursor.getDate() + offset);
      const result: Array<{ day: string; revenue: number; orders: number }> = [];
      while (cursor <= e) {
        const ymd = toLocalYMD(cursor);
        result.push(byDay.get(ymd) || { day: ymd, revenue: 0, orders: 0 });
        cursor.setDate(cursor.getDate() + 1);
      }
      return result;
    };

    if (datePreset === 'hoy') {
      return [byDay.get(todayStr) || { day: todayStr, revenue: 0, orders: 0 }];
    }
    if (datePreset === 'ayer') {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const ymd = toLocalYMD(y);
      return [byDay.get(ymd) || { day: ymd, revenue: 0, orders: 0 }];
    }
    if (datePreset === '7dias') {
      const d7 = new Date();
      d7.setDate(d7.getDate() - 6);
      return buildRangeDays(toLocalYMD(d7), todayStr, 7);
    }
    if (datePreset === '30dias') {
      const d14 = new Date();
      d14.setDate(d14.getDate() - 13);
      return buildRangeDays(toLocalYMD(d14), todayStr, 14);
    }
    if (datePreset === 'custom' && startDate && endDate) {
      const filled = buildRangeDays(startDate, endDate, 14);
      if (filled.length > 0) return filled;
    }

    return Array.from(byDay.values())
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(-14);
  }, [validSalesOrders, datePreset, startDate, endDate, todayStr]);

  const maxDailyRevenue = useMemo(
    () => Math.max(...dailyTrend.map((d) => d.revenue), 1),
    [dailyTrend]
  );

  const presetLabelMap: Record<DatePreset, string> = {
    todos: 'Histórico completo',
    hoy: 'Hoy',
    ayer: 'Ayer',
    '7dias': 'Últimos 7 días',
    '30dias': 'Últimos 30 días',
    custom: `${startDate || '...'} a ${endDate || '...'}`,
  };

  const handleResetFilters = () => {
    setDatePreset('todos');
    setStartDate(thirtyDaysAgoStr);
    setEndDate(todayStr);
    setSelectedStatuses([...ALL_REPORT_STATUSES]);
    setProductQuery('');
  };

  const hasActiveFilter =
    datePreset !== 'todos' || selectedStatuses.length !== ALL_REPORT_STATUSES.length;

  const handleExportCsv = () => {
    if (filteredOrders.length === 0) return;

    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let suffix = activeSubTab;

    if (activeSubTab === 'productos') {
      headers = ['Posicion', 'Producto', 'Categoria', 'Unidades Vendidas', 'Ingresos (PEN)', '% del Total'];
      rows = productMetrics.map((p, idx) => [
        idx + 1,
        p.name,
        p.category,
        p.quantity,
        p.revenue.toFixed(2),
        totalRevenue > 0 ? `${((p.revenue / totalRevenue) * 100).toFixed(1)}%` : '0%',
      ]);
    } else if (activeSubTab === 'categorias') {
      headers = ['Posicion', 'Categoria', 'Productos con Venta', 'Unidades Vendidas', 'Ingresos (PEN)', 'Participacion'];
      rows = categoryMetrics.map((c, idx) => [
        idx + 1,
        c.category,
        c.productCount,
        c.quantity,
        c.revenue.toFixed(2),
        totalRevenue > 0 ? `${((c.revenue / totalRevenue) * 100).toFixed(1)}%` : '0%',
      ]);
    } else if (activeSubTab === 'metodos-pago') {
      headers = ['Metodo de Pago', 'Pedidos', 'Ingresos (PEN)', 'Ticket Promedio (PEN)', '% del Total'];
      rows = paymentMethodMetrics.map((pm) => [
        pm.method,
        pm.count,
        pm.revenue.toFixed(2),
        (pm.count > 0 ? pm.revenue / pm.count : 0).toFixed(2),
        totalRevenue > 0 ? `${((pm.revenue / totalRevenue) * 100).toFixed(1)}%` : '0%',
      ]);
    } else if (activeSubTab === 'metodos-envio') {
      headers = ['Metodo de Envio', 'Pedidos', 'Ingresos (PEN)', 'Ticket Promedio (PEN)', '% del Total'];
      rows = deliveryMethodMetrics.map((dm) => [
        dm.method,
        dm.count,
        dm.revenue.toFixed(2),
        (dm.count > 0 ? dm.revenue / dm.count : 0).toFixed(2),
        totalRevenue > 0 ? `${((dm.revenue / totalRevenue) * 100).toFixed(1)}%` : '0%',
      ]);
    } else {
      headers = ['ID Pedido', 'Fecha', 'Cliente', 'Estado', 'Metodo de Pago', 'Metodo de Envio', 'Total (PEN)'];
      rows = filteredOrders.map((o) => {
        const dt = parseOrderDate(o);
        return [
          o.id || '',
          dt ? toLocalYMD(dt) : o.dateStr || '',
          o.customerName || o.additionalFieldValues?.['Nombre completo'] || '',
          normalizeStatus(o.status),
          o.paymentMethod || o.additionalFieldValues?.['Forma de pago'] || 'No especificado',
          o.deliveryMethod || o.additionalFieldValues?.['Método de entrega'] || 'No especificado',
          (Number(o.amount) || 0).toFixed(2),
        ];
      });
    }

    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((line) => line.map(escapeCsvCell).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `lidini-reporte-${suffix}-${todayStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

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
      const d7 = new Date();
      d7.setDate(d7.getDate() - 6);
      setStartDate(toLocalYMD(d7));
      setEndDate(todayStr);
    } else if (preset === '30dias') {
      setStartDate(thirtyDaysAgoStr);
      setEndDate(todayStr);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-10 space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Reportes
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-slate-500">
            <span className="tabular-nums font-medium text-slate-700">
              {validSalesOrders.length} {validSalesOrders.length === 1 ? 'venta válida' : 'ventas válidas'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {filteredOrders.length} {filteredOrders.length === 1 ? 'pedido total' : 'pedidos totales'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{presetLabelMap[datePreset]}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="no-text-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <IoRefreshOutline className="w-4 h-4" />
              <span>Limpiar filtros</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
            className="no-text-btn inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed text-sm font-semibold text-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <IoDownloadOutline className="w-4 h-4 text-[#1b4d3e]" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* Unified Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 space-y-3 relative z-30">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Segmented Date Presets */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto [&::-webkit-scrollbar]:hidden [scrollbar-width:none] [-ms-overflow-style:none] max-w-full">
            {(
              [
                { id: 'todos', label: 'Histórico' },
                { id: 'hoy', label: 'Hoy' },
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
                  className={`no-text-btn px-3 py-1.5 rounded-md text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] ${
                    isActive
                      ? 'bg-[#1b4d3e] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Custom Date Range + Order Status Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full lg:w-auto">
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 min-w-0">
                <span className="text-xs font-semibold text-slate-500 shrink-0">Desde</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setDatePreset('custom');
                  }}
                  className="bg-transparent text-slate-800 outline-none w-full min-w-0 text-sm! font-medium"
                />
              </label>
              <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 min-w-0">
                <span className="text-xs font-semibold text-slate-500 shrink-0">Hasta</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setDatePreset('custom');
                  }}
                  className="bg-transparent text-slate-800 outline-none w-full min-w-0 text-sm! font-medium"
                />
              </label>
            </div>

            {/* Order status interactive multi-select */}
            <div className="relative w-full sm:w-auto shrink-0" ref={statusPopoverRef}>
              <button
                type="button"
                onClick={() => setShowStatusPopover((v) => !v)}
                className="no-text-btn w-full sm:w-auto min-h-[42px] flex items-center justify-between gap-2 bg-white border border-slate-300 hover:border-slate-400 rounded-lg px-3.5 py-2 text-sm text-slate-800 cursor-pointer font-semibold transition-colors whitespace-nowrap"
              >
                <span className="text-slate-500 font-normal">Estado:</span>
                <span className="truncate">
                  {selectedStatuses.length === ALL_REPORT_STATUSES.length
                    ? 'Todos los estados'
                    : `${selectedStatuses.length} seleccionados`}
                </span>
                <IoChevronDownOutline
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                    showStatusPopover ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showStatusPopover && (
                <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-xl border border-slate-200 z-50 p-4 animate-scale-in">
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
      </div>

      {/* Subtab Navigation Row */}
      <SubTabsNav<ReportesSubTab>
        activeTab={activeSubTab}
        onChange={setActiveSubTab}
        className="no-scrollbar"
        labelClassName="text-[15px] sm:text-base whitespace-nowrap"
        tabs={[
          { id: 'resumen', label: 'Resumen' },
          { id: 'productos', label: 'Productos' },
          { id: 'categorias', label: 'Categorías' },
          { id: 'metodos-pago', label: 'Métodos de pago' },
          { id: 'metodos-envio', label: 'Métodos de envío' },
        ]}
      />

      {/* SUBTAB 1: RESUMEN */}
      {activeSubTab === 'resumen' && (() => {
        const revDelta = formatDelta(totalRevenue, previousPeriodMetrics?.revenue);
        const countDelta = formatDelta(salesCount, previousPeriodMetrics?.count);
        const avgDelta = formatDelta(avgTicket, previousPeriodMetrics?.avg);
        const unitsDelta = formatDelta(totalUnitsSold, previousPeriodMetrics?.units);

        const deltaColor = (tone: 'up' | 'down' | 'neutral') =>
          tone === 'up'
            ? 'text-[#1b4d3e] font-semibold'
            : tone === 'down'
              ? 'text-rose-600 font-semibold'
              : 'text-slate-500';

        return (
          <div className="space-y-5">
            {/* 4-column flat KPI strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-sm font-medium text-slate-500">Total ingresado</div>
                <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formatMoney(totalRevenue)}
                </div>
                <div
                  className={`mt-1.5 text-xs tabular-nums ${
                    revDelta ? deltaColor(revDelta.tone) : 'text-slate-500'
                  }`}
                >
                  {revDelta
                    ? revDelta.text
                    : `En ${salesCount} ${salesCount === 1 ? 'orden válida' : 'órdenes válidas'}`}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-sm font-medium text-slate-500">Cantidad de ventas</div>
                <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {salesCount}
                </div>
                <div
                  className={`mt-1.5 text-xs tabular-nums ${
                    countDelta ? deltaColor(countDelta.tone) : 'text-slate-500'
                  }`}
                >
                  {countDelta
                    ? countDelta.text
                    : `${cancelledCount} ${
                        cancelledCount === 1 ? 'cancelado o rechazado' : 'cancelados o rechazados'
                      }`}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-sm font-medium text-slate-500">Ticket promedio</div>
                <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formatMoney(avgTicket)}
                </div>
                <div
                  className={`mt-1.5 text-xs tabular-nums ${
                    avgDelta ? deltaColor(avgDelta.tone) : 'text-slate-500'
                  }`}
                >
                  {avgDelta ? avgDelta.text : 'Promedio por pedido válido'}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-sm font-medium text-slate-500">Artículos vendidos</div>
                <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {totalUnitsSold}
                </div>
                <div
                  className={`mt-1.5 text-xs tabular-nums ${
                    unitsDelta ? deltaColor(unitsDelta.tone) : 'text-slate-500'
                  }`}
                >
                  {unitsDelta
                    ? unitsDelta.text
                    : `En ${productMetrics.length} ${
                        productMetrics.length === 1 ? 'producto' : 'productos'
                      }`}
                </div>
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center space-y-3">
                <IoStatsChartOutline className="w-11 h-11 mx-auto text-slate-300" />
                <div className="space-y-1">
                  <p className="text-base font-bold text-slate-900">
                    No hay ventas registradas en este filtro
                  </p>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    Los pedidos que coincidan con el rango de fechas y estados aparecerán aquí con su evolución, productos y medios de pago.
                  </p>
                </div>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="no-text-btn inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1b4d3e] hover:bg-[#164034] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Ver todo el histórico
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Middle Row: Daily Revenue Timeline + Order Status Breakdown */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Evolución de ingresos
                        </h2>
                        <p className="text-sm text-slate-500">
                          {dailyTrend.length === 1
                            ? 'Detalle del día seleccionado'
                            : `Serie de ${dailyTrend.length} días dentro del período`}
                        </p>
                      </div>
                      <div className="text-sm font-semibold text-[#1b4d3e] tabular-nums">
                        {(() => {
                          const selectedTrend =
                            dailyTrend.find((d) => d.day === inspectedDay) || null;
                          if (selectedTrend) {
                            return (
                              <span>
                                {formatShortDayLabel(selectedTrend.day)} ·{' '}
                                {formatMoney(selectedTrend.revenue)} ({selectedTrend.orders}{' '}
                                {selectedTrend.orders === 1 ? 'pedido' : 'pedidos'})
                              </span>
                            );
                          }
                          return <span>Pico diario: {formatMoney(maxDailyRevenue)}</span>;
                        })()}
                      </div>
                    </div>

                    <div className="relative pt-2">
                      <div className="pointer-events-none absolute inset-x-0 top-2 bottom-8 flex flex-col justify-between">
                        <div className="border-t border-dashed border-slate-100" />
                        <div className="border-t border-dashed border-slate-100" />
                        <div className="border-t border-slate-200" />
                      </div>

                      <div className="relative z-10 flex items-end gap-1.5 sm:gap-2.5 h-44 overflow-x-auto [&::-webkit-scrollbar]:hidden [scrollbar-width:none] [-ms-overflow-style:none]">
                        {dailyTrend.map((d) => {
                          const hasSales = d.revenue > 0;
                          const heightPct = hasSales
                            ? Math.max(10, Math.round((d.revenue / maxDailyRevenue) * 100))
                            : 3;
                          const isInspected = inspectedDay === d.day;
                          return (
                            <button
                              key={d.day}
                              type="button"
                              onMouseEnter={() => setInspectedDay(d.day)}
                              onMouseLeave={() => setInspectedDay(null)}
                              onClick={() =>
                                setInspectedDay((prev) => (prev === d.day ? null : d.day))
                              }
                              className="no-text-btn flex-1 min-w-[34px] max-w-[84px] h-full flex flex-col justify-end items-center gap-2 group cursor-pointer focus:outline-none"
                              aria-label={`${formatShortDayLabel(d.day)}: ${formatMoney(d.revenue)}`}
                            >
                              <div className="w-full flex-1 flex items-end justify-center">
                                <div
                                  className={`w-full max-w-[32px] rounded-t-md transition-colors ${
                                    !hasSales
                                      ? isInspected
                                        ? 'bg-slate-300'
                                        : 'bg-slate-200'
                                      : isInspected
                                        ? 'bg-[#1b4d3e]'
                                        : 'bg-[#1b4d3e]/80 group-hover:bg-[#1b4d3e]'
                                  }`}
                                  style={{ height: `${heightPct}%` }}
                                />
                              </div>
                              <span
                                className={`text-xs tabular-nums transition-colors ${
                                  isInspected ? 'text-[#1b4d3e] font-bold' : 'text-slate-500'
                                }`}
                              >
                                {formatShortDayLabel(d.day)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Order Status Distribution */}
                  <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
                    <div className="pb-3 border-b border-slate-100 flex items-baseline justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900">Estado de pedidos</h2>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {filteredOrders.length}{' '}
                        {filteredOrders.length === 1 ? 'pedido' : 'pedidos'}
                      </span>
                    </div>

                    <div className="pt-3.5 space-y-3 flex-1">
                      {statusMetrics.map((sm) => {
                        const pct =
                          filteredOrders.length > 0
                            ? (sm.count / filteredOrders.length) * 100
                            : 0;
                        const isCancelled =
                          sm.status === 'Cancelado' || sm.status === 'Rechazado';
                        return (
                          <div key={sm.status} className="space-y-1">
                            <div className="flex items-baseline justify-between gap-2 text-sm">
                              <span className="font-semibold text-slate-800 truncate">
                                {sm.status}
                              </span>
                              <span className="tabular-nums text-slate-700 shrink-0">
                                {sm.count} · {pct.toFixed(0)}%
                              </span>
                            </div>
                            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                              <div
                                className={`h-1.5 rounded-full transition-all ${
                                  isCancelled ? 'bg-rose-500' : 'bg-[#1b4d3e]'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

              {/* 2-Column Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Top Products */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <h2 className="text-base font-bold text-slate-900">
                      Productos más vendidos
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('productos')}
                      className="no-text-btn text-sm font-semibold text-[#1b4d3e] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Ver todos →
                    </button>
                  </div>

                  {productMetrics.length === 0 ? (
                    <p className="py-8 text-sm text-slate-500 text-center">
                      Sin desglose de productos en estos pedidos.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {productMetrics.slice(0, 5).map((p, idx) => (
                        <div
                          key={p.name}
                          className="py-3 flex items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-md text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5 ${
                                idx === 0
                                  ? 'bg-[#eff7f3] text-[#1b4d3e]'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 line-clamp-2 leading-snug">
                                {p.name}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {p.category}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-sm font-bold text-slate-900 tabular-nums">
                              {formatMoney(p.revenue)}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {p.quantity} {p.quantity === 1 ? 'vendido' : 'vendidos'}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Payment & Delivery Summary */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col space-y-5">
                  <div>
                    <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                      <h2 className="text-base font-bold text-slate-900">
                        Métodos de pago
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveSubTab('metodos-pago')}
                        className="no-text-btn text-sm font-semibold text-[#1b4d3e] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Ver detalle →
                      </button>
                    </div>
                    <div className="pt-3 space-y-3">
                      {paymentMethodMetrics.slice(0, 4).map((pm) => {
                        const pct = totalRevenue > 0 ? (pm.revenue / totalRevenue) * 100 : 0;
                        return (
                          <div key={pm.method} className="space-y-1.5">
                            <div className="flex items-baseline justify-between gap-2 text-sm">
                              <span className="font-semibold text-slate-800 truncate">
                                {pm.method}
                              </span>
                              <span className="tabular-nums text-slate-700 shrink-0">
                                {pm.count} {pm.count === 1 ? 'pedido' : 'pedidos'} · {pct.toFixed(0)}%
                              </span>
                            </div>
                            <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                              <div
                                className="bg-[#1b4d3e] h-2 rounded-full transition-all"
                                style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                              />
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {formatMoney(pm.revenue)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {deliveryMethodMetrics.length > 0 && (
                    <div className="pt-4 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <h3 className="text-sm font-bold text-slate-900">
                          Métodos de envío
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveSubTab('metodos-envio')}
                          className="no-text-btn text-xs font-semibold text-[#1b4d3e] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Ver detalle →
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {deliveryMethodMetrics.slice(0, 3).map((dm) => {
                          const pct = totalRevenue > 0 ? (dm.revenue / totalRevenue) * 100 : 0;
                          return (
                            <div key={dm.method} className="flex items-center justify-between gap-3 text-sm">
                              <span className="font-medium text-slate-700 truncate">
                                {dm.method}
                              </span>
                              <span className="tabular-nums text-slate-900 font-semibold shrink-0">
                                {dm.count} · {pct.toFixed(0)}% · {formatMoney(dm.revenue)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
        );
      })()}

      {/* SUBTAB 2: PRODUCTOS */}
      {activeSubTab === 'productos' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Productos más vendidos
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-slate-500 tabular-nums">
                <span>
                  {productMetrics.length} {productMetrics.length === 1 ? 'producto' : 'productos'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {totalUnitsSold} {totalUnitsSold === 1 ? 'unidad vendida' : 'unidades vendidas'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatMoney(totalRevenue)}</span>
              </div>
            </div>

            {productMetrics.length > 0 && (
              <div className="relative w-full sm:w-64">
                <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Buscar producto o categoría..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 focus:border-[#1b4d3e] focus:bg-white rounded-lg text-sm! text-slate-800 outline-none transition-colors"
                />
              </div>
            )}
          </div>

          {productMetrics.length === 0 ? (
            <div className="py-14 px-6 text-center text-slate-500 space-y-2">
              <IoCubeOutline className="w-11 h-11 mx-auto text-slate-300" />
              <p className="text-base font-semibold text-slate-800">
                No se registraron ventas de productos en este período.
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Amplía el rango de fechas o selecciona más estados de pedido para ver el ranking.
              </p>
            </div>
          ) : visibleProductMetrics.length === 0 ? (
            <div className="py-12 px-6 text-center text-slate-500 space-y-2">
              <p className="text-sm font-semibold text-slate-700">
                No hay productos que coincidan con “{productQuery}”.
              </p>
              <button
                type="button"
                onClick={() => setProductQuery('')}
                className="no-text-btn text-sm font-semibold text-[#1b4d3e] hover:underline cursor-pointer"
              >
                Limpiar búsqueda
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-3 px-4 text-center w-14">#</th>
                      <th className="py-3 px-4">Producto</th>
                      <th className="py-3 px-4">Categoría</th>
                      <th className="py-3 px-4 text-right">Vendidos</th>
                      <th className="py-3 px-4 text-right">Ingresos</th>
                      <th className="py-3 px-4 text-right w-44">Participación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
                    {visibleProductMetrics.map((p, idx) => {
                      const pct = totalRevenue > 0 ? (p.revenue / totalRevenue) * 100 : 0;
                      return (
                        <tr key={p.name} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4 text-center tabular-nums font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-slate-900">
                            {p.name}
                          </td>
                          <td className="py-3.5 px-4 text-slate-500">
                            {p.category}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-slate-800">
                            {p.quantity}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums font-bold text-slate-900">
                            {formatMoney(p.revenue)}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-2.5">
                              <div className="w-20 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                <div
                                  className="bg-[#1b4d3e] h-1.5 rounded-full"
                                  style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                                />
                              </div>
                              <span className="tabular-nums font-semibold text-slate-800 w-12 text-right">
                                {pct.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked List */}
              <div className="md:hidden divide-y divide-slate-100">
                {visibleProductMetrics.map((p, idx) => {
                  const pct = totalRevenue > 0 ? (p.revenue / totalRevenue) * 100 : 0;
                  return (
                    <div key={p.name} className="p-4 space-y-2.5">
                      <div className="flex items-start gap-3">
                        <span
                          className={`w-7 h-7 rounded-lg tabular-nums text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                            idx === 0
                              ? 'bg-[#eff7f3] text-[#1b4d3e]'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-slate-900 leading-snug break-words">
                            {p.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {p.category}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 pl-10 text-sm">
                        <span className="text-slate-600 font-medium tabular-nums">
                          {p.quantity} {p.quantity === 1 ? 'vendido' : 'vendidos'} · {pct.toFixed(1)}%
                        </span>
                        <span className="tabular-nums font-bold text-slate-900">
                          {formatMoney(p.revenue)}
                        </span>
                      </div>

                      <div className="pl-10">
                        <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-[#1b4d3e] h-1.5 rounded-full"
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* SUBTAB 3: CATEGORÍAS */}
      {activeSubTab === 'categorias' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Categorías más vendidas
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-slate-500 tabular-nums">
              <span>
                {categoryMetrics.length} {categoryMetrics.length === 1 ? 'categoría activa' : 'categorías activas'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {totalUnitsSold} {totalUnitsSold === 1 ? 'unidad vendida' : 'unidades vendidas'}
              </span>
            </div>
          </div>

          {categoryMetrics.length === 0 ? (
            <div className="py-14 px-6 text-center text-slate-500 space-y-2">
              <IoCartOutline className="w-11 h-11 mx-auto text-slate-300" />
              <p className="text-base font-semibold text-slate-800">
                No se registraron ventas por categoría en este período.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-3 px-4 text-center w-14">#</th>
                      <th className="py-3 px-4">Categoría</th>
                      <th className="py-3 px-4 text-right">Productos</th>
                      <th className="py-3 px-4 text-right">Vendidos</th>
                      <th className="py-3 px-4 text-right">Ingresos</th>
                      <th className="py-3 px-4 text-right w-48">Participación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
                    {categoryMetrics.map((c, idx) => {
                      const pct = totalRevenue > 0 ? (c.revenue / totalRevenue) * 100 : 0;
                      return (
                        <tr key={c.category} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4 text-center tabular-nums font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-slate-900">
                            {c.category}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums text-slate-600">
                            {c.productCount}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-slate-800">
                            {c.quantity}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums font-bold text-slate-900">
                            {formatMoney(c.revenue)}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-2.5">
                              <div className="w-24 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                <div
                                  className="bg-[#1b4d3e] h-1.5 rounded-full"
                                  style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                                />
                              </div>
                              <span className="tabular-nums font-semibold text-slate-800 w-12 text-right">
                                {pct.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked List */}
              <div className="md:hidden divide-y divide-slate-100">
                {categoryMetrics.map((c, idx) => {
                  const pct = totalRevenue > 0 ? (c.revenue / totalRevenue) * 100 : 0;
                  return (
                    <div key={c.category} className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg tabular-nums text-xs font-bold flex items-center justify-center shrink-0 ${
                              idx === 0
                                ? 'bg-[#eff7f3] text-[#1b4d3e]'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {c.category}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {c.productCount} {c.productCount === 1 ? 'producto' : 'productos'} · {c.quantity}{' '}
                              {c.quantity === 1 ? 'vendido' : 'vendidos'}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm tabular-nums font-bold text-slate-900">
                            {formatMoney(c.revenue)}
                          </div>
                          <div className="text-xs tabular-nums text-slate-500">
                            {pct.toFixed(1)}%
                          </div>
                        </div>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div
                          className="bg-[#1b4d3e] h-1.5 rounded-full"
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* SUBTAB 4: MÉTODOS DE PAGO */}
      {activeSubTab === 'metodos-pago' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Métodos de pago
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Distribución de pedidos e ingresos según forma de pago elegida por tus clientes.
            </p>
          </div>

          {paymentMethodMetrics.length === 0 ? (
            <div className="py-14 px-6 text-center text-slate-500 space-y-2">
              <IoCardOutline className="w-11 h-11 mx-auto text-slate-300" />
              <p className="text-base font-semibold text-slate-800">
                No se registraron pedidos en este período.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {paymentMethodMetrics.map((pm) => {
                const pct = totalRevenue > 0 ? (pm.revenue / totalRevenue) * 100 : 0;
                const methodAvg = pm.count > 0 ? pm.revenue / pm.count : 0;
                return (
                  <div key={pm.method} className="p-4 sm:p-5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                      <span className="text-base font-bold text-slate-900 break-words">
                        {pm.method}
                      </span>
                      <div className="flex items-baseline gap-2 text-sm text-slate-600 tabular-nums">
                        <span>
                          {pm.count} {pm.count === 1 ? 'pedido' : 'pedidos'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-900">{pct.toFixed(1)}%</span>
                      </div>
                    </div>

                    <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-[#1b4d3e] h-2.5 rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="tabular-nums font-bold text-slate-900">
                        {formatMoney(pm.revenue)}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        Ticket promedio: {formatMoney(methodAvg)}
                      </span>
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
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Métodos de envío
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Volumen de pedidos e ingresos entre retiro en local y envío a domicilio.
            </p>
          </div>

          {deliveryMethodMetrics.length === 0 ? (
            <div className="py-14 px-6 text-center text-slate-500 space-y-2">
              <IoBicycleOutline className="w-11 h-11 mx-auto text-slate-300" />
              <p className="text-base font-semibold text-slate-800">
                No se registraron pedidos en este período.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {deliveryMethodMetrics.map((dm) => {
                const pct = totalRevenue > 0 ? (dm.revenue / totalRevenue) * 100 : 0;
                const methodAvg = dm.count > 0 ? dm.revenue / dm.count : 0;
                return (
                  <div key={dm.method} className="p-4 sm:p-5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                      <span className="text-base font-bold text-slate-900 break-words">
                        {dm.method}
                      </span>
                      <div className="flex items-baseline gap-2 text-sm text-slate-600 tabular-nums">
                        <span>
                          {dm.count} {dm.count === 1 ? 'pedido' : 'pedidos'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-900">{pct.toFixed(1)}%</span>
                      </div>
                    </div>

                    <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-[#1b4d3e] h-2.5 rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="tabular-nums font-bold text-slate-900">
                        {formatMoney(dm.revenue)}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        Ticket promedio: {formatMoney(methodAvg)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
