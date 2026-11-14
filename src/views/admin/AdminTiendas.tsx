import React, { useState } from 'react';
import {
  IoStorefrontOutline,
  IoSearchOutline,
  IoWalletOutline,
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoInformationCircleOutline,
  IoAddCircleOutline,
  IoAlertCircleOutline
} from 'react-icons/io5';
import { AdminStoreItem } from '../../services/adminService';

interface AdminTiendasProps {
  stores: AdminStoreItem[];
  isLoading: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  statusFilter: string;
  setStatusFilter: (f: string) => void;
  onRefresh: () => void;
  onAddBalance: (store: AdminStoreItem) => void;
  onToggleStatus: (store: AdminStoreItem) => void;
  onDeleteStore: (store: AdminStoreItem) => void;
}

export const AdminTiendas: React.FC<AdminTiendasProps> = ({
  stores,
  isLoading,
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
  onRefresh,
  onAddBalance,
  onToggleStatus,
  onDeleteStore,
}) => {
  return (
    <div className="space-y-6">
      {/* Barra superior de filtros y búsqueda */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Input de Búsqueda */}
        <div className="relative w-full md:w-96">
          <IoSearchOutline className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Buscar por nombre, slug, email o teléfono..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 focus:border-[#164e43] text-slate-800 transition"
          />
        </div>

        {/* Filtros de Estado y Botón de Recarga */}
        <div className="flex items-center gap-2 w-full md:w-auto justify-end">
          <div className="flex bg-slate-100 p-1 rounded-lg text-xs font-semibold">
            <button
              onClick={() => setStatusFilter('todas')}
              className={`px-3 py-1.5 rounded-md transition ${
                statusFilter === 'todas'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas
            </button>
            <button
              onClick={() => setStatusFilter('activas')}
              className={`px-3 py-1.5 rounded-md transition ${
                statusFilter === 'activas'
                  ? 'bg-white text-emerald-800 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Activas
            </button>
            <button
              onClick={() => setStatusFilter('inactivas')}
              className={`px-3 py-1.5 rounded-md transition ${
                statusFilter === 'inactivas'
                  ? 'bg-white text-rose-800 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Suspendidas
            </button>
          </div>

          <button
            onClick={onRefresh}
            title="Refrescar lista"
            className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
          >
            <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Tabla de Tiendas */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Comercio</th>
                <th className="py-3 px-4">Contacto</th>
                <th className="py-3 px-4">Plan Actual</th>
                <th className="py-3 px-4 text-right">Saldo</th>
                <th className="py-3 px-4 text-center">Contenido</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <IoRefreshOutline className="w-5 h-5 animate-spin text-[#164e43]" />
                      <span>Cargando directorio de comercios...</span>
                    </div>
                  </td>
                </tr>
              ) : stores.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <IoStorefrontOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <span>No se encontraron tiendas que coincidan con la búsqueda.</span>
                  </td>
                </tr>
              ) : (
                stores.map((store) => (
                  <tr
                    key={store.id}
                    className={`hover:bg-slate-50/60 transition-colors ${
                      store.isDisabled ? 'bg-rose-50/30' : ''
                    }`}
                  >
                    {/* Comercio & Slug */}
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{store.businessName}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <span className="font-mono text-[#164e43]">/{store.username}</span>
                        <span>•</span>
                        <span>{store.category}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Reg. {store.createdAt}
                      </div>
                    </td>

                    {/* Contacto */}
                    <td className="py-3.5 px-4">
                      <div className="text-slate-800 font-medium">{store.email || 'Sin correo'}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {store.whatsappNumber ? `Wsp: ${store.whatsappNumber}` : 'Sin teléfono'}
                      </div>
                    </td>

                    {/* Plan Actual */}
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          store.planName === 'PLAN_PREMIUM'
                            ? 'bg-purple-100 text-purple-800'
                            : store.planName === 'PLAN_COMERCIAL'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {store.planName === 'PLAN_PREMIUM'
                          ? 'Premium'
                          : store.planName === 'PLAN_COMERCIAL'
                          ? 'Comercial'
                          : store.planName === 'PLAN_GRATUITO' || store.planName === 'PRUEBA_GRATUITA'
                          ? 'Plan Gratuito'
                          : store.planName.replace('PLAN_', '')}
                      </span>
                      {store.planName === 'PLAN_GRATUITO' || store.planName === 'PRUEBA_GRATUITA' ? (
                        <div className="text-[10px] text-emerald-700 font-medium mt-0.5">
                          Permanente
                        </div>
                      ) : (() => {
                        if (!store.planExpiryDate) return null;
                        const d = new Date(store.planExpiryDate);
                        if (isNaN(d.getTime())) return null;
                        return (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Vence: {d.toLocaleDateString('es-PE')}
                          </div>
                        );
                      })()}
                    </td>

                    {/* Saldo */}
                    <td className="py-3.5 px-4 text-right">
                      <div className="font-bold font-mono text-slate-900 text-sm">
                        S/ {Number(store.balance || 0).toFixed(2)}
                      </div>
                    </td>

                    {/* Contenido (Productos y Pedidos) */}
                    <td className="py-3.5 px-4 text-center">
                      <div className={`text-[11px] font-medium ${
                        store.productLimit && store.productCount >= store.productLimit
                          ? 'text-amber-700 font-bold'
                          : 'text-slate-700'
                      }`}>
                        {store.productCount}{store.productLimit ? ` / ${store.productLimit}` : ''} prods
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {store.orderCount} pedidos
                      </div>
                    </td>

                    {/* Estado */}
                    <td className="py-3.5 px-4 text-center">
                      {store.isDisabled ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
                          <IoCloseCircleOutline className="w-3.5 h-3.5" />
                          Suspendida
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                          <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                          Activa
                        </span>
                      )}
                    </td>

                    {/* Acciones */}
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {/* Botón Agregar Saldo */}
                        <button
                          onClick={() => onAddBalance(store)}
                          title="Acreditar o debitar saldo manual"
                          className="p-1.5 text-[#164e43] hover:bg-emerald-50 rounded-lg transition"
                        >
                          <IoWalletOutline className="w-4 h-4" />
                        </button>

                        {/* Botón Activar / Suspender */}
                        <button
                          onClick={() => onToggleStatus(store)}
                          title={store.isDisabled ? 'Activar tienda' : 'Suspender tienda'}
                          className={`p-1.5 rounded-lg transition ${
                            store.isDisabled
                              ? 'text-emerald-700 hover:bg-emerald-50'
                              : 'text-amber-700 hover:bg-amber-50'
                          }`}
                        >
                          {store.isDisabled ? (
                            <IoCheckmarkCircleOutline className="w-4 h-4" />
                          ) : (
                            <IoCloseCircleOutline className="w-4 h-4" />
                          )}
                        </button>

                        {/* Botón Eliminar Tienda y Usuario */}
                        <button
                          onClick={() => onDeleteStore(store)}
                          title="Eliminar empresa y usuario"
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
