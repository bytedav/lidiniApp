import React, { useState, useEffect } from 'react';
import {
  IoSettingsOutline,
  IoWalletOutline,
  IoPricetagsOutline,
  IoPeopleOutline,
  IoSaveOutline,
  IoAddOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoShieldCheckmarkOutline,
  IoCreateOutline,
  IoSearchOutline,
  IoStarOutline,
  IoStar,
} from 'react-icons/io5';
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

interface AdminConfiguracionProps {
  adminRole: string;
  currentUserId?: string;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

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
  supportWhatsapp: '51934159235',
};

export const AdminConfiguracion: React.FC<AdminConfiguracionProps> = ({
  adminRole,
  currentUserId,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'cobros' | 'rubros' | 'equipo'>('cobros');

  // --- Sub-tab 1: Cuentas de Cobro & Bonos ---
  const [config, setConfig] = useState<SaasConfig>(DEFAULT_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  // --- Sub-tab 2: Rubros ---
  const [rubros, setRubros] = useState<AdminBusinessCategory[]>([]);
  const [loadingRubros, setLoadingRubros] = useState(false);
  const [rubroName, setRubroName] = useState('');
  const [rubroSortOrder, setRubroSortOrder] = useState<number>(0);
  const [editingRubro, setEditingRubro] = useState<AdminBusinessCategory | null>(null);
  const [savingRubro, setSavingRubro] = useState(false);
  const [deletingRubroId, setDeletingRubroId] = useState<string | null>(null);

  // --- Sub-tab 3: Equipo y Roles ---
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userRoleFilter, setUserRoleFilter] = useState<'admins' | 'users' | 'all'>('admins');
  const [userSearch, setUserSearch] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const isSuperAdmin = adminRole === 'superadmin';

  const loadConfig = async () => {
    setLoadingConfig(true);
    const cfg = await fetchSaasConfig();
    if (cfg) setConfig(cfg);
    setLoadingConfig(false);
  };

  const loadRubros = async () => {
    setLoadingRubros(true);
    const list = await fetchAdminRubros();
    setRubros(list);
    setLoadingRubros(false);
  };

  const loadUsers = async (filter = userRoleFilter, q = userSearch) => {
    setLoadingUsers(true);
    const list = await fetchAdminUsers(filter, q);
    setUsers(list);
    setLoadingUsers(false);
  };

  useEffect(() => {
    loadConfig();
  }, []);

  useEffect(() => {
    if (subTab === 'rubros' && rubros.length === 0) {
      loadRubros();
    } else if (subTab === 'equipo') {
      loadUsers(userRoleFilter, userSearch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  useEffect(() => {
    if (subTab === 'equipo') {
      loadUsers(userRoleFilter, userSearch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userRoleFilter]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    const res = await updateSaasConfig(config);
    setSavingConfig(false);
    if (res.success && res.config) {
      setConfig(res.config);
      onToast('Configuración del SaaS actualizada correctamente');
    } else {
      onToast(res.error || 'Error al guardar configuración', 'error');
    }
  };

  const handleTierChange = (idx: number, patch: Partial<SaasRechargeTier>) => {
    setConfig((prev) => {
      const next = [...prev.rechargeTiers];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, rechargeTiers: next };
    });
  };

  const handleAddTier = () => {
    setConfig((prev) => ({
      ...prev,
      rechargeTiers: [
        ...prev.rechargeTiers,
        { amount: 300, bonus: 40, label: 'Corporativo', isPopular: false },
      ],
    }));
  };

  const handleRemoveTier = (idx: number) => {
    setConfig((prev) => ({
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
      loadRubros();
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
      loadRubros();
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
      loadRubros();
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
      loadUsers(userRoleFilter, userSearch);
    } else {
      onToast(res.error || 'No se pudo actualizar permisos', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Barra de Sub-pestañas */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IoSettingsOutline className="w-5 h-5 text-[#164e43]" />
          <h3 className="font-bold text-slate-900 text-sm md:text-base">
            Configuración Global del SaaS
          </h3>
        </div>

        <div className="flex bg-slate-100 p-1 rounded-lg text-xs font-semibold overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubTab('cobros')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition whitespace-nowrap cursor-pointer ${
              subTab === 'cobros'
                ? 'bg-white text-[#164e43] shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <IoWalletOutline className="w-3.5 h-3.5" />
            <span>Cobros y Bonos</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rubros')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition whitespace-nowrap cursor-pointer ${
              subTab === 'rubros'
                ? 'bg-white text-[#164e43] shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <IoPricetagsOutline className="w-3.5 h-3.5" />
            <span>Rubros ({rubros.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('equipo')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition whitespace-nowrap cursor-pointer ${
              subTab === 'equipo'
                ? 'bg-white text-[#164e43] shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <IoPeopleOutline className="w-3.5 h-3.5" />
            <span>Equipo y Roles</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SUB-TAB 1: CUENTAS DE COBRO, BONO DE BIENVENIDA Y PAQUETES DE RECARGA */}
      {/* ===================================================================== */}
      {subTab === 'cobros' && (
        <form onSubmit={handleSaveConfig} className="space-y-6">
          {loadingConfig ? (
            <div className="bg-white rounded-xl border border-slate-100 p-12 text-center text-slate-400 text-xs">
              <IoRefreshOutline className="w-6 h-6 animate-spin mx-auto mb-2 text-[#164e43]" />
              Cargando configuración financiera...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Yape / Plin */}
                <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">Cuenta Yape / Plin</h4>
                      <p className="text-[11px] text-slate-500">
                        Se muestra en la ventana de recargas del cliente
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.yapeEnabled}
                        onChange={(e) => setConfig({ ...config, yapeEnabled: e.target.checked })}
                        className="rounded border-slate-300 text-[#164e43] focus:ring-[#164e43]"
                      />
                      <span>Habilitado</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Titular de la cuenta:
                      </label>
                      <input
                        type="text"
                        value={config.yapeHolderName}
                        onChange={(e) => setConfig({ ...config, yapeHolderName: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Número Yape / Plin:
                      </label>
                      <input
                        type="text"
                        value={config.yapePhone}
                        onChange={(e) => setConfig({ ...config, yapePhone: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Bono de Bienvenida (S/):
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.50"
                        value={config.welcomeBonusPEN}
                        onChange={(e) =>
                          setConfig({ ...config, welcomeBonusPEN: Number(e.target.value) || 0 })
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                      />
                      <span className="text-[10px] text-slate-400">
                        Otorgado automáticamente a nuevas empresas
                      </span>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        WhatsApp Soporte SaaS:
                      </label>
                      <input
                        type="text"
                        placeholder="51934159235"
                        value={config.supportWhatsapp}
                        onChange={(e) => setConfig({ ...config, supportWhatsapp: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                      />
                    </div>
                  </div>
                </div>

                {/* Transferencia Bancaria */}
                <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">Transferencia Bancaria</h4>
                      <p className="text-[11px] text-slate-500">
                        Cuenta bancaria corporativa para recargas
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.transferEnabled}
                        onChange={(e) =>
                          setConfig({ ...config, transferEnabled: e.target.checked })
                        }
                        className="rounded border-slate-300 text-[#164e43] focus:ring-[#164e43]"
                      />
                      <span>Habilitado</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Banco:</label>
                      <input
                        type="text"
                        value={config.bankName}
                        onChange={(e) => setConfig({ ...config, bankName: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Moneda:</label>
                      <input
                        type="text"
                        value={config.bankCurrencyLabel}
                        onChange={(e) =>
                          setConfig({ ...config, bankCurrencyLabel: e.target.value })
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Razón Social / Titular:
                      </label>
                      <input
                        type="text"
                        value={config.bankAccountTitle}
                        onChange={(e) => setConfig({ ...config, bankAccountTitle: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Número de Cuenta:
                      </label>
                      <input
                        type="text"
                        value={config.bankAccountNumber}
                        onChange={(e) =>
                          setConfig({ ...config, bankAccountNumber: e.target.value })
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">CCI:</label>
                      <input
                        type="text"
                        value={config.bankCci}
                        onChange={(e) => setConfig({ ...config, bankCci: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Paquetes de Recarga y Reglas de Bonos */}
              <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">
                      Paquetes de Recarga y Bonos Promocionales
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Configura los montos rápidos y bonificaciones que ven los comercios al recargar
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddTier}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition cursor-pointer"
                  >
                    <IoAddOutline className="w-4 h-4" />
                    <span>Agregar Paquete</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {config.rechargeTiers.map((tier, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-50/80 border border-slate-200/70 rounded-lg p-2.5 text-xs"
                    >
                      <div className="col-span-6 sm:col-span-3">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                          Monto (S/)
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={tier.amount}
                          onChange={(e) =>
                            handleTierChange(idx, { amount: Number(e.target.value) || 0 })
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded font-mono font-bold text-slate-800"
                        />
                      </div>
                      <div className="col-span-6 sm:col-span-3">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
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
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded font-mono font-bold text-emerald-700"
                        />
                      </div>
                      <div className="col-span-8 sm:col-span-4">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                          Etiqueta
                        </label>
                        <input
                          type="text"
                          value={tier.label}
                          onChange={(e) => handleTierChange(idx, { label: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded text-slate-800"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2 flex items-center justify-end gap-1.5 pt-4 sm:pt-0">
                        <button
                          type="button"
                          onClick={() => handleTierChange(idx, { isPopular: !tier.isPopular })}
                          title={tier.isPopular ? 'Destacado como Popular' : 'Marcar como Popular'}
                          className={`p-1.5 rounded-lg border transition cursor-pointer ${
                            tier.isPopular
                              ? 'bg-amber-100 text-amber-700 border-amber-300'
                              : 'bg-white text-slate-400 border-slate-200 hover:text-amber-600'
                          }`}
                        >
                          {tier.isPopular ? (
                            <IoStar className="w-4 h-4" />
                          ) : (
                            <IoStarOutline className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveTier(idx)}
                          disabled={config.rechargeTiers.length <= 1}
                          title="Eliminar paquete"
                          className="p-1.5 rounded-lg bg-white text-rose-500 border border-slate-200 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Bono monto libre S/ 50 - S/ 99 (S/ fijos):
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.50"
                      value={config.customTier50Bonus}
                      onChange={(e) =>
                        setConfig({ ...config, customTier50Bonus: Number(e.target.value) || 0 })
                      }
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Bono monto libre desde S/ 100 (%):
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
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-xl shadow-2xs transition cursor-pointer disabled:opacity-60"
                >
                  <IoSaveOutline className="w-4 h-4" />
                  <span>{savingConfig ? 'Guardando...' : 'Guardar Configuración'}</span>
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: RUBROS (business_categories)                               */}
      {/* ===================================================================== */}
      {subTab === 'rubros' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Formulario Agregar / Editar Rubro */}
          <form
            onSubmit={handleSaveRubro}
            className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs space-y-4 h-fit"
          >
            <h4 className="font-bold text-slate-900 text-sm">
              {editingRubro ? 'Editar Rubro' : 'Nuevo Rubro de Negocio'}
            </h4>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Nombre del Rubro:
              </label>
              <input
                type="text"
                required
                placeholder="Ej: Restaurante / Comida rápida"
                value={rubroName}
                onChange={(e) => setRubroName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Orden de aparición:
              </label>
              <input
                type="number"
                value={rubroSortOrder}
                onChange={(e) => setRubroSortOrder(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              {editingRubro && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingRubro(null);
                    setRubroName('');
                    setRubroSortOrder(0);
                  }}
                  className="flex-1 py-2 px-3 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                >
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                disabled={savingRubro || !rubroName.trim()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-4 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition cursor-pointer disabled:opacity-50"
              >
                <IoSaveOutline className="w-4 h-4" />
                <span>{savingRubro ? 'Guardando...' : editingRubro ? 'Actualizar' : 'Crear Rubro'}</span>
              </button>
            </div>
          </form>

          {/* Listado de Rubros */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                Categorías disponibles en el registro de tiendas
              </span>
              <button
                type="button"
                onClick={loadRubros}
                className="p-1.5 text-slate-500 hover:text-slate-900 bg-slate-100 rounded-lg transition cursor-pointer"
                title="Refrescar rubros"
              >
                <IoRefreshOutline className={`w-4 h-4 ${loadingRubros ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {loadingRubros ? (
                <div className="py-10 text-center text-xs text-slate-400">Cargando rubros...</div>
              ) : rubros.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No hay rubros registrados aún.
                </div>
              ) : (
                rubros.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 px-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-mono font-bold text-[11px] flex items-center justify-center shrink-0">
                        {r.sortOrder}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{r.name}</div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">{r.id}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleRubroActive(r)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                          r.isActive
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                        }`}
                      >
                        {r.isActive ? (
                          <>
                            <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                            <span>Activo</span>
                          </>
                        ) : (
                          <>
                            <IoCloseCircleOutline className="w-3.5 h-3.5" />
                            <span>Oculto</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingRubro(r);
                          setRubroName(r.name);
                          setRubroSortOrder(r.sortOrder);
                        }}
                        title="Editar rubro"
                        className="p-1.5 text-slate-500 hover:text-[#164e43] bg-slate-100 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                      >
                        <IoCreateOutline className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        disabled={deletingRubroId === r.id}
                        onClick={() => handleDeleteRubro(r)}
                        title="Eliminar rubro"
                        className="p-1.5 text-rose-500 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg transition cursor-pointer disabled:opacity-50"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: EQUIPO ADMINISTRATIVO Y ROLES DE USUARIOS                  */}
      {/* ===================================================================== */}
      {subTab === 'equipo' && (
        <div className="space-y-4">
          {!isSuperAdmin && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
              <IoShieldCheckmarkOutline className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Solo los usuarios con rol <b>SUPERADMIN</b> pueden promover, degradar o suspender
                cuentas administrativas.
              </span>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="flex bg-slate-100 p-1 rounded-lg text-xs font-semibold w-full md:w-auto">
              <button
                type="button"
                onClick={() => setUserRoleFilter('admins')}
                className={`px-3 py-1.5 rounded-md transition whitespace-nowrap cursor-pointer ${
                  userRoleFilter === 'admins'
                    ? 'bg-white text-[#164e43] shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Administradores
              </button>
              <button
                type="button"
                onClick={() => setUserRoleFilter('users')}
                className={`px-3 py-1.5 rounded-md transition whitespace-nowrap cursor-pointer ${
                  userRoleFilter === 'users'
                    ? 'bg-white text-slate-900 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Comercios
              </button>
              <button
                type="button"
                onClick={() => setUserRoleFilter('all')}
                className={`px-3 py-1.5 rounded-md transition whitespace-nowrap cursor-pointer ${
                  userRoleFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todos
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadUsers(userRoleFilter, userSearch);
              }}
              className="flex items-center gap-2 w-full md:w-auto"
            >
              <div className="relative flex-1 md:w-64">
                <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por correo o tienda..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-2 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition cursor-pointer"
              >
                Buscar
              </button>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs md:text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Usuario / Correo</th>
                    <th className="py-3 px-4">Tienda asociada</th>
                    <th className="py-3 px-4">Rol</th>
                    <th className="py-3 px-4 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loadingUsers ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400 text-xs">
                        Cargando usuarios...
                      </td>
                    </tr>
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
                                <span className="px-1.5 py-0.5 text-[10px] font-extrabold bg-emerald-100 text-emerald-800 rounded">
                                  TÚ
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">{u.id}</div>
                          </td>

                          <td className="py-3 px-4 text-xs">
                            {u.stores && u.stores.length > 0 ? (
                              u.stores.map((st) => (
                                <div key={st.id} className="text-slate-700">
                                  <span className="font-semibold">{st.businessName}</span>{' '}
                                  <span className="font-mono text-slate-400">/{st.username}</span>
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
                              className="px-2.5 py-1.5 text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 disabled:opacity-60"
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
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition disabled:opacity-50 ${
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
