import React, { useState, useEffect, useMemo } from 'react';
import {
  IoAddOutline,
  IoTrashOutline,
  IoCloseOutline,
  IoShieldCheckmarkOutline,
  IoCreateOutline,
  IoSearchOutline,
  IoStarOutline,
  IoStar,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoCopyOutline,
  IoFlashOutline,
  IoCheckmarkOutline,
  IoWarningOutline,
} from '../../components/Icons';
import { SubTabsNav } from '../../components/SubTabsNav';
import {
  SaasConfig,
  SaasRechargeTier,
  AdminBusinessCategory,
  AdminUserItem,
  PlatformMercadoPagoConfigDTO,
  fetchSaasConfig,
  updateSaasConfig,
  fetchPlatformMpConfig,
  savePlatformMpConfig,
  testPlatformMpConfig,
  fetchAdminRubros,
  saveAdminRubro,
  deleteAdminRubro,
  fetchAdminUsers,
  updateAdminUserRole,
} from '../../services/adminService';
import { useLiveSync } from '../../hooks/useLiveSync';
import { createSessionSwrStore } from '../../lib/swrStorage';
import { Skeleton } from '../../components/Skeleton';
import { Alert, AlertDescription } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Checkbox } from '../../components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../components/ui/collapsible';
import { DataTable, type LidiniColumnDef } from '../../components/ui/data-table';
import { Empty, EmptyDescription, EmptyHeader } from '../../components/ui/empty';
import { Input } from '../../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from '../../components/ui/input-group';
import { Label } from '../../components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '../../components/ui/toggle-group';

