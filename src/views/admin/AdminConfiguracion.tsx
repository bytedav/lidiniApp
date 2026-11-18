import React, { useState, useEffect } from 'react';
import {
  IoAddOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoShieldCheckmarkOutline,
  IoCreateOutline,
  IoSearchOutline,
  IoStarOutline,
  IoStar,
  IoChevronDownOutline,
  IoChevronUpOutline,
} from '../../components/Icons';
import { SubTabsNav } from '../../components/SubTabsNav';
import {
  SaasConfig,
  SaasRechargeTier,
  AdminBusinessCategory,
  AdminUserItem,
  fetchSaasConfig,
  updateSaasConfig,
  fetchAdminRubros,
  saveAdminRubro,
  deleteAdminRubro,
  fetchAdminUsers,
  updateAdminUserRole,
} from '../../services/adminService';
import { useLiveSync } from '../../hooks/useLiveSync';
import { Skeleton, TableRowsSkeleton } from '../../components/Skeleton';

interface AdminConfiguracionProps {
  adminRole: string;
  currentUserId?: string;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type ConfigSubTab = 'cobros' | 'rubros' | 'equipo';

const DEFAULT_CONFIG: SaasConfig = {
  id: 'default',
  welcomeBonusPEN: 15,
  yapeHolderName: 'David Reyes V',
  yapePhone: '934 159 235',
  yapeEnabled: true,
  bankName: 'BCP',
  bankAccountTitle: 'LIDINI S.A.C.',
  bankAccountNumber: '191-98765432-0-12',
  bankCci: '00219100987654320112',
  bankCurrencyLabel: 'Soles',
  transferEnabled: true,
  rechargeTiers: [
    { amount: 20, bonus: 0, label: 'Básico', isPopular: false },
    { amount: 50, bonus: 3, label: 'Recomendado', isPopular: true },
    { amount: 100, bonus: 10, label: 'Emprendedor', isPopular: false },
    { amount: 200, bonus: 25, label: 'Mayorista', isPopular: false },
  ],
  customTier50Bonus: 3,
  customTier100Pct: 10,
  supportWhatsapp: '',
};

export const AdminConfiguracion: React.FC<AdminConfiguracionProps> = ({
  adminRole,
  currentUserId,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<ConfigSubTab>('cobros');

  // --- Sub-tab 1: Cuentas de Cobro & Bonos ---
  const [config, setConfig] = useState<SaasConfig>(DEFAULT_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [openSection, setOpenSection] = useState<'yape' | 'transfer' | 'bonos' | 'paquetes'>('yape');

  // --- Sub-tab 2: Rubros (carga bajo demanda al abrir sub-tab) ---
  const [rubros, setRubros] = useState<AdminBusinessCategory[]>([]);
  const [rubrosLoaded, setRubrosLoaded] = useState(false);
  const [loadingRubros, setLoadingRubros] = useState(false);
  const [rubroName, setRubroName] = useState('');
  const [rubroSortOrder, setRubroSortOrder] = useState<number>(0);
  const [editingRubro, setEditingRubro] = useState<AdminBusinessCategory | null>(null);
  const [savingRubro, setSavingRubro] = useState(false);
  const [deletingRubroId, setDeletingRubroId] = useState<string | null>(null);
  const [showRubroForm, setShowRubroForm] = useState(false);

  // --- Sub-tab 3: Equipo y Roles (carga bajo demanda al abrir sub-tab) ---
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userRoleFilter, setUserRoleFilter] = useState<'admins' | 'users' | 'all'>('admins');
  const [userSearch, setUserSearch] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const isSuperAdmin = adminRole === 'superadmin';
  const configDirtyRef = React.useRef(false);

  const markConfigDirty = (updater: (prev: SaasConfig) => SaasConfig) => {
    configDirtyRef.current = true;
    setConfig(updater);
  };

  const loadConfig = async (silent = false) => {
    if (!silent) setLoadingConfig(true);
    const cfg = await fetchSaasConfig();
    if (cfg && (!silent || (!configDirtyRef.current && !savingConfig))) {
      setConfig(cfg);
    }
    if (!silent) setLoadingConfig(false);
  };

  const loadRubros = async (silent = false) => {
    if (!silent) setLoadingRubros(true);
    const list = await fetchAdminRubros();
    setRubros(list);
    setRubrosLoaded(true);
    if (!silent) setLoadingRubros(false);
  };

  const loadUsers = async (filter = userRoleFilter, q = userSearch, silent = false) => {
    if (!silent) setLoadingUsers(true);
    const list = await fetchAdminUsers(filter, q);
    setUsers(list);
    if (!silent) setLoadingUsers(false);
  };

  useEffect(() => {
    loadConfig(false);
  }, []);

  useEffect(() => {
    if (subTab === 'cobros') {
      loadConfig(true);
    } else if (subTab === 'rubros') {
      loadRubros(rubrosLoaded);
    } else if (subTab === 'equipo') {
      loadUsers(userRoleFilter, userSearch, users.length > 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  useEffect(() => {
    if (subTab === 'equipo') {
      loadUsers(userRoleFilter, userSearch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userRoleFilter]);

  const userSearchDidMountRef = React.useRef(false);
  useEffect(() => {
    if (!userSearchDidMountRef.current) {
      userSearchDidMountRef.current = true;
      return;
    }
    if (subTab !== 'equipo') return;
    const timer = window.setTimeout(() => {
      void loadUsers(userRoleFilter, userSearch, true);
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userSearch]);

  useLiveSync({
    enabled: true,
    channelName: 'admin-config-live',
    tables: [
      { table: 'saas_settings' },
      { table: 'business_categories' },
      { table: 'users' },
    ],
    onSync: () => {
      if (document.visibilityState !== 'visible') return;
      if (subTab === 'cobros' && !configDirtyRef.current && !savingConfig) {
        void loadConfig(true);
      } else if (subTab === 'rubros' && !showRubroForm && !savingRubro) {
        void loadRubros(true);
      } else if (subTab === 'equipo' && !updatingUserId) {
        void loadUsers(userRoleFilter, userSearch, true);
      }
    },
    syncOnMount: false,
    pollMs: 10000,
    safetyPollMs: 45000,
    debounceMs: 500,
  });

  const handleSaveConfig = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSavingConfig(true);
    const res = await updateSaasConfig(config);
    setSavingConfig(false);
    if (res.success && res.config) {
      configDirtyRef.current = false;
      setConfig(res.config);
      onToast('Configuración guardada correctamente');
    } else {
      onToast(res.error || 'Error al guardar configuración', 'error');
    }
  };

  const handleTierChange = (idx: number, patch: Partial<SaasRechargeTier>) => {
    markConfigDirty((prev) => {
      const next = [...prev.rechargeTiers];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, rechargeTiers: next };
    });
  };

  const handleAddTier = () => {
    markConfigDirty((prev) => ({
      ...prev,
      rechargeTiers: [
        ...prev.rechargeTiers,
        { amount: 300, bonus: 40, label: 'Corporativo', isPopular: false },
      ],
    }));
  };

  const handleRemoveTier = (idx: number) => {
    markConfigDirty((prev) => ({
      ...prev,
      rechargeTiers: prev.rechargeTiers.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveRubro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rubroName.trim()) return;
    setSavingRubro(true);
    const res = await saveAdminRubro({
      id: editingRubro?.id,
      name: rubroName.trim(),
      sortOrder: rubroSortOrder,
      isActive: editingRubro ? editingRubro.isActive : true,
    });
    setSavingRubro(false);
    if (res.success) {
      onToast(editingRubro ? 'Rubro actualizado' : 'Rubro creado correctamente');
      setRubroName('');
      setRubroSortOrder(0);
      setEditingRubro(null);
      setShowRubroForm(false);
      loadRubros(true);
    } else {
      onToast(res.error || 'Error al guardar rubro', 'error');
    }
  };

  const handleToggleRubroActive = async (r: AdminBusinessCategory) => {
    const res = await saveAdminRubro({
      id: r.id,
      name: r.name,
      sortOrder: r.sortOrder,
      isActive: !r.isActive,
    });
    if (res.success) {
      onToast(`Rubro "${r.name}" ${!r.isActive ? 'activado' : 'ocultado'}`);
      loadRubros(true);
    } else {
      onToast(res.error || 'Error al cambiar estado del rubro', 'error');
    }
  };

  const handleDeleteRubro = async (r: AdminBusinessCategory) => {
    setDeletingRubroId(r.id);
    const res = await deleteAdminRubro(r.id);
    setDeletingRubroId(null);
    if (res.success) {
      onToast(`Rubro "${r.name}" eliminado`);
      loadRubros(true);
    } else {
      onToast(res.error || 'Error al eliminar rubro', 'error');
    }
  };

  const handleRoleChange = async (
    targetUser: AdminUserItem,
    patch: { role?: 'user' | 'admin' | 'superadmin'; isActive?: boolean }
  ) => {
    setUpdatingUserId(targetUser.id);
    const res = await updateAdminUserRole(targetUser.id, patch);
    setUpdatingUserId(null);
    if (res.success) {
      onToast(`Permisos actualizados para ${targetUser.email}`);
      loadUsers(userRoleFilter, userSearch, true);
    } else {
      onToast(res.error || 'No se pudo actualizar permisos', 'error');
    }
  };

  const handleTogglePaymentMethod = async (
    field: 'yapeEnabled' | 'transferEnabled',
    label: string,
    next: boolean
  ) => {
    const nextConfig = { ...config, [field]: next };
    setConfig(nextConfig);
    const res = await updateSaasConfig(nextConfig);
    if (res.success && res.config) {
      configDirtyRef.current = false;
      setConfig(res.config);
      onToast(`${label} ${next ? 'activado' : 'desactivado'}`);
    } else {
      setConfig(config);
      onToast(res.error || 'No se pudo actualizar el medio de pago', 'error');
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* SubTabs estilo SettingsView de Admin Clientes */}
      <SubTabsNav<ConfigSubTab>
        tabs={[
          { id: 'cobros', label: 'Cobros y Bonos' },
          { id: 'rubros', label: 'Rubros' },
          { id: 'equipo', label: 'Equipo y Roles' },
        ]}
        activeTab={subTab}
        onChange={setSubTab}
        labelClassName="text-sm sm:text-base"
      />

      {/* ===================================================================== */}
      {/* SUB-TAB 1: COBROS Y BONOS (Diseño Medios de Pago + Información)       */}
      {/* ===================================================================== */}
      {subTab === 'cobros' && (
        <form
          onSubmit={handleSaveConfig}
          onChangeCapture={() => {
            configDirtyRef.current = true;
          }}
          className="space-y-6"
        >
          {/* Header limpio sin caja exterior, igual a SettingsView */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                Cuentas de Cobro y Bonos
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Configura las cuentas receptoras, bono de bienvenida y paquetes visibles para los comercios.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingConfig || loadingConfig}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer disabled:opacity-75 shrink-0 self-start sm:self-auto"
            >
              {savingConfig ? 'Guardando...' : 'Guardar'}
            </button>
          </div>

          {loadingConfig ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 space-y-4">
                {[0, 1].map((i) => (
                  <div key={i} className="rounded-lg bg-white border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <Skeleton className="w-32 h-5 rounded" />
                      <Skeleton className="w-12 h-6 rounded-full" />
                    </div>
                    <Skeleton className="w-full h-9 rounded-md" />
                    <Skeleton className="w-3/4 h-9 rounded-md" />
                  </div>
                ))}
              </div>
              <div className="lg:col-span-6 space-y-4">
                <div className="rounded-lg bg-white border border-slate-200 p-4 space-y-3">
                  <Skeleton className="w-40 h-5 rounded" />
                  <Skeleton className="w-full h-24 rounded-md" />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start text-xs text-slate-800">
              {/* Columna izquierda: Cuentas de Cobro (estilo Medios de Pago) */}
              <div className="lg:col-span-6 space-y-4">
                {/* Tarjeta 1: Yape / Plin */}
                <div
                  className={`rounded-lg bg-white shadow-2xs transition-colors border ${
                    config.yapeEnabled ? 'border-emerald-300' : 'border-slate-200'
                  }`}
                >
                  <div className="p-4 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => setOpenSection(openSection === 'yape' ? 'bonos' : 'yape')}
                      className="flex items-center gap-2 text-left cursor-pointer min-w-0 flex-1"
                    >
                      <h3 className="font-bold text-base text-slate-900">Yape / Plin</h3>
                      {openSection === 'yape' ? (
                        <IoChevronUpOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <IoChevronDownOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={config.yapeEnabled}
                        onChange={(e) =>
                          handleTogglePaymentMethod('yapeEnabled', 'Yape / Plin', e.target.checked)
                        }
                        className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                      />
                      <span className="text-xs font-medium text-slate-800">Activar</span>
                    </label>
                  </div>

                  {openSection === 'yape' && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold mb-1.5 text-slate-700">Titular:</label>
                        <input
                          type="text"
                          value={config.yapeHolderName}
                          onChange={(e) => setConfig({ ...config, yapeHolderName: e.target.value })}
                          className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white md:text-sm outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-bold mb-1.5 text-slate-700">Número celular:</label>
                        <input
                          type="text"
                          value={config.yapePhone}
                          onChange={(e) => setConfig({ ...config, yapePhone: e.target.value })}
                          className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white md:text-sm font-mono outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Tarjeta 2: Transferencia Bancaria */}
                <div
                  className={`rounded-lg bg-white shadow-2xs transition-colors border ${
                    config.transferEnabled ? 'border-emerald-300' : 'border-slate-200'
                  }`}
                >
                  <div className="p-4 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenSection(openSection === 'transfer' ? 'yape' : 'transfer')
                      }
                      className="flex items-center gap-2 text-left cursor-pointer min-w-0 flex-1"
                    >
                      <h3 className="font-bold text-base text-slate-900">Transferencia Bancaria</h3>
                      {openSection === 'transfer' ? (
                        <IoChevronUpOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <IoChevronDownOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={config.transferEnabled}
                        onChange={(e) =>
                          handleTogglePaymentMethod(
                            'transferEnabled',
                            'Transferencia Bancaria',
                            e.target.checked
                          )
                        }
                        className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                      />
                      <span className="text-xs font-medium text-slate-800">Activar</span>
                    </label>
                  </div>

                  {openSection === 'transfer' && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold mb-1.5 text-slate-700">Banco:</label>
                        <input
                          type="text"
                          value={config.bankName}
                          onChange={(e) => setConfig({ ...config, bankName: e.target.value })}
                          className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white md:text-sm outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-bold mb-1.5 text-slate-700">Moneda:</label>
                        <input
                          type="text"
                          value={config.bankCurrencyLabel}
                          onChange={(e) =>
                            setConfig({ ...config, bankCurrencyLabel: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white md:text-sm outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-bold mb-1.5 text-slate-700">
                          Titular / Razón Social:
                        </label>
                        <input
                          type="text"
                          value={config.bankAccountTitle}
                          onChange={(e) =>
                            setConfig({ ...config, bankAccountTitle: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white md:text-sm outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-bold mb-1.5 text-slate-700">N° Cuenta:</label>
                        <input
                          type="text"
                          value={config.bankAccountNumber}
                          onChange={(e) =>
                            setConfig({ ...config, bankAccountNumber: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white md:text-xs font-mono outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-bold mb-1.5 text-slate-700">CCI:</label>
                        <input
                          type="text"
                          value={config.bankCci}
                          onChange={(e) => setConfig({ ...config, bankCci: e.target.value })}
                          className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white md:text-xs font-mono outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Tarjeta 3: Bono de Bienvenida y Soporte */}
                <div className="border border-emerald-300 rounded-lg bg-white shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setOpenSection(openSection === 'bonos' ? 'yape' : 'bonos')}
                    className="w-full p-4 flex items-center justify-between text-left cursor-pointer"
                  >
                    <h3 className="font-bold text-base text-slate-900">
                      Bono de Bienvenida y Soporte
                    </h3>
                    {openSection === 'bonos' ? (
                      <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
                    ) : (
                      <IoChevronDownOutline className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {openSection === 'bonos' && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold mb-1.5 text-slate-700">
                          Bono al registrar tienda (S/):
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.50"
                          value={config.welcomeBonusPEN}
                          onChange={(e) =>
                            setConfig({ ...config, welcomeBonusPEN: Number(e.target.value) || 0 })
                          }
                          className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white md:text-sm font-mono outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-bold mb-1.5 text-slate-700">
                          WhatsApp Soporte SaaS:
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: 51999999999"
                          value={config.supportWhatsapp}
                          onChange={(e) => setConfig({ ...config, supportWhatsapp: e.target.value })}
                          className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white md:text-sm font-mono outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Columna derecha: Paquetes de Recarga */}
              <div className="lg:col-span-6">
                <div className="border border-emerald-300 rounded-lg p-4 bg-white shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold text-base text-slate-900">Paquetes de Recarga</h3>
                      <p className="text-xs text-slate-500">
                        Montos rápidos y bonos visibles al recargar saldo
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddTier}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#1b4d3e] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition cursor-pointer shrink-0"
                    >
                      <IoAddOutline className="w-4 h-4 shrink-0" />
                      <span>Agregar</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {config.rechargeTiers.map((tier, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-end bg-[#f8fafc] border border-slate-200/80 rounded-md p-2.5 sm:p-2"
                      >
                        <div className="col-span-6 sm:col-span-3">
                          <label className="text-xs font-bold text-slate-500 block">S/</label>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={tier.amount}
                            onChange={(e) =>
                              handleTierChange(idx, { amount: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded font-mono font-bold text-slate-800 md:text-xs"
                          />
                        </div>
                        <div className="col-span-6 sm:col-span-3">
                          <label className="text-xs font-bold text-slate-500 block">
                            Bono (S/)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={tier.bonus}
                            onChange={(e) =>
                              handleTierChange(idx, { bonus: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded font-mono font-bold text-emerald-700 md:text-xs"
                          />
                        </div>
                        <div className="col-span-8 sm:col-span-4">
                          <label className="text-xs font-bold text-slate-500 block">
                            Etiqueta
                          </label>
                          <input
                            type="text"
                            value={tier.label}
                            onChange={(e) => handleTierChange(idx, { label: e.target.value })}
                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded text-slate-800 md:text-xs"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-2 flex items-center justify-end gap-1 pb-0.5 sm:pb-0 sm:pt-3">
                          <button
                            type="button"
                            onClick={() => handleTierChange(idx, { isPopular: !tier.isPopular })}
                            title="Destacar como Popular"
                            className={`p-1.5 rounded border transition cursor-pointer ${
                              tier.isPopular
                                ? 'bg-amber-100 text-amber-700 border-amber-300'
                                : 'bg-white text-slate-400 border-slate-200 hover:text-amber-600'
                            }`}
                          >
                            {tier.isPopular ? (
                              <IoStar className="w-3.5 h-3.5" />
                            ) : (
                              <IoStarOutline className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveTier(idx)}
                            disabled={config.rechargeTiers.length <= 1}
                            title="Eliminar paquete"
                            className="p-1.5 rounded bg-white text-rose-500 border border-slate-200 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <label className="block font-bold mb-1 text-slate-700">
                        Bono libre S/50-99 (S/):
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.50"
                        value={config.customTier50Bonus}
                        onChange={(e) =>
                          setConfig({ ...config, customTier50Bonus: Number(e.target.value) || 0 })
                        }
                        className="w-full px-3 py-2 bg-[#edf2f7] rounded-md md:text-xs font-mono outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1 text-slate-700">
                        Bono libre ≥S/100 (%):
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={config.customTier100Pct}
                        onChange={(e) =>
                          setConfig({ ...config, customTier100Pct: Number(e.target.value) || 0 })
                        }
                        className="w-full px-3 py-2 bg-[#edf2f7] rounded-md md:text-xs font-mono outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </form>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: RUBROS (Diseño Campos adicionales / Productos)             */}
      {/* ===================================================================== */}
      {subTab === 'rubros' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                Rubros de Negocio
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Categorías disponibles para los comercios al registrarse o configurar su tienda.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingRubro(null);
                setRubroName('');
                setRubroSortOrder(rubros.length + 1);
                setShowRubroForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors shadow-2xs cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <IoAddOutline className="w-4 h-4 shrink-0" />
              <span>Agregar rubro</span>
            </button>
          </div>

          {showRubroForm && (
            <form
              onSubmit={handleSaveRubro}
              className="bg-white rounded-lg border border-emerald-300 p-4 shadow-2xs flex flex-col sm:flex-row items-end gap-3 text-xs"
            >
              <div className="flex-1 w-full">
                <label className="block font-bold mb-1 text-slate-700">
                  {editingRubro ? 'Editar nombre del rubro:' : 'Nombre del nuevo rubro:'}
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Restaurante / Comida rápida"
                  value={rubroName}
                  onChange={(e) => setRubroName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-md md:text-sm outline-none focus:bg-white focus:border focus:border-slate-300"
                />
              </div>
              <div className="w-full sm:w-28">
                <label className="block font-bold mb-1 text-slate-700">Orden:</label>
                <input
                  type="number"
                  value={rubroSortOrder}
                  onChange={(e) => setRubroSortOrder(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-md font-mono md:text-sm outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 shrink-0 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setShowRubroForm(false);
                    setEditingRubro(null);
                  }}
                  className="px-3 py-2 text-xs font-bold text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingRubro || !rubroName.trim()}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition cursor-pointer disabled:opacity-50"
                >
                  {savingRubro ? 'Guardando...' : editingRubro ? 'Actualizar' : 'Guardar'}
                </button>
              </div>
            </form>
          )}

          {/* Lista estilo Campos adicionales */}
          <div className="space-y-2.5">
            {loadingRubros ? (
              <div className="space-y-2.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="bg-white rounded-lg p-3.5 px-4 flex items-center justify-between gap-3 border border-slate-200"
                  >
                    <div className="flex items-center gap-3 flex-1">
                      <Skeleton className="w-7 h-7 rounded-md shrink-0" />
                      <div className="space-y-1.5 flex-1 max-w-xs">
                        <Skeleton className="w-36 h-3.5 rounded" />
                        <Skeleton className="w-24 h-2.5 rounded" />
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Skeleton className="w-16 h-6 rounded-md" />
                      <Skeleton className="w-7 h-7 rounded-md" />
                    </div>
                  </div>
                ))}
              </div>
            ) : rubros.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 bg-white rounded-lg border border-slate-200">
                No hay rubros registrados.
              </div>
            ) : (
              rubros.map((r) => (
                <div
                  key={r.id}
                  className={`bg-white rounded-lg p-3.5 px-4 flex items-center justify-between gap-2 sm:gap-3 border shadow-2xs transition ${
                    r.isActive ? 'border-emerald-300' : 'border-slate-200 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <span className="w-7 h-7 rounded-md bg-[#edf2f7] text-slate-700 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                      {r.sortOrder}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 truncate">{r.name}</div>
                      <div className="text-xs font-mono text-slate-400 truncate">{r.id}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <label className="flex items-center gap-2 cursor-pointer select-none text-xs">
                      <input
                        type="checkbox"
                        checked={r.isActive}
                        onChange={() => handleToggleRubroActive(r)}
                        className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
                      />
                      <span className="font-medium text-slate-700 hidden sm:inline">Activar</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingRubro(r);
                        setRubroName(r.name);
                        setRubroSortOrder(r.sortOrder);
                        setShowRubroForm(true);
                      }}
                      title="Editar rubro"
                      className="p-1.5 text-slate-500 hover:text-[#1b4d3e] hover:bg-emerald-50 rounded-md transition cursor-pointer"
                    >
                      <IoCreateOutline className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={deletingRubroId === r.id}
                      onClick={() => handleDeleteRubro(r)}
                      title="Eliminar rubro"
                      className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition cursor-pointer disabled:opacity-50"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: EQUIPO Y ROLES (Estilo ReportesView)                       */}
      {/* ===================================================================== */}
      {subTab === 'equipo' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
              Equipo y Roles de Acceso
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Administra quién tiene permisos de operador o SuperAdmin dentro de la plataforma.
            </p>
          </div>

          {!isSuperAdmin && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center gap-2">
              <IoShieldCheckmarkOutline className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Solo los usuarios con rol <b>SUPERADMIN</b> pueden modificar roles administrativos.
              </span>
            </div>
          )}

          {/* Barra de filtro estilo ReportsView */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="w-full md:w-auto overflow-x-auto max-w-full pb-1 md:pb-0">
              <div className="inline-flex w-max rounded-md shadow-2xs bg-white">
                <button
                  type="button"
                  onClick={() => setUserRoleFilter('admins')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-l-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    userRoleFilter === 'admins'
                      ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Administradores
                </button>
                <button
                  type="button"
                  onClick={() => setUserRoleFilter('users')}
                  className={`px-3 py-1.5 text-xs font-semibold border-t border-b border-r transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    userRoleFilter === 'users'
                      ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Comercios
                </button>
                <button
                  type="button"
                  onClick={() => setUserRoleFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-r-md border-t border-b border-r transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    userRoleFilter === 'all'
                      ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Todos
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadUsers(userRoleFilter, userSearch);
              }}
              className="flex items-center gap-2 w-full md:w-auto"
            >
              <div className="relative flex-1 min-w-0 md:w-64">
                <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por correo o tienda..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 md:text-xs bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition cursor-pointer shrink-0"
              >
                Buscar
              </button>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs md:text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Usuario / Correo</th>
                    <th className="py-3 px-4">Tienda asociada</th>
                    <th className="py-3 px-4">Rol</th>
                    <th className="py-3 px-4 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loadingUsers ? (
                    <TableRowsSkeleton rows={5} cols={4} />
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400 text-xs">
                        No se encontraron usuarios bajo este criterio.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const isSelf = Boolean(currentUserId && u.id === currentUserId);
                      const disabledControls = !isSuperAdmin || isSelf || updatingUserId === u.id;
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span>{u.email}</span>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-800 rounded">
                                  TÚ
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-xs">
                            {u.stores && u.stores.length > 0 ? (
                              u.stores.map((st) => (
                                <div key={st.id} className="text-slate-700">
                                  <span className="font-semibold">{st.businessName}</span>
                                </div>
                              ))
                            ) : (
                              <span className="text-slate-400 italic">Sin tienda</span>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            <select
                              disabled={disabledControls}
                              value={u.role}
                              onChange={(e) =>
                                handleRoleChange(u, {
                                  role: e.target.value as 'user' | 'admin' | 'superadmin',
                                })
                              }
                              className="px-2.5 py-1.5 md:text-xs font-bold bg-[#edf2f7] border border-transparent focus:border-slate-300 rounded-md text-slate-800 outline-none disabled:opacity-60"
                            >
                              <option value="user">Usuario (Comercio)</option>
                              <option value="admin">Admin (Operador)</option>
                              <option value="superadmin">SuperAdmin (Total)</option>
                            </select>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              disabled={disabledControls}
                              onClick={() => handleRoleChange(u, { isActive: !u.isActive })}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold transition disabled:opacity-50 cursor-pointer ${
                                u.isActive
                                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                  : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                              }`}
                            >
                              {u.isActive ? 'Activo' : 'Desactivado'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
