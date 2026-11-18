import React, { useState, useEffect } from 'react';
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
  IoLocationOutline,
  IoPricetagOutline,
  IoAlertCircleOutline,
  IoDownloadOutline,
  IoCreateOutline,
  IoLayersOutline,
  IoArrowUpCircleOutline,
  IoArrowDownCircleOutline,
} from '../../components/Icons';
import { Skeleton, TableRowsSkeleton } from '../../components/Skeleton';
import {
  AdminStoreItem,
  downloadCsv,
  fetchStoreFinancialHistory,
  isClientDisabledStore,
  isAdminSuspendedStore,
} from '../../services/adminService';
import { useLiveSync } from '../../hooks/useLiveSync';

interface AdminTiendasProps {
  stores: AdminStoreItem[];
  isLoading: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  statusFilter: string;
  setStatusFilter: (f: string) => void;
  onRefresh: () => void;
  onAddBalance: (store: AdminStoreItem) => void;
  onManageSubscription: (store: AdminStoreItem) => void;
  onSaveAdminNotes: (store: AdminStoreItem, notes: string) => Promise<boolean>;
  onToggleStatus: (store: AdminStoreItem) => void;
  onDeleteStore: (store: AdminStoreItem) => void;
  initialSelectedStoreId?: string | null;
  onClearInitialSelectedStore?: () => void;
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

const cleanWhatsappDigits = (raw: string) => {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) return `51${digits}`;
  return digits;
};

