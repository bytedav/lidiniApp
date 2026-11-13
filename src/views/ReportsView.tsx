import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ReportesSubTab, Product } from '../types';
import { SubTabsNav } from '../components/SubTabsNav';
import { 
  IoHelpCircleOutline, 
  IoChevronDownOutline, 
  IoCheckmarkSharp,
  IoTrendingUpOutline,
  IoReceiptOutline,
  IoCartOutline,
  IoCubeOutline,
  IoCardOutline,
  IoBicycleOutline,
  IoCalendarOutline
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

const REPORT_STATUS_PASTEL_BG: Record<string, string> = {
  Histórico: 'bg-[#edf1f6] hover:bg-[#e1e7ef]',
  Pendiente: 'bg-[#fef5e4] hover:bg-[#fde9c9]',
  Confirmado: 'bg-[#e6f6ec] hover:bg-[#d2eedd]',
  Cobrados: 'bg-[#eaf5fd] hover:bg-[#d7ecfb]',
  Enviado: 'bg-[#f3edf7] hover:bg-[#e8ddf1]',
  Entregado: 'bg-[#e5f6f4] hover:bg-[#d0ede9]',
  Cancelado: 'bg-[#fff0e5] hover:bg-[#ffe1cc]',
  Rechazado: 'bg-[#fdebed] hover:bg-[#fad6da]',
};

interface ReportsViewProps {
  orders?: any[];
  products?: Product[];
  categories?: string[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({ 
  orders = [],
  products = [],
  categories = []
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ReportesSubTab>('resumen');
  const [datePreset, setDatePreset] = useState<'todos' | 'hoy' | 'ayer' | '7dias' | '30dias'>('todos');
  
  // Format today / 30 days ago as YYYY-MM-DD
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const thirtyDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  }, []);

  const [startDate, setStartDate] = useState(thirtyDaysAgoStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [showStatusPopover, setShowStatusPopover] = useState(false);
  const statusPopoverRef = useRef<HTMLDivElement>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([...ALL_REPORT_STATUSES]);

  // Close popover when clicking outside or pressing Escape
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

  // Helper to normalize status comparison
  const normalizeStatus = (statusStr: string): string => {
    if (!statusStr) return 'Pendiente';
    if (statusStr === 'Cobrado') return 'Cobrados';
    return statusStr;
  };

  // Filter orders by date range and selected status
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      // 1. Status filter
      const normStatus = normalizeStatus(order.status);
      const isStatusMatch = selectedStatuses.includes(normStatus) || selectedStatuses.includes(order.status);
      if (!isStatusMatch) return false;

      // 2. Date filter
      if (datePreset === 'todos') {
        return true;
      }

      let orderDate: Date | null = null;
      if (order.createdAt) {
        orderDate = new Date(order.createdAt);
      } else if (order.dateStr) {
        orderDate = new Date(order.dateStr);
      }

      if (!orderDate || isNaN(orderDate.getTime())) {
        return true; // Si no tiene fecha parseable, incluir por defecto
      }

      const orderDayStr = orderDate.toISOString().split('T')[0];

      if (datePreset === 'hoy') {
        return orderDayStr === todayStr;
      }
      if (datePreset === 'ayer') {
        const y = new Date();
        y.setDate(y.getDate() - 1);
        const yesterdayStr = y.toISOString().split('T')[0];
        return orderDayStr === yesterdayStr;
      }
      if (datePreset === '7dias') {
        const d7 = new Date();
        d7.setDate(d7.getDate() - 7);
        return orderDate >= d7;
      }
      if (datePreset === '30dias') {
        const d30 = new Date();
        d30.setDate(d30.getDate() - 30);
        return orderDate >= d30;
      }

      // Rango personalizado
      if (startDate && orderDayStr < startDate) return false;
      if (endDate && orderDayStr > endDate) return false;

      return true;
    });
  }, [orders, selectedStatuses, datePreset, startDate, endDate, todayStr]);

  // Dynamic Metrics computed from filtered orders
  const validSalesOrders = useMemo(() => {
    return filteredOrders.filter((o) => o.status !== 'Cancelado' && o.status !== 'Rechazado');
  }, [filteredOrders]);

  const totalRevenue = useMemo(() => {
    return validSalesOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  }, [validSalesOrders]);

  const salesCount = validSalesOrders.length;
  const avgTicket = salesCount > 0 ? (totalRevenue / salesCount).toFixed(2) : '0.00';

  // Product sales aggregation
  const productMetrics = useMemo(() => {
    const map = new Map<string, { name: string; quantity: number; revenue: number; category: string }>();

    validSalesOrders.forEach((order) => {
      (order.items || []).forEach((item: any) => {
        const pName = item.name || 'Producto';
        const qty = Number(item.quantity) || 1;
        const rev = (Number(item.price) || 0) * qty;

        // Try to match product category
        const matchedProd = products.find((p) => p.name.toLowerCase() === pName.toLowerCase());
        const cat = matchedProd?.category || 'General';

        const existing = map.get(pName) || { name: pName, quantity: 0, revenue: 0, category: cat };
        existing.quantity += qty;
        existing.revenue += rev;
        map.set(pName, existing);
      });
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [validSalesOrders, products]);

  // Category sales aggregation
  const categoryMetrics = useMemo(() => {
    const map = new Map<string, { category: string; quantity: number; revenue: number; orderCount: number }>();

    productMetrics.forEach((pm) => {
      const cat = pm.category || 'General';
      const existing = map.get(cat) || { category: cat, quantity: 0, revenue: 0, orderCount: 0 };
      existing.quantity += pm.quantity;
      existing.revenue += pm.revenue;
      existing.orderCount += 1;
      map.set(cat, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [productMetrics]);

  // Payment methods aggregation
  const paymentMethodMetrics = useMemo(() => {
    const map = new Map<string, { method: string; count: number; revenue: number }>();

    validSalesOrders.forEach((order) => {
      const method = order.paymentMethod || order.additionalFieldValues?.['Forma de pago'] || 'No especificado';
      const existing = map.get(method) || { method, count: 0, revenue: 0 };
      existing.count += 1;
      existing.revenue += Number(order.amount) || 0;
      map.set(method, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [validSalesOrders]);

  // Delivery methods aggregation
  const deliveryMethodMetrics = useMemo(() => {
    const map = new Map<string, { method: string; count: number; revenue: number }>();

    validSalesOrders.forEach((order) => {
      const method = order.deliveryMethod || order.additionalFieldValues?.['Método de entrega'] || 'No especificado';
      const existing = map.get(method) || { method, count: 0, revenue: 0 };
      existing.count += 1;
      existing.revenue += Number(order.amount) || 0;
      map.set(method, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [validSalesOrders]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Reportes y Estadísticas
          </h1>
        </div>
      </div>

      {/* Top Filter Container - relative and z-30 without overflow-hidden */}
      <div className="bg-[#f8fafc] border border-slate-200/80 rounded-xl p-3 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 relative z-30 shadow-2xs">
        {/* Preset buttons & dates */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 w-full md:w-auto">
          <div className="inline-flex rounded-md shadow-2xs max-w-full overflow-x-auto shrink-0 bg-white">
            <button
              onClick={() => {
                setDatePreset('todos');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-l-md border transition-colors cursor-pointer shrink-0 ${
                datePreset === 'todos'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Histórico
            </button>
            <button
              onClick={() => {
                setDatePreset('hoy');
                setStartDate(todayStr);
                setEndDate(todayStr);
              }}
              className={`px-3 py-1.5 text-xs font-semibold border-t border-b border-r transition-colors cursor-pointer shrink-0 ${
                datePreset === 'hoy'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Hoy
            </button>
            <button
              onClick={() => {
                setDatePreset('ayer');
                const y = new Date();
                y.setDate(y.getDate() - 1);
                const yesterdayStr = y.toISOString().split('T')[0];
                setStartDate(yesterdayStr);
                setEndDate(yesterdayStr);
              }}
              className={`px-3 py-1.5 text-xs font-semibold border-t border-b border-r transition-colors cursor-pointer shrink-0 ${
                datePreset === 'ayer'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Ayer
            </button>
            <button
              onClick={() => {
                setDatePreset('7dias');
                const d7 = new Date();
                d7.setDate(d7.getDate() - 7);
                setStartDate(d7.toISOString().split('T')[0]);
                setEndDate(todayStr);
              }}
              className={`px-3 py-1.5 text-xs font-semibold border-t border-b border-r transition-colors cursor-pointer shrink-0 ${
                datePreset === '7dias'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Últimos 7 días
            </button>
            <button
              onClick={() => {
                setDatePreset('30dias');
                setStartDate(thirtyDaysAgoStr);
                setEndDate(todayStr);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-r-md border transition-colors cursor-pointer shrink-0 ${
                datePreset === '30dias'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Últimos 30 días
            </button>
          </div>

          {/* Date range pickers */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs font-medium text-slate-700 w-full sm:w-auto">
            <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
              <span className="text-slate-500 shrink-0">Desde</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDatePreset('30dias'); // Set custom
                }}
                className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs text-slate-800 outline-none min-w-0"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
              <span className="text-slate-500 shrink-0">Hasta</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDatePreset('30dias'); // Set custom
                }}
                className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs text-slate-800 outline-none min-w-0"
              />
            </div>
          </div>
        </div>

        {/* Order status interactive multi-select trigger and popover */}
        <div className="relative w-full md:w-auto" ref={statusPopoverRef}>
          <button
            type="button"
            onClick={() => setShowStatusPopover(!showStatusPopover)}
            className="w-full md:w-auto flex items-center justify-between gap-2 bg-white border border-slate-300 rounded px-3 py-1.5 text-xs text-slate-800 outline-none cursor-pointer font-semibold shadow-2xs hover:border-slate-400"
          >
            <span className="text-slate-500 font-normal">Estado:</span>
            <span className="truncate">
              {selectedStatuses.length === ALL_REPORT_STATUSES.length
                ? 'Todos los estados'
                : `${selectedStatuses.length} seleccionados`}
            </span>
            <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${showStatusPopover ? 'rotate-180' : ''}`} />
          </button>

          {/* Multi-Select Popover */}
          {showStatusPopover && (
            <div className="absolute left-0 md:left-auto md:right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl border-2 border-emerald-500 z-50 p-4 animate-scale-in">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
                <span className="text-xs font-bold text-slate-900">
                  Filtrar por estado del pedido
                </span>
                <button
                  type="button"
                  onClick={handleSelectAllStatuses}
                  className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 cursor-pointer"
                >
                  {selectedStatuses.length === ALL_REPORT_STATUSES.length ? 'Desmarcar todos' : 'Seleccionar todos'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {ALL_REPORT_STATUSES.map((status) => {
                  const isChecked = selectedStatuses.includes(status);
                  return (
                    <div
                      key={status}
                      onClick={() => toggleStatus(status)}
                      className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors ${REPORT_STATUS_PASTEL_BG[status] || 'bg-[#eff7f2] hover:bg-[#e4f2ea]'}`}
                    >
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition-colors ${
                          isChecked
                            ? 'bg-[#1b4d3e] text-white'
                            : 'border border-slate-300 bg-white'
                        }`}
                      >
                        {isChecked && <IoCheckmarkSharp className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <span className="font-semibold text-slate-800 text-[11px]">
                        {status}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-medium">
                <span>{selectedStatuses.length} de {ALL_REPORT_STATUSES.length} estados</span>
                <span>{filteredOrders.length} pedidos encontrados</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Subtab Navigation Row */}
      <SubTabsNav<ReportesSubTab>
        activeTab={activeSubTab}
        onChange={setActiveSubTab}
        tabs={[
          { id: 'resumen', label: 'Resumen' },
          { id: 'productos', label: 'Productos más vendidos' },
          { id: 'categorias', label: 'Categorías' },
          { id: 'metodos-pago', label: 'Métodos de pago' },
          { id: 'metodos-envio', label: 'Métodos de entrega' },
        ]}
      />

      {/* SUBTAB 1: RESUMEN */}
      {activeSubTab === 'resumen' && (
        <div className="space-y-6">
          <div className="bg-[#eff7f3] border border-[#d8eae0] rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Resumen del período seleccionado
              </h2>
              <span className="text-xs text-slate-600 font-medium">
                {validSalesOrders.length} ventas válidas ({filteredOrders.length} pedidos en total)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Total ingresado */}
              <div className="bg-white rounded-lg p-4 border border-slate-200/80 shadow-2xs">
                <div className="flex items-center gap-1 text-xs text-slate-600 mb-2">
                  <span>Total ingresado</span>
                  <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" title="Suma total de órdenes válidas (excluye cancelados y rechazados)" />
                </div>
                <div className="text-2xl font-black text-slate-900 font-mono">
                  S/ {totalRevenue.toFixed(2)}
                </div>
              </div>

              {/* Cantidad de ventas */}
              <div className="bg-white rounded-lg p-4 border border-slate-200/80 shadow-2xs">
                <div className="flex items-center gap-1 text-xs text-slate-600 mb-2">
                  <span>Cantidad de ventas</span>
                  <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                </div>
                <div className="text-2xl font-black text-slate-900 font-mono">
                  {salesCount}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  {filteredOrders.length - salesCount} cancelados/rechazados
                </div>
              </div>

              {/* Ticket promedio */}
              <div className="bg-white rounded-lg p-4 border border-slate-200/80 shadow-2xs">
                <div className="flex items-center gap-1 text-xs text-slate-600 mb-2">
                  <span>Ticket promedio</span>
                  <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                </div>
                <div className="text-2xl font-black text-slate-900 font-mono">
                  S/ {avgTicket}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Promedio por orden cobrada</div>
              </div>

              {/* Unidades vendidas */}
              <div className="bg-white rounded-lg p-4 border border-slate-200/80 shadow-2xs">
                <div className="flex items-center gap-1 text-xs text-slate-600 mb-2">
                  <span>Artículos despachados</span>
                  <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                </div>
                <div className="text-2xl font-black text-slate-900 font-mono">
                  {productMetrics.reduce((acc, p) => acc + p.quantity, 0)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  En {productMetrics.length} productos diferentes
                </div>
              </div>
            </div>
          </div>

          {/* Quick breakdown preview in Resumen */}
          {productMetrics.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Top Products */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                <h3 className="font-bold text-sm text-slate-900 mb-3 flex items-center justify-between">
                  <span>Top productos más vendidos</span>
                  <button onClick={() => setActiveSubTab('productos')} className="text-xs text-emerald-800 hover:underline">
                    Ver todos →
                  </button>
                </h3>
                <div className="space-y-2.5 text-xs">
                  {productMetrics.slice(0, 5).map((p, idx) => (
                    <div key={p.name} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-slate-100 font-bold text-slate-700 flex items-center justify-center text-[11px]">
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-slate-800 truncate max-w-[200px]">{p.name}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-slate-400 block">{p.quantity} unid.</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Top Payment Methods */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                <h3 className="font-bold text-sm text-slate-900 mb-3 flex items-center justify-between">
                  <span>Métodos de pago utilizados</span>
                  <button onClick={() => setActiveSubTab('metodos-pago')} className="text-xs text-emerald-800 hover:underline">
                    Ver detalle →
                  </button>
                </h3>
                <div className="space-y-2.5 text-xs">
                  {paymentMethodMetrics.map((pm) => {
                    const pct = totalRevenue > 0 ? ((pm.revenue / totalRevenue) * 100).toFixed(1) : '0';
                    return (
                      <div key={pm.method} className="space-y-1">
                        <div className="flex items-center justify-between font-semibold text-slate-800">
                          <span>{pm.method}</span>
                          <span className="font-mono">({pct}%)</span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div className="bg-[#1b4d3e] h-2 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: PRODUCTOS MÁS VENDIDOS */}
      {activeSubTab === 'productos' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Ranking de productos más vendidos
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Calculado a partir de {validSalesOrders.length} pedidos válidos en este período.
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-full border border-emerald-200">
              {productMetrics.length} productos con ventas
            </span>
          </div>

          {productMetrics.length === 0 ? (
            <div className="py-16 text-center text-slate-500 space-y-2">
              <IoCubeOutline className="w-12 h-12 mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">No se registraron ventas de productos en este período.</p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Prueba ampliando el rango de fechas en la parte superior o cambiando los filtros de estado del pedido.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 text-center w-12">#</th>
                    <th className="py-3 px-4">Producto</th>
                    <th className="py-3 px-4">Categoría</th>
                    <th className="py-3 px-4 text-center">Unidades Vendidas</th>
                    <th className="py-3 px-4 text-right">Ingresos (S/)</th>
                    <th className="py-3 px-4 text-right">% del Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {productMetrics.map((p, idx) => {
                    const pct = totalRevenue > 0 ? ((p.revenue / totalRevenue) * 100).toFixed(1) : '0';
                    return (
                      <tr key={p.name} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3.5 px-4 text-center font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          {p.name}
                        </td>
                        <td className="py-3.5 px-4 text-slate-500">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[11px] font-medium">
                            {p.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-800">
                          {p.quantity}
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-slate-900 font-mono">
                          S/ {p.revenue.toFixed(2)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-emerald-800">
                          {pct}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: CATEGORÍAS */}
      {activeSubTab === 'categorias' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Rendimiento de ventas por categoría
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ventas agregadas por clasificación de producto.
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-full border border-emerald-200">
              {categoryMetrics.length} categorías activas
            </span>
          </div>

          {categoryMetrics.length === 0 ? (
            <div className="py-16 text-center text-slate-500 space-y-2">
              <IoCartOutline className="w-12 h-12 mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">No se registraron ventas en ninguna categoría para este período.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Categoría</th>
                    <th className="py-3 px-4 text-center">Productos con Venta</th>
                    <th className="py-3 px-4 text-center">Unidades Totales</th>
                    <th className="py-3 px-4 text-right">Total Ingresos (S/)</th>
                    <th className="py-3 px-4 text-right">Participación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {categoryMetrics.map((c) => {
                    const pct = totalRevenue > 0 ? ((c.revenue / totalRevenue) * 100).toFixed(1) : '0';
                    return (
                      <tr key={c.category} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          {c.category}
                        </td>
                        <td className="py-3.5 px-4 text-center text-slate-600">
                          {c.orderCount}
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-800">
                          {c.quantity}
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-slate-900 font-mono">
                          S/ {c.revenue.toFixed(2)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-emerald-800">
                          {pct}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 4: MÉTODOS DE PAGO */}
      {activeSubTab === 'metodos-pago' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Desglose de pedidos por método de pago
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Comportamiento de pagos elegidos por tus clientes (Efectivo, Yape/Plin, Transferencia o A coordinar).
              </p>
            </div>
          </div>

          {paymentMethodMetrics.length === 0 ? (
            <div className="py-16 text-center text-slate-500 space-y-2">
              <IoCardOutline className="w-12 h-12 mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">No se registraron pedidos en este período.</p>
            </div>
          ) : (
            <div className="p-5 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {paymentMethodMetrics.map((pm) => {
                  const pct = totalRevenue > 0 ? ((pm.revenue / totalRevenue) * 100).toFixed(1) : '0';
                  return (
                    <div key={pm.method} className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 text-sm">{pm.method}</span>
                        <span className="text-xs font-semibold px-2 py-0.5 bg-white border border-slate-200 rounded-full">
                          {pm.count} {pm.count === 1 ? 'pedido' : 'pedidos'}
                        </span>
                      </div>
                      <div className="text-2xl font-black text-slate-900 font-mono">
                        S/ {pm.revenue.toFixed(2)}
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden mt-2">
                        <div className="bg-[#1b4d3e] h-2 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="text-[11px] text-slate-500 text-right">
                        Representa el {pct}% de los ingresos
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 5: MÉTODOS DE ENTREGA */}
      {activeSubTab === 'metodos-envio' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Desglose por método de entrega
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Volumen de pedidos por Retiro en local vs Envío a domicilio.
              </p>
            </div>
          </div>

          {deliveryMethodMetrics.length === 0 ? (
            <div className="py-16 text-center text-slate-500 space-y-2">
              <IoBicycleOutline className="w-12 h-12 mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">No se registraron pedidos en este período.</p>
            </div>
          ) : (
            <div className="p-5 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {deliveryMethodMetrics.map((dm) => {
                  const pct = totalRevenue > 0 ? ((dm.revenue / totalRevenue) * 100).toFixed(1) : '0';
                  return (
                    <div key={dm.method} className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 text-sm">{dm.method}</span>
                        <span className="text-xs font-semibold px-2 py-0.5 bg-white border border-slate-200 rounded-full">
                          {dm.count} {dm.count === 1 ? 'pedido' : 'pedidos'}
                        </span>
                      </div>
                      <div className="text-2xl font-black text-slate-900 font-mono">
                        S/ {dm.revenue.toFixed(2)}
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden mt-2">
                        <div className="bg-[#1b4d3e] h-2 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="text-[11px] text-slate-500 text-right">
                        Representa el {pct}% de los ingresos
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
