import React, { useState, useRef, useEffect } from 'react';
import { ReportesSubTab } from '../types';
import { SubTabsNav } from '../components/SubTabsNav';
import { 
  IoHelpCircleOutline, 
  IoChevronDownOutline, 
  IoCheckmarkSharp 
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

interface ReportsViewProps {
  orders?: any[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({ orders = [] }) => {
  const [activeSubTab, setActiveSubTab] = useState<ReportesSubTab>('resumen');
  const [datePreset, setDatePreset] = useState<'ayer' | '7dias' | '30dias'>('ayer');
  const [startDate, setStartDate] = useState('2026-11-05');
  const [endDate, setEndDate] = useState('2026-11-05');
  const [showStatusPopover, setShowStatusPopover] = useState(false);
  const statusPopoverRef = useRef<HTMLDivElement>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([
    'Histórico',
    'Pendiente',
    'Confirmado',
    'Cobrados',
    'Enviado',
    'Entregado',
    'Cancelado',
    'Rechazado',
  ]);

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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">
        Reportes
      </h1>

      {/* Top Filter Container - relative and z-30 without overflow-hidden so the dropdown is never clipped */}
      <div className="bg-[#f8fafc] border border-slate-200/80 rounded-xl p-3 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 relative z-30">
        {/* Preset buttons & dates */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 w-full md:w-auto">
          <div className="inline-flex rounded-md shadow-2xs max-w-full overflow-x-auto shrink-0">
            <button
              onClick={() => {
                setDatePreset('ayer');
                setStartDate('2026-11-05');
                setEndDate('2026-11-05');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-l-md border transition-colors cursor-pointer shrink-0 ${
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
                setStartDate('2026-10-30');
                setEndDate('2026-11-05');
              }}
              className={`px-3 py-1.5 text-xs font-semibold border-t border-b transition-colors cursor-pointer shrink-0 ${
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
                setStartDate('2026-10-07');
                setEndDate('2026-11-05');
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

          {/* Date range pickers: responsive and never overflowing on mobile */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs font-medium text-slate-700 w-full sm:w-auto">
            <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
              <span className="text-slate-500 shrink-0">Desde</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs text-slate-800 outline-none min-w-0"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
              <span className="text-slate-500 shrink-0">Hasta</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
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
            <span className="text-slate-500 font-normal">Estado del pedido</span>
            <span className="truncate">
              {selectedStatuses.length === ALL_REPORT_STATUSES.length
                ? 'Todos los estados'
                : `${selectedStatuses.length} seleccionados`}
            </span>
            <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${showStatusPopover ? 'rotate-180' : ''}`} />
          </button>

          {/* Multi-Select Popover matching image_fbd1323e.png and image_9a89d7cd.png */}
          {showStatusPopover && (
            <div className="absolute left-0 md:left-auto md:right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl border-2 border-sky-300 z-50 p-4 animate-scale-in">
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
                <span className="text-xs font-bold text-slate-900">
                  Estado del pedido
                </span>
                <button
                  type="button"
                  onClick={handleSelectAllStatuses}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Seleccionar todos
                </button>
              </div>

              {/* 2-Column Grid */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                {/* Column 1 */}
                <div className="space-y-2">
                  {['Histórico', 'Confirmado', 'Enviado', 'Cancelado'].map((status) => {
                    const isChecked = selectedStatuses.includes(status);
                    return (
                      <div
                        key={status}
                        onClick={() => toggleStatus(status)}
                        className="flex items-center gap-2 p-2 rounded-lg bg-[#eff7f2] hover:bg-[#e4f2ea] cursor-pointer transition-colors"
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

                {/* Column 2 */}
                <div className="space-y-2">
                  {['Pendiente', 'Cobrado', 'Entregado', 'Rechazado'].map((status) => {
                    const isChecked = selectedStatuses.includes(status === 'Cobrado' ? 'Cobrados' : status);
                    return (
                      <div
                        key={status}
                        onClick={() => toggleStatus(status === 'Cobrado' ? 'Cobrados' : status)}
                        className="flex items-center gap-2 p-2 rounded-lg bg-[#eff7f2] hover:bg-[#e4f2ea] cursor-pointer transition-colors"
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
              </div>

              {/* Footer */}
              <div className="pt-3 mt-3 border-t border-slate-100 text-[10px] text-slate-400 font-medium">
                {selectedStatuses.length} estados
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
          { id: 'productos', label: 'Productos' },
          { id: 'categorias', label: 'Categorías' },
          { id: 'metodos-pago', label: 'Métodos' },
        ]}
      />

      {/* Subtab Contents (matching image_e76d0ab8.png) */}
      {(activeSubTab === 'resumen' || activeSubTab === 'metodos-pago') && (
        <div className="bg-[#eff7f3] border border-[#d8eae0] rounded-xl p-4 sm:p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            Resumen del período
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total ingresado */}
            <div className="bg-white rounded-lg p-4 border border-slate-200/80 shadow-2xs">
              <div className="flex items-center gap-1 text-xs text-slate-600 mb-2">
                <span>Total ingresado</span>
                <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                S/ {orders.reduce((acc, o) => acc + (Number(o.amount) || 0), 0).toFixed(2)}
              </div>
            </div>

            {/* Visitas */}
            <div className="bg-white rounded-lg p-4 border border-slate-200/80 shadow-2xs">
              <div className="flex items-center gap-1 text-xs text-slate-600 mb-2">
                <span>Visitas</span>
                <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                {datePreset === '7dias' ? '4' : '0'}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">0%</div>
            </div>

            {/* Cantidad de ventas */}
            <div className="bg-white rounded-lg p-4 border border-slate-200/80 shadow-2xs">
              <div className="flex items-center gap-1 text-xs text-slate-600 mb-2">
                <span>Cantidad de ventas</span>
                <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                {orders.length}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">0%</div>
            </div>

            {/* Ticket promedio */}
            <div className="bg-white rounded-lg p-4 border border-slate-200/80 shadow-2xs">
              <div className="flex items-center gap-1 text-xs text-slate-600 mb-2">
                <span>Ticket promedio</span>
                <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                S/ {orders.length > 0 ? (orders.reduce((acc, o) => acc + (Number(o.amount) || 0), 0) / orders.length).toFixed(2) : '0.00'}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">0%</div>
            </div>

            {/* Ventas/visitas */}
            <div className="bg-white rounded-lg p-4 border border-slate-200/80 shadow-2xs">
              <div className="flex items-center gap-1 text-xs text-slate-600 mb-2">
                <span>Ventas/visitas</span>
                <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                0%
              </div>
              <div className="text-[11px] text-slate-400 mt-1">0%</div>
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'productos' && (
        <div className="bg-[#eff7f3] border border-[#d8eae0] rounded-xl p-6">
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            Productos más vendidos
          </h2>
          <p className="text-xs text-slate-600">
            No se registraron ventas en este período.
          </p>
        </div>
      )}

      {activeSubTab === 'categorias' && (
        <div className="bg-[#eff7f3] border border-[#d8eae0] rounded-xl p-6">
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            Categorías más vendidas
          </h2>
          <p className="text-xs text-slate-600">
            No se registraron ventas en este período.
          </p>
        </div>
      )}

      {activeSubTab === 'metodos-pago' && (
        <div className="bg-[#eff7f3] border border-[#d8eae0] rounded-xl p-6">
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            Métodos de pago
          </h2>
          <p className="text-xs text-slate-600">
            No se registraron pedidos en este período.
          </p>
        </div>
      )}

      {activeSubTab === 'metodos-envio' && (
        <div className="bg-[#eff7f3] border border-[#d8eae0] rounded-xl p-6">
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            Métodos de envío
          </h2>
          <p className="text-xs text-slate-600">
            No se registraron pedidos en este período.
          </p>
        </div>
      )}
    </div>
  );
};