const isStoreExpiringOrExpired = (store: AdminStoreItem) => {
  if (store.planName === 'PLAN_GRATUITO' || !store.planExpiryDate) return false;
  const expMs = new Date(store.planExpiryDate).getTime();
  if (isNaN(expMs)) return false;
  return expMs <= Date.now() + 7 * 24 * 60 * 60 * 1000;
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
  onManageSubscription,
  onSaveAdminNotes,
  onToggleStatus,
  onDeleteStore,
  initialSelectedStoreId,
  onClearInitialSelectedStore,
}) => {
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [storeHistory, setStoreHistory] = useState<any[]>([]);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(20);

  useEffect(() => {
    setVisibleLimit(20);
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    if (initialSelectedStoreId) {
      setSelectedStoreId(initialSelectedStoreId);
      onClearInitialSelectedStore?.();
    }
  }, [initialSelectedStoreId, onClearInitialSelectedStore]);

  const selectedStore = selectedStoreId ? stores.find((s) => s.id === selectedStoreId) || null : null;

  useEffect(() => {
    if (!selectedStore) {
      setStoreHistory([]);
      setIsEditingNotes(false);
      return;
    }
    setNotesDraft(selectedStore.adminNotes || '');
    setIsEditingNotes(false);
    let active = true;
    setHistoryLoading(true);
    fetchStoreFinancialHistory(selectedStore.id).then((res) => {
      if (!active) return;
      setStoreHistory(res.transactions || []);
      setHistoryLoading(false);
    });
    return () => {
      active = false;
    };
  }, [selectedStore?.id, selectedStore?.balance, selectedStore?.planName, selectedStore?.planExpiryDate]);

  useLiveSync({
    enabled: Boolean(selectedStore?.id),
    channelName: `admin-store-drawer-${selectedStore?.id || 'none'}`,
    tables: selectedStore?.id
      ? [
          { table: 'balance_transactions', filter: `storeId=eq.${selectedStore.id}` },
          { table: 'subscriptions', filter: `storeId=eq.${selectedStore.id}` },
        ]
      : [],
    onSync: async () => {
      if (!selectedStore?.id) return;
      const res = await fetchStoreFinancialHistory(selectedStore.id);
      setStoreHistory(res.transactions || []);
    },
    syncOnMount: false,
    pollMs: 8000,
    safetyPollMs: 30000,
    debounceMs: 400,
  });

  const displayedStores =
    statusFilter === 'por_vencer' ? stores.filter((s) => isStoreExpiringOrExpired(s)) : stores;
  const visibleStores = displayedStores.slice(0, visibleLimit);

  const handleExportCsv = () => {
    downloadCsv(
      `lidini-empresas-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Nombre Comercial',
        'Slug',
        'Rubro',
        'País',
        'Correo',
        'WhatsApp',
        'Plan',
        'Ciclo',
        'Vencimiento',
        'Saldo (S/)',
        'Productos',
        'Pedidos',
        'Estado',
        'Fecha Registro',
      ],
      displayedStores.map((s) => [
        s.businessName,
        `/${s.username}`,
        s.category,
        s.country,
        s.email,
        s.whatsappNumber,
        getPlanLabel(s.planName),
        s.billingCycle || '',
        s.planExpiryDate ? new Date(s.planExpiryDate).toLocaleDateString('es-PE') : 'Permanente',
        Number(s.balance || 0).toFixed(2),
        s.productCount,
        s.orderCount,
        isAdminSuspendedStore(s)
          ? 'Suspendida'
          : isClientDisabledStore(s)
          ? 'Deshabilitada por cliente'
          : 'Activa',
        s.createdAt,
      ])
    );
  };

  const handleSaveNotes = async () => {
    if (!selectedStore) return;
    setIsSavingNotes(true);
    const ok = await onSaveAdminNotes(selectedStore, notesDraft);
    setIsSavingNotes(false);
    if (ok) {
      setIsEditingNotes(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Barra superior estilo ReportsView */}
      <div className="bg-[#f8fafc] border border-slate-200/80 rounded-xl p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-2xs">
        <div className="relative w-full lg:w-80">
          <IoSearchOutline className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Buscar por nombre, slug, email o teléfono..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 md:text-sm bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-slate-800 outline-none transition"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto lg:justify-end">
          <div className="w-full lg:w-auto overflow-x-auto max-w-full pb-1 lg:pb-0">
            <div className="inline-flex w-max rounded-md shadow-2xs bg-white">
              <button
                onClick={() => setStatusFilter('todas')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-l-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === 'todas'
                    ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Todas
              </button>
              <button
                onClick={() => setStatusFilter('activas')}
                className={`px-3 py-1.5 text-xs font-semibold border-t border-b border-r transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === 'activas'
                    ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Activas
              </button>
              <button
                onClick={() => setStatusFilter('deshabilitadas')}
                className={`px-3 py-1.5 text-xs font-semibold border-t border-b border-r transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === 'deshabilitadas'
                    ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Deshabilitadas
              </button>
              <button
                onClick={() => setStatusFilter('inactivas')}
                className={`px-3 py-1.5 text-xs font-semibold border-t border-b border-r transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === 'inactivas'
                    ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Suspendidas
              </button>
              <button
                onClick={() => setStatusFilter('por_vencer')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-r-md border-t border-b border-r transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === 'por_vencer'
                    ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Por vencer
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={displayedStores.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1b4d3e] bg-white hover:bg-emerald-50 border border-slate-300 rounded-md transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
              title="Exportar directorio a CSV"
            >
              <IoDownloadOutline className="w-4 h-4" />
              <span>CSV</span>
            </button>

            <button
              onClick={onRefresh}
              title="Refrescar lista"
              className="p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition shrink-0 cursor-pointer"
            >
              <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Tabla resumida */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Comercio</th>
                <th className="py-3 px-4 whitespace-nowrap">Plan</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Saldo</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">Estado</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <TableRowsSkeleton rows={6} cols={5} />
              ) : displayedStores.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <IoStorefrontOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <span>No se encontraron tiendas que coincidan con la búsqueda.</span>
                  </td>
                </tr>
              ) : (
                visibleStores.map((store) => (
                  <tr
                    key={store.id}
                    onClick={() => setSelectedStoreId(store.id)}
                    className={`cursor-pointer hover:bg-slate-50/80 transition-colors ${
                      isAdminSuspendedStore(store)
                        ? 'bg-rose-50/30'
                        : isClientDisabledStore(store)
                        ? 'bg-amber-50/30'
                        : ''
                    }`}
                  >
                    <td className="py-3.5 px-4 max-w-[260px]">
                      <div className="font-bold text-slate-900 truncate">{store.businessName}</div>
                      <div className="text-xs font-mono text-[#164e43] truncate mt-0.5">
                        /{store.username}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${getPlanBadgeClasses(
                            store.planName
                          )}`}
                        >
                          {getPlanLabel(store.planName)}
                        </span>
                        {isStoreExpiringOrExpired(store) && (
                          <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-800">
                            Por vencer
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <span className="font-bold font-mono text-slate-900 text-sm whitespace-nowrap">
                        S/ {Number(store.balance || 0).toFixed(2)}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      {isAdminSuspendedStore(store) ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 whitespace-nowrap">
                          <IoCloseCircleOutline className="w-3.5 h-3.5 shrink-0" />
                          Suspendida
                        </span>
                      ) : isClientDisabledStore(store) ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap">
                          <IoAlertCircleOutline className="w-3.5 h-3.5 shrink-0" />
                          Deshabilitada
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap">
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition whitespace-nowrap cursor-pointer"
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
        {displayedStores.length > visibleLimit && (
          <div className="p-3 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">
              Mostrando {visibleStores.length} de {displayedStores.length} empresas
            </span>
            <button
              type="button"
              onClick={() => setVisibleLimit((v) => v + 20)}
              className="px-3.5 py-1.5 font-bold text-[#1b4d3e] bg-white border border-slate-300 hover:bg-emerald-50 rounded-md transition cursor-pointer"
            >
              Mostrar más ({displayedStores.length - visibleLimit} restantes)
            </button>
          </div>
        )}
      </div>

      {/* Ventana lateral (Drawer) de Detalle de Comercio */}
      {selectedStore && (
        <div
          onClick={() => setSelectedStoreId(null)}
          className="fixed inset-0 z-[100] overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header sticky */}
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-start justify-between gap-3 sticky top-0 bg-white z-20">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg md:text-xl font-bold text-slate-900 truncate">
                    {selectedStore.businessName}
                  </h2>
                  {isAdminSuspendedStore(selectedStore) ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 whitespace-nowrap">
                      <IoCloseCircleOutline className="w-3.5 h-3.5" />
                      Suspendida
                    </span>
                  ) : isClientDisabledStore(selectedStore) ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap">
                      <IoAlertCircleOutline className="w-3.5 h-3.5" />
                      Deshabilitada por cliente
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap">
                      <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                      Activa
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                  <span className="font-mono text-[#164e43] font-semibold">/{selectedStore.username}</span>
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
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                    Saldo actual
                  </span>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-1">
                    S/ {Number(selectedStore.balance || 0).toFixed(2)}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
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
                  <div className="text-xs text-slate-500 mt-1">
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
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Catálogo y Actividad
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                      <IoCubeOutline className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Productos</div>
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
                      <div className="text-xs text-slate-500">Pedidos</div>
                      <div className="font-bold text-slate-900">{selectedStore.orderCount}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Contacto y datos generales */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Información de Contacto y Registro
                </h4>
                <div className="space-y-2.5 text-slate-700">
                  <div className="flex items-center gap-2.5">
                    <IoMailOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-medium break-all">{selectedStore.email || 'Sin correo'}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <IoLogoWhatsapp className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="font-medium truncate">
                        {selectedStore.whatsappNumber || 'Sin teléfono'}
                      </span>
                    </div>
                    {cleanWhatsappDigits(selectedStore.whatsappNumber) && (
                      <a
                        href={`https://wa.me/${cleanWhatsappDigits(selectedStore.whatsappNumber)}?text=${encodeURIComponent(
                          `Hola ${selectedStore.businessName}, te escribimos desde el equipo de LIDINI.`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs transition shrink-0"
                      >
                        <IoLogoWhatsapp className="w-3.5 h-3.5" />
                        <span>Abrir WhatsApp</span>
                      </a>
                    )}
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

              {/* Notas internas editables */}
              <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-amber-900">
                    <IoAlertCircleOutline className="w-4 h-4" />
                    <span>Observaciones y Notas Internas</span>
                  </div>
                  {!isEditingNotes && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotesDraft(selectedStore.adminNotes || '');
                        setIsEditingNotes(true);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-bold text-amber-900 hover:underline cursor-pointer"
                    >
                      <IoCreateOutline className="w-3.5 h-3.5" />
                      <span>{selectedStore.adminNotes ? 'Editar' : 'Agregar nota'}</span>
                    </button>
                  )}
                </div>

                {isAdminSuspendedStore(selectedStore) && selectedStore.disabledReason && (
                  <p className="text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2 leading-relaxed">
                    <b>Motivo suspensión:</b> {selectedStore.disabledReason}
                  </p>
                )}
                {isClientDisabledStore(selectedStore) && (
                  <p className="text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 leading-relaxed">
                    <b>Estado de la tienda:</b> Deshabilitada temporalmente por el cliente (puede reactivarla desde su panel).
                  </p>
                )}

                {isEditingNotes ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Anota acuerdos comerciales, seguimiento de soporte o detalles de pago..."
                      className="w-full px-3 py-2 md:text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingNotes(false)}
                        className="px-3 py-1.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={isSavingNotes}
                        onClick={handleSaveNotes}
                        className="px-3 py-1.5 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        {isSavingNotes ? 'Guardando...' : 'Guardar nota'}
                      </button>
                    </div>
                  </div>
                ) : selectedStore.adminNotes ? (
                  <p className="text-amber-900 leading-relaxed whitespace-pre-line">
                    {selectedStore.adminNotes}
                  </p>
                ) : (
                  <p className="text-amber-800/70 italic">Sin notas internas registradas.</p>
                )}
              </div>

              {/* Historial financiero reciente */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Historial de Saldo y Pagos
                  </h4>
                  <span className="text-xs text-slate-400">{storeHistory.length} mov.</span>
                </div>

                {historyLoading ? (
                  <div className="space-y-2.5 py-2">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <Skeleton className="w-6 h-6 rounded-full" />
                          <div className="space-y-1">
                            <Skeleton className="w-28 h-3 rounded" />
                            <Skeleton className="w-20 h-2.5 rounded" />
                          </div>
                        </div>
                        <Skeleton className="w-16 h-3.5 rounded" />
                      </div>
                    ))}
                  </div>
                ) : storeHistory.length === 0 ? (
                  <div className="py-4 text-center text-slate-400 italic">
                    Sin transacciones registradas.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto pr-1">
                    {storeHistory.map((tx) => {
                      const amt = Number(tx.amount) || 0;
                      const bonus = Number(tx.bonusAmount) || 0;
                      const isPositive = amt >= 0;
                      return (
                        <div key={tx.id} className="py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {isPositive ? (
                              <IoArrowUpCircleOutline className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <IoArrowDownCircleOutline className="w-4 h-4 text-rose-600 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 truncate">{tx.title}</div>
                              <div className="text-xs text-slate-400">
                                {tx.createdAt
                                  ? new Date(tx.createdAt).toLocaleDateString('es-PE', {
                                      timeZone: 'America/Lima',
                                    })
                                  : ''}{' '}
                                • {tx.status}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`font-mono font-bold ${
                                tx.status === 'rechazado'
                                  ? 'text-slate-400 line-through'
                                  : isPositive
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {isPositive ? `+S/ ${amt.toFixed(2)}` : `-S/ ${Math.abs(amt).toFixed(2)}`}
                            </div>
                            {bonus > 0 && (
                              <div className="text-xs font-mono text-emerald-600">
                                +S/ {bonus.toFixed(2)} bono
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Footer sticky de acciones */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 sticky bottom-0 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onAddBalance(selectedStore)}
                  className="py-2.5 px-2.5 sm:px-3 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer min-w-0"
                >
                  <IoWalletOutline className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Saldo</span>
                  <span className="hidden sm:inline">Saldo (+/-)</span>
                </button>

                <button
                  type="button"
                  onClick={() => onManageSubscription(selectedStore)}
                  className="py-2.5 px-2.5 sm:px-3 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer min-w-0"
                >
                  <IoLayersOutline className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Plan</span>
                  <span className="hidden sm:inline">Gestionar Plan</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onToggleStatus(selectedStore)}
                  className={`py-2 px-3 text-xs font-bold rounded-lg border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    isAdminSuspendedStore(selectedStore)
                      ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                      : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200'
                  }`}
                >
                  {isAdminSuspendedStore(selectedStore) ? (
                    <>
                      <IoCheckmarkCircleOutline className="w-4 h-4" />
                      <span>Reactivar</span>
                    </>
                  ) : (
                    <>
                      <IoCloseCircleOutline className="w-4 h-4" />
                      <span>Suspender</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const target = selectedStore;
                    setSelectedStoreId(null);
                    onDeleteStore(target);
                  }}
                  className="py-2 px-3 text-xs font-bold text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <IoTrashOutline className="w-4 h-4" />
                  <span>Eliminar</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
