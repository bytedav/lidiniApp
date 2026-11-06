import React, { useState } from 'react';
import { ReportesSubTab } from '../types';
import { IoHelpCircleOutline } from 'react-icons/io5';

export const ReportsView: React.FC = () => {
  const [activeSubTab, setActiveSubTab] = useState<ReportesSubTab>('resumen');
  const [datePreset, setDatePreset] = useState<'ayer' | '7dias' | '30dias'>('7dias');
  const [startDate, setStartDate] = useState('2026-10-30');
  const [endDate, setEndDate] = useState('2026-11-05');
  const [orderStatusFilter, setOrderStatusFilter] = useState('Todos los estados');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">
        Reportes
      </h1>

      {/* Top Filter Container matching screenshot 15 */}
      <div className="bg-[#f8fafc] border border-slate-200/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        {/* Preset buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-md shadow-2xs">
            <button
              onClick={() => setDatePreset('ayer')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-l-md border transition-colors cursor-pointer ${
                datePreset === 'ayer'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Ayer
            </button>
            <button
              onClick={() => setDatePreset('7dias')}
              className={`px-3 py-1.5 text-xs font-semibold border-t border-b transition-colors cursor-pointer ${
                datePreset === '7dias'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Últimos 7 días
            </button>
            <button
              onClick={() => setDatePreset('30dias')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-r-md border transition-colors cursor-pointer ${
                datePreset === '30dias'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Últimos 30 días
            </button>
          </div>

          {/* Date range pickers */}
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <span>Desde</span>
            <div className="relative">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-white border border-slate-300 rounded px-2.5 py-1 text-xs text-slate-800 outline-none"
              />
            </div>
            <span>Hasta</span>
            <div className="relative">
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-white border border-slate-300 rounded px-2.5 py-1 text-xs text-slate-800 outline-none"
              />
            </div>
          </div>
        </div>

        {/* Order status dropdown */}
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span>Estado del pedido</span>
          <select
            value={orderStatusFilter}
            onChange={(e) => setOrderStatusFilter(e.target.value)}
            className="bg-white border border-slate-300 rounded px-3 py-1.5 text-xs text-slate-800 outline-none cursor-pointer font-semibold"
          >
            <option value="Todos los estados">Todos los estados</option>
            <option value="Pendientes">Pendientes</option>
            <option value="Confirmados">Confirmados</option>
            <option value="Cobrados">Cobrados</option>
            <option value="Entregados">Entregados</option>
            <option value="Cancelados">Cancelados</option>
          </select>
        </div>
      </div>

      {/* Subtab Navigation Row */}
      <div className="flex space-x-6 border-b border-slate-200 overflow-x-auto no-scrollbar">
        {[
          { id: 'resumen', label: 'Resumen' },
          { id: 'productos', label: 'Productos' },
          { id: 'categorias', label: 'Categorías' },
          { id: 'metodos', label: 'Métodos' },
        ].map((tab) => {
          const isActive = activeSubTab === (tab.id === 'metodos' ? 'metodos-pago' : tab.id);
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab((tab.id === 'metodos' ? 'metodos-pago' : tab.id) as ReportesSubTab)}
              className={`py-2 text-xs font-bold transition-all relative cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'text-[#164e43]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#164e43]" />
              )}
            </button>
          );
        })}
      </div>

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
                S/ 0.00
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
                0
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
                S/ 0.00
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
