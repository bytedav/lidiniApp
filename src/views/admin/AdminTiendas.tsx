import React, { useState } from 'react';
import {
  IoStorefrontOutline,
  IoSearchOutline,
  IoWalletOutline,
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoCloseOutline,
  IoChevronForwardOutline,
  IoMailOutline,
  IoLogoWhatsapp,
  IoCalendarOutline,
  IoCubeOutline,
  IoReceiptOutline,
  IoOpenOutline,
  IoLocationOutline,
  IoPricetagOutline,
  IoAlertCircleOutline,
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

const getPlanLabel = (planName: string) => {
  if (planName === 'PLAN_PREMIUM') return 'Premium';
  if (planName === 'PLAN_COMERCIAL') return 'Comercial';
  if (planName === 'PLAN_INICIAL') return 'Inicial';
  if (planName === 'PLAN_GRATUITO') return 'Plan Gratuito';
  return planName.replace('PLAN_', '');
};

const getPlanBadgeClasses = (planName: string) => {
  if (planName === 'PLAN_PREMIUM') return 'bg-purple-100 text-purple-800';
  if (planName === 'PLAN_COMERCIAL') return 'bg-amber-100 text-amber-800';
  return 'bg-emerald-100 text-emerald-800';
};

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
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const selectedStore = selectedStoreId ? stores.find((s) => s.id === selectedStoreId) || null : null;

  return (
    <div className="space-y-6">
      {/* Barra superior de filtros y búsqueda */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-4">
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

        <div className="flex items-center gap-2 w-full md:w-auto justify-end">
          <div className="flex bg-slate-100 p-1 rounded-lg text-xs font-semibold">
            <button
              onClick={() => setStatusFilter('todas')}
              className={`px-3 py-1.5 rounded-md transition whitespace-nowrap ${
                statusFilter === 'todas'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas
            </button>
            <button
              onClick={() => setStatusFilter('activas')}
              className={`px-3 py-1.5 rounded-md transition whitespace-nowrap ${
                statusFilter === 'activas'
                  ? 'bg-white text-emerald-800 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Activas
            </button>
            <button
              onClick={() => setStatusFilter('inactivas')}
              className={`px-3 py-1.5 rounded-md transition whitespace-nowrap ${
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
            className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition shrink-0"
          >
            <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Tabla resumida: solo datos clave, detalle completo en ventana lateral */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Comercio</th>
                <th className="py-3 px-4 whitespace-nowrap">Plan</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Saldo</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">Estado</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <IoRefreshOutline className="w-5 h-5 animate-spin text-[#164e43]" />
                      <span>Cargando directorio de comercios...</span>
                    </div>
                  </td>
                </tr>
              ) : stores.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <IoStorefrontOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <span>No se encontraron tiendas que coincidan con la búsqueda.</span>
                  </td>
                </tr>
              ) : (
                stores.map((store) => (
                  <tr
                    key={store.id}
                    onClick={() => setSelectedStoreId(store.id)}
                    className={`cursor-pointer hover:bg-slate-50/80 transition-colors ${
                      store.isDisabled ? 'bg-rose-50/30' : ''
                    }`}
                  >
                    <td className="py-3.5 px-4 max-w-[260px]">
                      <div className="font-bold text-slate-900 truncate">{store.businessName}</div>
                      <div className="text-[11px] font-mono text-[#164e43] truncate mt-0.5">
                        /{store.username}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${getPlanBadgeClasses(
                          store.planName
                        )}`}
                      >
                        {getPlanLabel(store.planName)}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <span className="font-bold font-mono text-slate-900 text-sm whitespace-nowrap">
                        S/ {Number(store.balance || 0).toFixed(2)}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      {store.isDisabled ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 whitespace-nowrap">
                          <IoCloseCircleOutline className="w-3.5 h-3.5 shrink-0" />
                          Suspendida
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap">
                          <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
                          Activa
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedStoreId(store.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition whitespace-nowrap"
                      >
                        <span>Ver</span>
                        <IoChevronForwardOutline className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ventana lateral (Drawer) de Detalle de Comercio */}
      {selectedStore && (
        <div
          onClick={() => setSelectedStoreId(null)}
          className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header sticky */}
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-start justify-between gap-3 sticky top-0 bg-white z-20">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                    {selectedStore.businessName}
                  </h2>
                  {selectedStore.isDisabled ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 whitespace-nowrap">
                      <IoCloseCircleOutline className="w-3.5 h-3.5" />
                      Suspendida
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap">
                      <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                      Activa
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                  <span className="font-mono text-[#164e43] font-semibold">/{selectedStore.username}</span>
                  <a
                    href={`/${selectedStore.username}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-[#164e43] underline"
                  >
                    Abrir catálogo <IoOpenOutline className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedStoreId(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0"
                title="Cerrar ventana"
              >
                <IoCloseOutline className="w-6 h-6" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
              {/* Tarjetas de métricas principales */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Saldo actual
                  </span>
                  <div className="text-xl font-black font-mono text-slate-900 mt-1">
                    S/ {Number(selectedStore.balance || 0).toFixed(2)}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Plan actual
                  </span>
                  <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${getPlanBadgeClasses(
                        selectedStore.planName
                      )}`}
                    >
                      {getPlanLabel(selectedStore.planName)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {selectedStore.planName === 'PLAN_GRATUITO' ? (
                      <span className="text-emerald-700 font-semibold">Permanente</span>
                    ) : selectedStore.planExpiryDate && !isNaN(new Date(selectedStore.planExpiryDate).getTime()) ? (
                      <span>Vence: {new Date(selectedStore.planExpiryDate).toLocaleDateString('es-PE')}</span>
                    ) : (
                      <span>Ciclo: {selectedStore.billingCycle || 'mensual'}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Contenido y uso */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Catálogo y Actividad
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                      <IoCubeOutline className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Productos</div>
                      <div className="font-bold text-slate-900">
                        {selectedStore.productCount}
                        {selectedStore.productLimit ? ` / ${selectedStore.productLimit}` : ' (Sin límite)'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <IoReceiptOutline className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Pedidos</div>
                      <div className="font-bold text-slate-900">{selectedStore.orderCount}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Contacto y datos generales */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Información de Contacto y Registro
                </h4>
                <div className="space-y-2.5 text-slate-700">
                  <div className="flex items-center gap-2.5">
                    <IoMailOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-medium break-all">{selectedStore.email || 'Sin correo'}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <IoLogoWhatsapp className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-medium">{selectedStore.whatsappNumber || 'Sin teléfono'}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <IoPricetagOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{selectedStore.category || 'General'}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <IoLocationOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{selectedStore.country || 'Perú'}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <IoCalendarOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>Registrado el {selectedStore.createdAt || '-'}</span>
                  </div>
                </div>
              </div>

              {/* Motivo de suspensión o notas */}
              {(selectedStore.disabledReason || selectedStore.adminNotes) && (
                <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-amber-900">
                    <IoAlertCircleOutline className="w-4 h-4" />
                    <span>Observaciones Administrativas</span>
                  </div>
                  {selectedStore.disabledReason && (
                    <p className="text-amber-800 leading-relaxed">
                      <b>Motivo suspensión:</b> {selectedStore.disabledReason}
                    </p>
                  )}
                  {selectedStore.adminNotes && (
                    <p className="text-amber-800 leading-relaxed">
                      <b>Notas:</b> {selectedStore.adminNotes}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Footer sticky de acciones */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 sticky bottom-0 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onAddBalance(selectedStore)}
                  className="py-2.5 px-3 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <IoWalletOutline className="w-4 h-4" />
                  <span>Acreditar Saldo</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleStatus(selectedStore)}
                  className={`py-2.5 px-3 text-xs font-bold rounded-lg border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    selectedStore.isDisabled
                      ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                      : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200'
                  }`}
                >
                  {selectedStore.isDisabled ? (
                    <>
                      <IoCheckmarkCircleOutline className="w-4 h-4" />
                      <span>Reactivar Tienda</span>
                    </>
                  ) : (
                    <>
                      <IoCloseCircleOutline className="w-4 h-4" />
                      <span>Suspender Tienda</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const target = selectedStore;
                  setSelectedStoreId(null);
                  onDeleteStore(target);
                }}
                className="w-full py-2 px-3 text-xs font-bold text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <IoTrashOutline className="w-4 h-4" />
                <span>Eliminar Empresa y Usuario</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