interface AdminConfiguracionProps {
  adminRole: string;
  currentUserId?: string;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type ConfigSubTab = 'cobros' | 'rubros' | 'equipo';

const DEFAULT_CONFIG: SaasConfig = {
  id: 'default',
  welcomeBonusPEN: 15,
  yapeHolderName: '',
  yapePhone: '',
  yapeEnabled: false,
  bankName: '',
  bankAccountTitle: '',
  bankAccountNumber: '',
  bankCci: '',
  bankCurrencyLabel: 'Soles',
  transferEnabled: false,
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

const adminConfigSwrCache = createSessionSwrStore<{
  config?: SaasConfig;
  rubros?: AdminBusinessCategory[];
  users?: AdminUserItem[];
}>('admin-config', { maxChars: 400_000 });

export const AdminConfiguracion: React.FC<AdminConfiguracionProps> = ({
  adminRole,
  currentUserId,
  onToast,
}) => {
  const cachedData = adminConfigSwrCache.get('default');
  const [subTab, setSubTab] = useState<ConfigSubTab>('cobros');

  // --- Sub-tab 1: Cuentas de Cobro & Bonos ---
  const [config, setConfig] = useState<SaasConfig>(() => cachedData?.config ?? DEFAULT_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(() => !cachedData?.config);
  const [savingConfig, setSavingConfig] = useState(false);
  const [openSection, setOpenSection] = useState<'yape' | 'transfer' | 'mercadopago' | 'bonos' | 'paquetes'>('yape');
  const [mpConfig, setMpConfig] = useState<PlatformMercadoPagoConfigDTO | null>(null);
  const [mpEnabled, setMpEnabled] = useState(false);
  const [mpEnvironment, setMpEnvironment] = useState<'production' | 'sandbox'>('production');
  const [mpPublicKey, setMpPublicKey] = useState('');
  const [mpAccessToken, setMpAccessToken] = useState('');
  const [mpWebhookSecret, setMpWebhookSecret] = useState('');
  const [savingMpConfig, setSavingMpConfig] = useState(false);
  const [testingMpConfig, setTestingMpConfig] = useState(false);
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState(false);
  const mpDirtyRef = React.useRef(false);

  // --- Sub-tab 2: Rubros (carga bajo demanda al abrir sub-tab) ---
  const [rubros, setRubros] = useState<AdminBusinessCategory[]>(() => cachedData?.rubros ?? []);
  const [rubrosLoaded, setRubrosLoaded] = useState(() => Boolean(cachedData?.rubros));
  const [loadingRubros, setLoadingRubros] = useState(false);
  const [rubroName, setRubroName] = useState('');
  const [rubroSortOrder, setRubroSortOrder] = useState<number>(0);
  const [editingRubro, setEditingRubro] = useState<AdminBusinessCategory | null>(null);
  const [savingRubro, setSavingRubro] = useState(false);
  const [deletingRubroId, setDeletingRubroId] = useState<string | null>(null);
  const [showRubroForm, setShowRubroForm] = useState(false);

  // --- Sub-tab 3: Equipo y Roles (carga bajo demanda al abrir sub-tab) ---
  const [users, setUsers] = useState<AdminUserItem[]>(() => cachedData?.users ?? []);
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

  const applyLoadedMpConfig = (loaded: PlatformMercadoPagoConfigDTO | null) => {
    if (!loaded) return;
    setMpConfig(loaded);
    if (!mpDirtyRef.current) {
      setMpEnabled(Boolean(loaded.enabled));
      setMpEnvironment(loaded.environment === 'sandbox' ? 'sandbox' : 'production');
      setMpPublicKey(loaded.publicKey || '');
    }
  };

  const loadConfig = async (silent = false) => {
    if (!silent) setLoadingConfig(true);
    const [cfg, mp] = await Promise.all([fetchSaasConfig(), fetchPlatformMpConfig()]);
    if (cfg && (!silent || (!configDirtyRef.current && !savingConfig))) {
      setConfig(cfg);
      adminConfigSwrCache.set('default', {
        ...adminConfigSwrCache.get('default'),
        config: cfg,
      });
    }
    if (mp) {
      applyLoadedMpConfig(mp);
    }
    if (!silent) setLoadingConfig(false);
  };

  const loadRubros = async (silent = false) => {
    if (!silent) setLoadingRubros(true);
    const list = await fetchAdminRubros();
    setRubros(list);
    setRubrosLoaded(true);
    adminConfigSwrCache.set('default', {
      ...adminConfigSwrCache.get('default'),
      rubros: list,
    });
    if (!silent) setLoadingRubros(false);
  };

  const loadUsers = async (filter = userRoleFilter, q = userSearch, silent = false) => {
    if (!silent) setLoadingUsers(true);
    const list = await fetchAdminUsers(filter, q);
    setUsers(list);
    if (filter === 'admins' && !q) {
      adminConfigSwrCache.set('default', {
        ...adminConfigSwrCache.get('default'),
        users: list,
      });
    }
    if (!silent) setLoadingUsers(false);
  };

  useEffect(() => {
    loadConfig(Boolean(cachedData?.config));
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
      if (
        subTab === 'cobros' &&
        !configDirtyRef.current &&
        !mpDirtyRef.current &&
        !savingConfig &&
        !savingMpConfig
      ) {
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

  const handleSaveMpCredentials = async (silentToast = false): Promise<boolean> => {
    setSavingMpConfig(true);
    const res = await savePlatformMpConfig({
      enabled: mpEnabled,
      environment: mpEnvironment,
      publicKey: mpPublicKey,
      ...(mpAccessToken.trim() ? { accessToken: mpAccessToken.trim() } : {}),
      ...(mpWebhookSecret.trim() ? { webhookSecret: mpWebhookSecret.trim() } : {}),
    });
    setSavingMpConfig(false);
    if (res.success && res.config) {
      mpDirtyRef.current = false;
      setMpAccessToken('');
      setMpWebhookSecret('');
      applyLoadedMpConfig(res.config);
      if (!silentToast) {
        onToast('Credenciales de Mercado Pago Suscripciones guardadas');
      }
      return true;
    }
    onToast(res.error || 'No se pudieron guardar las credenciales de Mercado Pago', 'error');
    return false;
  };

  const handleToggleMpEnabled = async (next: boolean) => {
    const prev = mpEnabled;
    setMpEnabled(next);
    const res = await savePlatformMpConfig({
      enabled: next,
      environment: mpEnvironment,
      publicKey: mpPublicKey,
      ...(mpAccessToken.trim() ? { accessToken: mpAccessToken.trim() } : {}),
      ...(mpWebhookSecret.trim() ? { webhookSecret: mpWebhookSecret.trim() } : {}),
    });
    if (res.success && res.config) {
      mpDirtyRef.current = false;
      setMpAccessToken('');
      setMpWebhookSecret('');
      applyLoadedMpConfig(res.config);
      onToast(`Mercado Pago Suscripciones ${next ? 'activado' : 'desactivado'}`);
    } else {
      setMpEnabled(prev);
      setOpenSection('mercadopago');
      onToast(res.error || 'Configura primero el Access Token de Mercado Pago', 'error');
    }
  };

  const handleTestMpConnection = async () => {
    setTestingMpConfig(true);
    const res = await testPlatformMpConfig(mpAccessToken.trim() || undefined);
    if (res.success) {
      let latestConfig = res.config || mpConfig;
      const hasUnsavedMp =
        mpDirtyRef.current || Boolean(mpAccessToken.trim()) || Boolean(mpWebhookSecret.trim());
      if (hasUnsavedMp) {
        const saved = await savePlatformMpConfig({
          enabled: mpEnabled,
          environment: mpEnvironment,
          publicKey: mpPublicKey,
          ...(mpAccessToken.trim() ? { accessToken: mpAccessToken.trim() } : {}),
          ...(mpWebhookSecret.trim() ? { webhookSecret: mpWebhookSecret.trim() } : {}),
        });
        if (saved.success && saved.config) {
          mpDirtyRef.current = false;
          setMpAccessToken('');
          setMpWebhookSecret('');
          const verified = await testPlatformMpConfig();
          latestConfig = verified.config || saved.config;
        }
      }
      setTestingMpConfig(false);
      if (latestConfig) applyLoadedMpConfig(latestConfig);
      onToast(`Conexión verificada · ${res.accountLabel || res.collectorId}`);
    } else {
      setTestingMpConfig(false);
      if (res.config) {
        setMpConfig(res.config);
      }
      onToast(res.error || 'No se pudo verificar la cuenta de Mercado Pago', 'error');
    }
  };

  const mpWebhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhooks/mercadopago/subscriptions`
      : '/api/webhooks/mercadopago/subscriptions';

  const handleCopyWebhookUrl = () => {
    navigator.clipboard?.writeText(mpWebhookUrl);
    setCopiedWebhookUrl(true);
    window.setTimeout(() => setCopiedWebhookUrl(false), 1800);
  };

  const handleSaveConfig = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSavingConfig(true);
    const res = await updateSaasConfig(config);
    let mpOk = true;
    if (mpDirtyRef.current || mpAccessToken.trim() || mpWebhookSecret.trim()) {
      mpOk = await handleSaveMpCredentials(true);
    }
    setSavingConfig(false);
    if (res.success && res.config) {
      configDirtyRef.current = false;
      setConfig(res.config);
      if (mpOk) {
        onToast('Configuración guardada correctamente');
      }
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
    <div className="space-y-3 animate-fade-in">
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
          className="space-y-3"
        >
          {/* Header limpio sin caja exterior, igual a SettingsView */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                Cuentas de Cobro y Bonos
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Configura las cuentas receptoras, bono de bienvenida y paquetes visibles para los comercios.
              </p>
            </div>
            <Button
              type="submit"
              size="sm"
              disabled={savingConfig || loadingConfig}
              className="h-11 md:h-8 shrink-0 self-start sm:self-auto"
            >
              {savingConfig ? 'Guardando...' : 'Guardar'}
            </Button>
          </div>

          {loadingConfig ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              <div className="lg:col-span-6 space-y-2.5">
                {[0, 1].map((i) => (
                  <div key={i} className="rounded-lg bg-white border border-slate-200 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <Skeleton className="w-32 h-5 rounded" />
                      <Skeleton className="w-12 h-6 rounded-full" />
                    </div>
                    <Skeleton className="w-full h-9 rounded-md" />
                    <Skeleton className="w-3/4 h-9 rounded-md" />
                  </div>
                ))}
              </div>
              <div className="lg:col-span-6 space-y-2.5">
                <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-2">
                  <Skeleton className="w-40 h-5 rounded" />
                  <Skeleton className="w-full h-24 rounded-md" />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start text-xs text-slate-800">
              {/* Columna izquierda: Cuentas de Cobro (estilo Medios de Pago) */}
              <div className="lg:col-span-6 space-y-2.5">
                {/* Tarjeta 1: Yape / Plin */}
                <Card
                  className={`rounded-xl transition-colors border overflow-hidden shadow-2xs ${
                    config.yapeEnabled ? 'border-emerald-200/90' : 'border-slate-200/80'
                  }`}
                >
                  <Collapsible
                    open={openSection === 'yape'}
                    onOpenChange={(isOpen) => setOpenSection(isOpen ? 'yape' : 'bonos')}
                  >
                    <div className="p-3 flex flex-wrap items-center justify-between gap-2">
                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-auto min-h-11 md:min-h-0 p-0 hover:bg-transparent flex items-center justify-start gap-2 text-left min-w-0 flex-1"
                        >
                          <h3 className="font-bold text-base text-slate-900">Yape / Plin</h3>
                          {openSection === 'yape' ? (
                            <IoChevronUpOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          ) : (
                            <IoChevronDownOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                        </Button>
                      </CollapsibleTrigger>
                      <Label className="flex items-center gap-2 cursor-pointer select-none font-normal">
                        <Checkbox
                          checked={config.yapeEnabled}
                          onCheckedChange={(checked) =>
                            handleTogglePaymentMethod('yapeEnabled', 'Yape / Plin', Boolean(checked))
                          }
                        />
                        <span className="text-xs font-medium text-slate-800">Activar</span>
                      </Label>
                    </div>

                    <CollapsibleContent className="px-3 pb-3 pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">Titular:</Label>
                        <Input
                          type="text"
                          value={config.yapeHolderName}
                          onChange={(e) => setConfig({ ...config, yapeHolderName: e.target.value })}
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white"
                        />
                      </div>
                      <div>
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">Número celular:</Label>
                        <Input
                          type="text"
                          value={config.yapePhone}
                          onChange={(e) => setConfig({ ...config, yapePhone: e.target.value })}
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono"
                        />
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </Card>

                {/* Tarjeta 2: Transferencia Bancaria */}
                <Card
                  className={`rounded-xl transition-colors border overflow-hidden shadow-2xs ${
                    config.transferEnabled ? 'border-emerald-200/90' : 'border-slate-200/80'
                  }`}
                >
                  <Collapsible
                    open={openSection === 'transfer'}
                    onOpenChange={(isOpen) => setOpenSection(isOpen ? 'transfer' : 'yape')}
                  >
                    <div className="p-3 flex flex-wrap items-center justify-between gap-2">
                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-auto min-h-11 md:min-h-0 p-0 hover:bg-transparent flex items-center justify-start gap-2 text-left min-w-0 flex-1"
                        >
                          <h3 className="font-bold text-base text-slate-900">Transferencia Bancaria</h3>
                          {openSection === 'transfer' ? (
                            <IoChevronUpOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          ) : (
                            <IoChevronDownOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                        </Button>
                      </CollapsibleTrigger>
                      <Label className="flex items-center gap-2 cursor-pointer select-none font-normal">
                        <Checkbox
                          checked={config.transferEnabled}
                          onCheckedChange={(checked) =>
                            handleTogglePaymentMethod(
                              'transferEnabled',
                              'Transferencia Bancaria',
                              Boolean(checked)
                            )
                          }
                        />
                        <span className="text-xs font-medium text-slate-800">Activar</span>
                      </Label>
                    </div>

                    <CollapsibleContent className="px-3 pb-3 pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">Banco:</Label>
                        <Input
                          type="text"
                          value={config.bankName}
                          onChange={(e) => setConfig({ ...config, bankName: e.target.value })}
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white"
                        />
                      </div>
                      <div>
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">Moneda:</Label>
                        <Input
                          type="text"
                          value={config.bankCurrencyLabel}
                          onChange={(e) =>
                            setConfig({ ...config, bankCurrencyLabel: e.target.value })
                          }
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">
                          Titular / Razón Social:
                        </Label>
                        <Input
                          type="text"
                          value={config.bankAccountTitle}
                          onChange={(e) =>
                            setConfig({ ...config, bankAccountTitle: e.target.value })
                          }
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white"
                        />
                      </div>
                      <div>
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">N° Cuenta:</Label>
                        <Input
                          type="text"
                          value={config.bankAccountNumber}
                          onChange={(e) =>
                            setConfig({ ...config, bankAccountNumber: e.target.value })
                          }
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-xs"
                        />
                      </div>
                      <div>
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">CCI:</Label>
                        <Input
                          type="text"
                          value={config.bankCci}
                          onChange={(e) => setConfig({ ...config, bankCci: e.target.value })}
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-xs"
                        />
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </Card>

                {/* Tarjeta 3: Mercado Pago Suscripciones */}
                <Card
                  className={`rounded-xl transition-colors border overflow-hidden shadow-2xs ${
                    mpEnabled ? 'border-emerald-200/90' : 'border-slate-200/80'
                  }`}
                >
                  <Collapsible
                    open={openSection === 'mercadopago'}
                    onOpenChange={(isOpen) => setOpenSection(isOpen ? 'mercadopago' : 'yape')}
                  >
                    <div className="p-3 flex flex-wrap items-center justify-between gap-2">
                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-auto min-h-11 md:min-h-0 p-0 hover:bg-transparent flex items-center justify-start gap-2 text-left min-w-0 flex-1"
                        >
                          <div className="min-w-0">
                            <h3 className="font-bold text-base text-slate-900">
                              Mercado Pago Suscripciones
                            </h3>
                            {mpConfig?.accountLabel && (
                              <span className="block text-[0.6875rem] font-medium text-emerald-700 truncate">
                                Conectado: {mpConfig.accountLabel}
                              </span>
                            )}
                          </div>
                          {openSection === 'mercadopago' ? (
                            <IoChevronUpOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          ) : (
                            <IoChevronDownOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                        </Button>
                      </CollapsibleTrigger>
                      <Label className="flex items-center gap-2 cursor-pointer select-none font-normal">
                        <Checkbox
                          checked={mpEnabled}
                          onCheckedChange={(checked) => handleToggleMpEnabled(Boolean(checked))}
                        />
                        <span className="text-xs font-medium text-slate-800">Activar</span>
                      </Label>
                    </div>

                    <CollapsibleContent className="px-3 pb-3 pt-2.5 border-t border-slate-100 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <Label className="block text-xs font-bold mb-1.5 text-slate-700">
                            Ambiente:
                          </Label>
                          <Select
                            value={mpEnvironment}
                            onValueChange={(val) => {
                              mpDirtyRef.current = true;
                              setMpEnvironment(val === 'sandbox' ? 'sandbox' : 'production');
                            }}
                          >
                            <SelectTrigger className="bg-[#edf2f7] border-transparent focus:bg-white text-xs font-medium">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="production">Producción</SelectItem>
                              <SelectItem value="sandbox">Sandbox</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div>
                          <Label className="block text-xs font-bold mb-1.5 text-slate-700">
                            Public Key:
                          </Label>
                          <Input
                            type="text"
                            placeholder="APP_USR-... o TEST-..."
                            value={mpPublicKey}
                            onChange={(e) => {
                              mpDirtyRef.current = true;
                              setMpPublicKey(e.target.value);
                            }}
                            className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-xs"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <Label className="text-xs font-bold text-slate-700">
                            Access Token:
                          </Label>
                          {mpConfig?.hasAccessToken && (
                            <span className="text-[0.6875rem] font-semibold text-emerald-700 tabular-nums">
                              Guardado ({mpConfig.accessTokenPreview})
                            </span>
                          )}
                        </div>
                        <Input
                          type="password"
                          autoComplete="new-password"
                          placeholder={
                            mpConfig?.hasAccessToken
                              ? `${mpConfig.accessTokenPreview} · pega uno nuevo para reemplazar`
                              : 'APP_USR-... o TEST-...'
                          }
                          value={mpAccessToken}
                          onChange={(e) => {
                            mpDirtyRef.current = true;
                            setMpAccessToken(e.target.value);
                          }}
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-xs"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <Label className="text-xs font-bold text-slate-700">
                            Clave secreta del webhook:
                          </Label>
                          {mpConfig?.hasWebhookSecret && (
                            <span className="text-[0.6875rem] font-semibold text-emerald-700 tabular-nums">
                              Guardado ({mpConfig.webhookSecretPreview})
                            </span>
                          )}
                        </div>
                        <Input
                          type="password"
                          autoComplete="new-password"
                          placeholder={
                            mpConfig?.hasWebhookSecret
                              ? `${mpConfig.webhookSecretPreview} · pega una nueva para reemplazar`
                              : 'Clave secreta de Webhooks en Mercado Pago'
                          }
                          value={mpWebhookSecret}
                          onChange={(e) => {
                            mpDirtyRef.current = true;
                            setMpWebhookSecret(e.target.value);
                          }}
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-xs"
                        />
                      </div>

                      <div>
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">
                          URL de Webhook:
                        </Label>
                        <InputGroup className="bg-[#edf2f7] border-transparent">
                          <InputGroupInput
                            readOnly
                            value={mpWebhookUrl}
                            className="font-mono text-xs text-slate-600"
                          />
                          <InputGroupAddon align="inline-end">
                            <InputGroupButton
                              type="button"
                              size="xs"
                              onClick={handleCopyWebhookUrl}
                              className="text-xs font-semibold"
                            >
                              {copiedWebhookUrl ? (
                                <>
                                  <IoCheckmarkOutline className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>Copiada</span>
                                </>
                              ) : (
                                <>
                                  <IoCopyOutline className="w-3.5 h-3.5" />
                                  <span>Copiar</span>
                                </>
                              )}
                            </InputGroupButton>
                          </InputGroupAddon>
                        </InputGroup>
                        <p className="text-[0.6875rem] text-slate-500 mt-1">
                          Configúrala en Webhooks de Mercado Pago Developers (evento Planes y suscripciones).
                        </p>
                      </div>

                      {mpConfig?.lastError && (
                        <Alert variant="destructive" className="p-2.5 bg-rose-50 border-rose-200 rounded-lg">
                          <IoWarningOutline className="w-4 h-4 text-rose-600" />
                          <AlertDescription className="text-xs text-rose-800">
                            {mpConfig.lastError}
                          </AlertDescription>
                        </Alert>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={testingMpConfig || savingMpConfig}
                          onClick={handleTestMpConnection}
                          className="h-9 md:h-8 text-xs font-semibold"
                        >
                          <IoFlashOutline className="w-3.5 h-3.5" />
                          <span>{testingMpConfig ? 'Probando...' : 'Probar conexión'}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={savingMpConfig}
                          onClick={() => void handleSaveMpCredentials(false)}
                          className="h-9 md:h-8 text-xs font-semibold"
                        >
                          {savingMpConfig ? 'Guardando...' : 'Guardar credenciales'}
                        </Button>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </Card>

                {/* Tarjeta 4: Bono de Bienvenida y Soporte */}
                <Card className="border-slate-200/80 shadow-2xs rounded-xl overflow-hidden">
                  <Collapsible
                    open={openSection === 'bonos'}
                    onOpenChange={(isOpen) => setOpenSection(isOpen ? 'bonos' : 'yape')}
                  >
                    <CollapsibleTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        className="w-full h-auto rounded-none p-3 hover:bg-transparent flex items-center justify-between text-left"
                      >
                        <h3 className="font-bold text-base text-slate-900">
                          Bono de Bienvenida y Soporte
                        </h3>
                        {openSection === 'bonos' ? (
                          <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
                        ) : (
                          <IoChevronDownOutline className="w-4 h-4 text-slate-400" />
                        )}
                      </Button>
                    </CollapsibleTrigger>

                    <CollapsibleContent className="px-3 pb-3 pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">
                          Bono al registrar tienda:
                        </Label>
                        <InputGroup className="h-11 md:h-9 bg-[#edf2f7] border-transparent focus-within:bg-white">
                          <InputGroupAddon align="inline-start">
                            <InputGroupText className="font-mono text-xs">S/</InputGroupText>
                          </InputGroupAddon>
                          <InputGroupInput
                            type="number"
                            min="0"
                            step="0.50"
                            value={config.welcomeBonusPEN}
                            onChange={(e) =>
                              setConfig({ ...config, welcomeBonusPEN: Number(e.target.value) || 0 })
                            }
                            className="font-mono text-base md:text-sm"
                          />
                        </InputGroup>
                      </div>
                      <div>
                        <Label className="block text-xs font-bold mb-1.5 text-slate-700">
                          WhatsApp Soporte SaaS:
                        </Label>
                        <Input
                          type="text"
                          placeholder="Ej: 51999999999"
                          value={config.supportWhatsapp}
                          onChange={(e) => setConfig({ ...config, supportWhatsapp: e.target.value })}
                          className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono"
                        />
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </Card>
              </div>

              {/* Columna derecha: Paquetes de Recarga */}
              <div className="lg:col-span-6">
                <Card className="border-slate-200/80 shadow-2xs rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold text-base text-slate-900">Paquetes de Recarga</h3>
                      <p className="text-xs text-slate-500">
                        Montos rápidos y bonos visibles al recargar saldo
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="soft"
                      size="xs"
                      onClick={handleAddTier}
                      className="h-11 md:h-7 px-3 md:px-2.5 shrink-0"
                    >
                      <IoAddOutline className="w-4 h-4 shrink-0" />
                      <span>Agregar</span>
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {config.rechargeTiers.map((tier, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-end bg-slate-50/75 border border-slate-200/80 rounded-xl p-2.5 sm:p-2"
                      >
                        <div className="col-span-6 sm:col-span-3">
                          <Label className="text-xs font-bold text-slate-500 block mb-1">S/</Label>
                          <Input
                            type="number"
                            min="1"
                            step="1"
                            value={tier.amount}
                            onChange={(e) =>
                              handleTierChange(idx, { amount: Number(e.target.value) || 0 })
                            }
                            className="h-11 md:h-8 px-2 font-mono font-bold text-base md:text-xs"
                          />
                        </div>
                        <div className="col-span-6 sm:col-span-3">
                          <Label className="text-xs font-bold text-slate-500 block mb-1">
                            Bono (S/)
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.5"
                            value={tier.bonus}
                            onChange={(e) =>
                              handleTierChange(idx, { bonus: Number(e.target.value) || 0 })
                            }
                            className="h-11 md:h-8 px-2 font-mono font-bold text-emerald-700 text-base md:text-xs"
                          />
                        </div>
                        <div className="col-span-8 sm:col-span-4">
                          <Label className="text-xs font-bold text-slate-500 block mb-1">
                            Etiqueta
                          </Label>
                          <Input
                            type="text"
                            value={tier.label}
                            onChange={(e) => handleTierChange(idx, { label: e.target.value })}
                            className="h-11 md:h-8 px-2 text-base md:text-xs"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-2 flex items-center justify-end gap-1 pb-0.5 sm:pb-0 sm:pt-3">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-sm"
                            onClick={() => handleTierChange(idx, { isPopular: !tier.isPopular })}
                            title="Destacar como Popular"
                            className={`size-11 md:size-8 ${
                              tier.isPopular
                                ? 'bg-amber-100 text-amber-700 border-amber-300 hover:bg-amber-100'
                                : 'text-slate-400 hover:text-amber-600'
                            }`}
                          >
                            {tier.isPopular ? (
                              <IoStar className="w-3.5 h-3.5" />
                            ) : (
                              <IoStarOutline className="w-3.5 h-3.5" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-sm"
                            onClick={() => handleRemoveTier(idx)}
                            disabled={config.rechargeTiers.length <= 1}
                            title="Eliminar paquete"
                            className="size-11 md:size-8 text-rose-500 hover:text-rose-700 hover:bg-rose-50"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <Label className="block text-xs font-bold mb-1 text-slate-700">
                        Bono libre S/50-99 (S/):
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.50"
                        value={config.customTier50Bonus}
                        onChange={(e) =>
                          setConfig({ ...config, customTier50Bonus: Number(e.target.value) || 0 })
                        }
                        className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-xs"
                      />
                    </div>
                    <div>
                      <Label className="block text-xs font-bold mb-1 text-slate-700">
                        Bono libre ≥S/100 (%):
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={config.customTier100Pct}
                        onChange={(e) =>
                          setConfig({ ...config, customTier100Pct: Number(e.target.value) || 0 })
                        }
                        className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-xs"
                      />
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          )}
        </form>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: RUBROS (Diseño Campos adicionales / Productos)             */}
      {/* ===================================================================== */}
      {subTab === 'rubros' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                Rubros de Negocio
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Categorías disponibles para los comercios al registrarse o configurar su tienda.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingRubro(null);
                setRubroName('');
                setRubroSortOrder(rubros.length + 1);
                setShowRubroForm((v) => !v);
              }}
              className="h-11 md:h-8 shrink-0 self-start sm:self-auto"
            >
              <IoAddOutline className="w-4 h-4 shrink-0" />
              <span>Agregar rubro</span>
            </Button>
          </div>

          {showRubroForm && (
            <Card className="rounded-xl border-slate-200/80 shadow-2xs p-3">
              <form
                onSubmit={handleSaveRubro}
                className="flex flex-col sm:flex-row items-end gap-3 text-xs"
              >
                <div className="flex-1 w-full">
                  <Label className="block text-xs font-bold mb-1 text-slate-700">
                    {editingRubro ? 'Editar nombre del rubro:' : 'Nombre del nuevo rubro:'}
                  </Label>
                  <Input
                    type="text"
                    required
                    placeholder="Ej: Restaurante / Comida rápida"
                    value={rubroName}
                    onChange={(e) => setRubroName(e.target.value)}
                    className="bg-[#edf2f7] border-transparent focus-visible:bg-white"
                  />
                </div>
                <div className="w-full sm:w-28">
                  <Label className="block text-xs font-bold mb-1 text-slate-700">Orden:</Label>
                  <Input
                    type="number"
                    value={rubroSortOrder}
                    onChange={(e) => setRubroSortOrder(Number(e.target.value) || 0)}
                    className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 shrink-0 w-full sm:w-auto">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setShowRubroForm(false);
                      setEditingRubro(null);
                    }}
                    className="h-11 md:h-8"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingRubro || !rubroName.trim()}
                    className="h-11 md:h-8"
                  >
                    {savingRubro ? 'Guardando...' : editingRubro ? 'Actualizar' : 'Guardar'}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Lista estilo Campos adicionales */}
          <div className="space-y-2">
            {loadingRubros ? (
              <div className="space-y-2">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Card
                    key={i}
                    className="rounded-xl p-2.5 px-3 flex items-center justify-between gap-2.5"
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
                  </Card>
                ))}
              </div>
            ) : rubros.length === 0 ? (
              <Card className="rounded-xl p-0">
                <Empty className="py-5 md:py-5 p-3 gap-1.5">
                  <EmptyHeader>
                    <EmptyDescription className="text-xs text-slate-400">
                      No hay rubros registrados.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </Card>
            ) : (
              rubros.map((r) => (
                <Card
                  key={r.id}
                  className={`rounded-xl p-2.5 px-3 flex items-center justify-between gap-2 sm:gap-2.5 shadow-2xs transition ${
                    r.isActive ? 'border-slate-200/80' : 'border-slate-200 opacity-75'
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
                    <Label className="flex items-center gap-2 cursor-pointer select-none text-xs font-normal">
                      <Checkbox
                        checked={r.isActive}
                        onCheckedChange={() => handleToggleRubroActive(r)}
                      />
                      <span className="font-medium text-slate-700 hidden sm:inline">Activar</span>
                    </Label>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => {
                        setEditingRubro(r);
                        setRubroName(r.name);
                        setRubroSortOrder(r.sortOrder);
                        setShowRubroForm(true);
                      }}
                      title="Editar rubro"
                      className="size-11 md:size-8 text-slate-500 hover:text-[#1b4d3e] hover:bg-emerald-50"
                    >
                      <IoCreateOutline className="w-4 h-4" />
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={deletingRubroId === r.id}
                      onClick={() => handleDeleteRubro(r)}
                      title="Eliminar rubro"
                      className="size-11 md:size-8 text-rose-500 hover:text-rose-700 hover:bg-rose-50"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: EQUIPO Y ROLES (Estilo ReportesView)                       */}
      {/* ===================================================================== */}
      {subTab === 'equipo' && (
        <div className="space-y-3">
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
              Equipo y Roles de Acceso
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Administra quién tiene permisos de operador o SuperAdmin dentro de la plataforma.
            </p>
          </div>

          {!isSuperAdmin && (
            <Alert className="p-2.5 sm:p-3 bg-amber-50 border-amber-200 rounded-xl text-amber-900">
              <IoShieldCheckmarkOutline className="size-4 text-amber-700" />
              <AlertDescription className="text-xs text-amber-900">
                Solo los usuarios con rol <b>SUPERADMIN</b> pueden modificar roles administrativos.
              </AlertDescription>
            </Alert>
          )}

          {/* KPI Strip de Roles en vista */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs grid grid-cols-3 divide-x divide-slate-100">
            <div className="p-2.5 sm:px-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                SuperAdmins
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#164e43] mt-0.5">
                {users.filter((u) => u.role === 'superadmin').length}
              </div>
            </div>
            <div className="p-2.5 sm:px-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Operadores Admin
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {users.filter((u) => u.role === 'admin').length}
              </div>
            </div>
            <div className="p-2.5 sm:px-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Usuarios Comercio
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-700 mt-0.5">
                {users.filter((u) => u.role === 'user').length}
              </div>
            </div>
          </div>

          {/* Barra de filtro estilo ReportsView */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="w-full md:w-auto overflow-x-auto max-w-full pb-1 md:pb-0">
              <ToggleGroup
                type="single"
                value={userRoleFilter}
                onValueChange={(val) => {
                  if (val) setUserRoleFilter(val as 'admins' | 'users' | 'all');
                }}
                spacing={2}
                className="inline-flex w-max rounded-xl shadow-2xs bg-white border border-slate-200 p-0.5 gap-0.5"
              >
                <ToggleGroupItem
                  value="admins"
                  size="sm"
                  className="h-11 md:h-7 px-3 md:px-2.5 text-xs font-semibold rounded-lg data-[state=on]:bg-[#164e43] data-[state=on]:text-white text-slate-700"
                >
                  Administradores
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="users"
                  size="sm"
                  className="h-11 md:h-7 px-3 md:px-2.5 text-xs font-semibold rounded-lg data-[state=on]:bg-[#164e43] data-[state=on]:text-white text-slate-700"
                >
                  Comercios
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="all"
                  size="sm"
                  className="h-11 md:h-7 px-3 md:px-2.5 text-xs font-semibold rounded-lg data-[state=on]:bg-[#164e43] data-[state=on]:text-white text-slate-700"
                >
                  Todos
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadUsers(userRoleFilter, userSearch);
              }}
              className="flex items-center gap-2 w-full md:w-auto"
            >
              <InputGroup className="h-11 md:h-9 flex-1 min-w-0 md:w-64 bg-[#edf2f7] border-transparent focus-within:bg-white">
                <InputGroupAddon align="inline-start">
                  <IoSearchOutline className="w-4 h-4 text-slate-400" />
                </InputGroupAddon>
                <InputGroupInput
                  type="text"
                  placeholder="Buscar por correo o tienda..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="text-base md:text-xs"
                />
                {userSearch && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      aria-label="Limpiar búsqueda"
                      onClick={() => setUserSearch('')}
                      className="size-9 md:size-6"
                    >
                      <IoCloseOutline className="w-3.5 h-3.5" />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
              <Button type="submit" size="sm" className="h-11 md:h-8 shrink-0">
                Buscar
              </Button>
            </form>
          </div>

          <AdminUsersDataTable
            users={users}
            loadingUsers={loadingUsers}
            currentUserId={currentUserId}
            isSuperAdmin={isSuperAdmin}
            updatingUserId={updatingUserId}
            onRoleChange={handleRoleChange}
          />
        </div>
      )}
    </div>
  );
};

interface AdminUsersDataTableProps {
  users: AdminUserItem[];
  loadingUsers: boolean;
  currentUserId?: string;
  isSuperAdmin: boolean;
  updatingUserId: string | null;
  onRoleChange: (
    targetUser: AdminUserItem,
    patch: { role?: 'user' | 'admin' | 'superadmin'; isActive?: boolean }
  ) => void;
}

const AdminUsersDataTable: React.FC<AdminUsersDataTableProps> = ({
  users,
  loadingUsers,
  currentUserId,
  isSuperAdmin,
  updatingUserId,
  onRoleChange,
}) => {
  const columns = useMemo<LidiniColumnDef<AdminUserItem>[]>(
    () => [
      {
        accessorKey: 'email',
        header: 'Usuario / Correo',
        cell: ({ row }) => {
          const u = row.original;
          const isSelf = Boolean(currentUserId && u.id === currentUserId);
          return (
            <div>
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <span>{u.email}</span>
                {isSelf && (
                  <Badge variant="success" size="xs" className="rounded">
                    TÚ
                  </Badge>
                )}
              </div>
              {u.fullName && (
                <div className="text-xs text-slate-500 truncate mt-0.5">{u.fullName}</div>
              )}
            </div>
          );
        },
      },
      {
        id: 'stores',
        accessorFn: (row) => (row.stores || []).map((s) => s.businessName).join(', '),
        header: 'Tienda asociada',
        meta: { cellClassName: 'text-xs' },
        cell: ({ row }) => {
          const u = row.original;
          return u.stores && u.stores.length > 0 ? (
            u.stores.map((st) => (
              <div key={st.id} className="text-slate-700">
                <span className="font-semibold">{st.businessName}</span>
              </div>
            ))
          ) : (
            <span className="text-slate-400 italic">Sin tienda</span>
          );
        },
      },
      {
        accessorKey: 'role',
        header: 'Rol',
        cell: ({ row }) => {
          const u = row.original;
          const isSelf = Boolean(currentUserId && u.id === currentUserId);
          const disabledControls = !isSuperAdmin || isSelf || updatingUserId === u.id;
          return (
            <Select
              disabled={disabledControls}
              value={u.role}
              onValueChange={(val) =>
                onRoleChange(u, {
                  role: val as 'user' | 'admin' | 'superadmin',
                })
              }
            >
              <SelectTrigger className="w-44 h-11 md:h-8 bg-[#edf2f7] border-transparent font-bold text-base md:text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="user">Usuario (Comercio)</SelectItem>
                <SelectItem value="admin">Admin (Operador)</SelectItem>
                <SelectItem value="superadmin">SuperAdmin (Total)</SelectItem>
              </SelectContent>
            </Select>
          );
        },
      },
      {
        accessorKey: 'isActive',
        header: () => <span className="block text-center">Estado</span>,
        meta: { headerClassName: 'text-center', cellClassName: 'text-center' },
        cell: ({ row }) => {
          const u = row.original;
          const isSelf = Boolean(currentUserId && u.id === currentUserId);
          const disabledControls = !isSuperAdmin || isSelf || updatingUserId === u.id;
          return (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={disabledControls}
              onClick={() => onRoleChange(u, { isActive: !u.isActive })}
              className={`h-11 md:h-7 px-3 md:px-2.5 rounded-full font-bold ${
                u.isActive
                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 hover:text-emerald-900'
                  : 'bg-rose-100 text-rose-800 hover:bg-rose-200 hover:text-rose-900'
              }`}
            >
              {u.isActive ? 'Activo' : 'Desactivado'}
            </Button>
          );
        },
      },
    ],
    [currentUserId, isSuperAdmin, onRoleChange, updatingUserId]
  );

  return (
    <DataTable
      columns={columns}
      data={users}
      isLoading={loadingUsers}
      loadingRows={5}
      pageSize={25}
      getRowId={(row) => row.id}
      emptyState={
        <Empty className="py-5 md:py-5 p-3 gap-1.5">
          <EmptyHeader>
            <EmptyDescription className="text-slate-400 text-xs">
              No se encontraron usuarios bajo este criterio.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      }
    />
  );
};
