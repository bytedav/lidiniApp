import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  LayoutDashboard,
  Store,
  Receipt,
  Package,
  Megaphone,
  MessageSquareHeart,
  FileText,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Plus,
  RefreshCw,
  LogOut,
  ExternalLink,
  DollarSign,
  Eye,
  Trash2,
  Lock,
  Copy,
  ChevronRight,
  TrendingUp,
  Users,
  AlertCircle
} from 'lucide-react';
import { supabase } from '../utils/supabase';
import {
  checkIsAdmin,
  fetchSaaSMetrics,
  fetchAllStoresForAdmin,
  toggleStoreStatus,
  deleteStoreByAdmin,
  addManualBalanceToStore,
  fetchAllRechargeTransactions,
  reviewRechargeTransaction,
  fetchSaaSPlans,
  updateSaaSPlan,
  fetchAdminNews,
  createAdminNews,
  deleteAdminNews,
  fetchAdminFeedbacks,
  fetchAdminAuditLogs,
  AdminStoreItem,
  AdminPlanItem,
  AdminNewsItem,
  AdminAuditLogItem,
  AdminFeedbackItem
} from '../services/adminService';

type AdminTab =
  | 'dashboard'
  | 'empresas'
  | 'recargas'
  | 'planes'
  | 'novedades'
  | 'feedbacks'
  | 'auditoria';

export function AdminPortalView({
  onNavigateHome,
  currentStoreSlug
}: {
  onNavigateHome: () => void;
  currentStoreSlug?: string | null;
}) {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [currentAdminUser, setCurrentAdminUser] = useState<any>(null);
  const [adminRole, setAdminRole] = useState<string>('admin');
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');

  // Métricas
  const [metrics, setMetrics] = useState<any>({
    totalStores: 0,
    activeStores: 0,
    disabledStores: 0,
    totalCirculatingBalance: 0,
    activeSubs: 0,
    commercialSubs: 0,
    premiumSubs: 0,
    pendingRecharges: 0,
    totalNews: 0,
  });

  // Empresas
  const [stores, setStores] = useState<AdminStoreItem[]>([]);
  const [storeSearch, setStoreSearch] = useState('');
  const [storeStatusFilter, setStoreStatusFilter] = useState('todas');
  const [selectedStoreForBalance, setSelectedStoreForBalance] = useState<AdminStoreItem | null>(null);
  const [manualAmount, setManualAmount] = useState<string>('50');
  const [manualBonus, setManualBonus] = useState<string>('0');
  const [manualReason, setManualReason] = useState<string>('Acreditación por promoción o soporte');
  const [selectedStoreForToggle, setSelectedStoreForToggle] = useState<AdminStoreItem | null>(null);
  const [toggleReason, setToggleReason] = useState<string>('');
  const [selectedStoreForDelete, setSelectedStoreForDelete] = useState<AdminStoreItem | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState<string>('');

  // Recargas
  const [recharges, setRecharges] = useState<any[]>([]);
  const [rechargeFilter, setRechargeFilter] = useState('pendientes');
  const [selectedRecharge, setSelectedRecharge] = useState<any | null>(null);
  const [reviewNotes, setReviewNotes] = useState<string>('');

  // Planes
  const [plans, setPlans] = useState<AdminPlanItem[]>([]);
  const [editingPlan, setEditingPlan] = useState<AdminPlanItem | null>(null);
  const [newFeatureText, setNewFeatureText] = useState('');

  // Novedades
  const [newsList, setNewsList] = useState<AdminNewsItem[]>([]);
  const [isNewsModalOpen, setIsNewsModalOpen] = useState(false);
  const [newsBadge, setNewsBadge] = useState('NUEVO');
  const [newsTitle, setNewsTitle] = useState('');
  const [newsDescription, setNewsDescription] = useState('');
  const [newsAudience, setNewsAudience] = useState('todos');

  // Feedbacks
  const [feedbacks, setFeedbacks] = useState<AdminFeedbackItem[]>([]);

  // Auditoría
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [selectedLogJson, setSelectedLogJson] = useState<any | null>(null);

  // Modal SQL
  const [isSqlModalOpen, setIsSqlModalOpen] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // 1. Verificación en tiempo real del rol administrativo
  const verifyAdmin = async () => {
    setLoading(true);
    const authStatus = await checkIsAdmin();
    setIsAdmin(authStatus.isAdmin);
    setCurrentAdminUser(authStatus.user);
    setAdminRole(authStatus.role || 'user');

    if (authStatus.isAdmin) {
      await loadTabInitialData();
    }
    setLoading(false);
  };

  useEffect(() => {
    verifyAdmin();
  }, []);

  // Carga reactiva según la pestaña activa
  const loadTabInitialData = async () => {
    try {
      const [m, r, s, p, n, f, a] = await Promise.all([
        fetchSaaSMetrics(),
        fetchAllRechargeTransactions('todas'),
        fetchAllStoresForAdmin('', 'todas'),
        fetchSaaSPlans(),
        fetchAdminNews(),
        fetchAdminFeedbacks(),
        fetchAdminAuditLogs(100),
      ]);
      setMetrics(m);
      setRecharges(r);
      setStores(s);
      setPlans(p);
      setNewsList(n);
      setFeedbacks(f);
      setAuditLogs(a);
    } catch (e) {
      console.warn('Error loading admin portal data:', e);
    }
  };

  const handleRefreshCurrentTab = async () => {
    setActionLoading(true);
    await loadTabInitialData();
    setActionLoading(false);
    showToast('Datos actualizados en tiempo real', 'success');
  };

  // Manejador Agregar Saldo Manual
  const handleConfirmManualBalance = async () => {
    if (!selectedStoreForBalance) return;
    const amountNum = parseFloat(manualAmount);
    const bonusNum = parseFloat(manualBonus || '0');

    if (isNaN(amountNum) || amountNum === 0) {
      showToast('Ingresa un monto numérico válido', 'error');
      return;
    }

    setActionLoading(true);
    const res = await addManualBalanceToStore(
      selectedStoreForBalance.id,
      selectedStoreForBalance.username,
      amountNum,
      bonusNum,
      manualReason
    );
    setActionLoading(false);

    if (res.success) {
      showToast(`Saldo acreditado exitosamente. Nuevo saldo: S/ ${res.newBalance?.toFixed(2)}`, 'success');
      setSelectedStoreForBalance(null);
      setManualAmount('50');
      setManualBonus('0');
      setManualReason('Acreditación por promoción o soporte');
      loadTabInitialData();
    } else {
      showToast(res.error || 'No se pudo acreditar el saldo', 'error');
    }
  };

  // Manejador Desactivar / Activar Tienda
  const handleConfirmToggleStore = async () => {
    if (!selectedStoreForToggle) return;
    const willDisable = !selectedStoreForToggle.isDisabled;

    setActionLoading(true);
    const res = await toggleStoreStatus(
      selectedStoreForToggle.id,
      willDisable,
      willDisable ? toggleReason || 'Suspendida por administración' : ''
    );
    setActionLoading(false);

    if (res.success) {
      showToast(
        willDisable ? 'Empresa suspendida exitosamente' : 'Empresa reactivada exitosamente',
        'success'
      );
      setSelectedStoreForToggle(null);
      setToggleReason('');
      loadTabInitialData();
    } else {
      showToast(res.error || 'Error al cambiar estado de la tienda', 'error');
    }
  };

  // Manejador Eliminar Tienda (Soft Delete)
  const handleConfirmDeleteStore = async () => {
    if (!selectedStoreForDelete) return;
    if (deleteConfirmText.trim().toLowerCase() !== selectedStoreForDelete.username.toLowerCase()) {
      showToast('Escribe exactamente el slug de la tienda para confirmar la eliminación', 'error');
      return;
    }

    setActionLoading(true);
    const res = await deleteStoreByAdmin(
      selectedStoreForDelete.id,
      selectedStoreForDelete.username
    );
    setActionLoading(false);

    if (res.success) {
      showToast('Tienda eliminada del sistema (Soft Delete)', 'success');
      setSelectedStoreForDelete(null);
      setDeleteConfirmText('');
      loadTabInitialData();
    } else {
      showToast(res.error || 'Error al eliminar la tienda', 'error');
    }
  };

  // Manejador Revisar Recarga
  const handleReviewRecharge = async (approve: boolean) => {
    if (!selectedRecharge) return;
    if (!approve && !reviewNotes.trim()) {
      showToast('Por favor escribe el motivo de rechazo en las notas', 'error');
      return;
    }

    setActionLoading(true);
    const res = await reviewRechargeTransaction(
      selectedRecharge.id,
      approve ? 'completado' : 'rechazado',
      reviewNotes.trim()
    );
    setActionLoading(false);

    if (res.success) {
      showToast(
        approve ? '¡Recarga aprobada y saldo acreditado!' : 'Recarga marcada como rechazada',
        'success'
      );
      setSelectedRecharge(null);
      setReviewNotes('');
      loadTabInitialData();
    } else {
      showToast(res.error || 'Error al procesar la recarga', 'error');
    }
  };

  // Guardar Plan
  const handleSavePlan = async () => {
    if (!editingPlan) return;
    setActionLoading(true);
    const res = await updateSaaSPlan(editingPlan.id, {
      name: editingPlan.name,
      maxProducts: editingPlan.maxProducts,
      productLimit: editingPlan.productLimit,
      monthlyRatePEN: editingPlan.monthlyRatePEN,
      trimestralMonthlyRatePEN: editingPlan.trimestralMonthlyRatePEN,
      trimestralTotalPricePEN: editingPlan.trimestralTotalPricePEN,
      trimestralDiscountPercent: editingPlan.trimestralDiscountPercent,
      anualMonthlyRatePEN: editingPlan.anualMonthlyRatePEN,
      anualTotalPricePEN: editingPlan.anualTotalPricePEN,
      anualDiscountPercent: editingPlan.anualDiscountPercent,
      features: editingPlan.features,
      isActive: editingPlan.isActive,
    });
    setActionLoading(false);

    if (res.success) {
      showToast('Plan de suscripción actualizado correctamente', 'success');
      setEditingPlan(null);
      loadTabInitialData();
    } else {
      showToast(res.error || 'Error al actualizar plan', 'error');
    }
  };

  // Crear Novedad
  const handleCreateNews = async () => {
    if (!newsTitle.trim() || !newsDescription.trim()) {
      showToast('Título y descripción son obligatorios', 'error');
      return;
    }

    setActionLoading(true);
    const res = await createAdminNews({
      badge: newsBadge,
      title: newsTitle.trim(),
      description: newsDescription.trim(),
      targetAudience: newsAudience,
    });
    setActionLoading(false);

    if (res.success) {
      showToast('Novedad publicada para los usuarios', 'success');
      setIsNewsModalOpen(false);
      setNewsTitle('');
      setNewsDescription('');
      setNewsBadge('NUEVO');
      setNewsAudience('todos');
      loadTabInitialData();
    } else {
      showToast(res.error || 'Error al crear la novedad', 'error');
    }
  };

  // Eliminar Novedad
  const handleDeleteNews = async (id: string) => {
    if (!confirm('¿Estás seguro de eliminar esta novedad?')) return;
    setActionLoading(true);
    const res = await deleteAdminNews(id);
    setActionLoading(false);
    if (res.success) {
      showToast('Novedad eliminada', 'success');
      loadTabInitialData();
    } else {
      showToast(res.error || 'Error al eliminar', 'error');
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.href = '/login';
  };

  const copySqlToClipboard = (sqlText: string) => {
    navigator.clipboard.writeText(sqlText);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  // PANTALLA: CARGANDO
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-white p-6">
        <div className="w-16 h-16 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mb-4" />
        <h2 className="text-xl font-bold tracking-tight">Verificando credenciales administrativas...</h2>
        <p className="text-sm text-slate-400 mt-2">Consultando permisos contra public.is_admin() en tiempo real</p>
      </div>
    );
  }

  // PANTALLA: ACCESO DENEGADO (NO ES ADMIN)
  if (!isAdmin) {
    const userEmail = currentAdminUser?.email || 'Usuario anónimo';
    const sqlSnippet = `UPDATE public.users 
SET role = 'superadmin', "isActive" = true, notes = 'SuperAdmin activado el ' || NOW()::TEXT
WHERE LOWER(email) = LOWER('${userEmail}');`;

    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-slate-900 border border-red-900/50 rounded-2xl p-6 sm:p-8 text-white shadow-2xl">
          <div className="w-14 h-14 bg-red-950/80 border border-red-700/60 rounded-2xl flex items-center justify-center mx-auto mb-5 text-red-400 shadow-inner">
            <Lock className="w-7 h-7" />
          </div>

          <div className="text-center">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-950/80 text-red-400 border border-red-800/60 rounded-full text-xs font-semibold uppercase tracking-wider mb-3">
              <ShieldAlert className="w-3.5 h-3.5" /> Acceso Denegado: Ruta /admin
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white mb-2">
              Privilegios de Administrador Requeridos
            </h1>
            <p className="text-slate-400 text-sm mb-6">
              Esta sección está restringida exclusivamente a usuarios con rol <code className="text-indigo-400 font-mono">admin</code> o <code className="text-indigo-400 font-mono">superadmin</code> en la base de datos de LIDINI.
            </p>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 mb-6">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>Sesión activa:</span>
              <span className="font-mono text-slate-200">{userEmail}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Rol actual detectado:</span>
              <span className="px-2 py-0.5 bg-slate-800 text-amber-400 rounded font-semibold font-mono">
                {adminRole}
              </span>
            </div>
          </div>

          <div className="bg-slate-950/90 border border-indigo-900/50 rounded-xl p-4 mb-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-indigo-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
                ¿Eres el propietario del sistema? Promuévete vía SQL:
              </span>
              <button
                onClick={() => copySqlToClipboard(sqlSnippet)}
                className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1 font-medium transition"
              >
                <Copy className="w-3 h-3" />
                {copiedSql ? '¡Copiado!' : 'Copiar SQL'}
              </button>
            </div>
            <pre className="text-[12px] bg-slate-900 p-2.5 rounded-lg border border-slate-800 text-slate-300 font-mono overflow-x-auto leading-relaxed">
              {sqlSnippet}
            </pre>
            <p className="text-[11px] text-slate-400 mt-2">
              Ejecuta el script anterior en el SQL Editor de tu proyecto Supabase y luego presiona "Reintentar".
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={verifyAdmin}
              className="flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold text-sm transition flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Reintentar Verificación
            </button>
            <button
              onClick={() => {
                if (currentStoreSlug) {
                  window.location.href = `/${currentStoreSlug}`;
                } else {
                  window.location.href = '/login';
                }
              }}
              className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-medium text-sm transition text-center"
            >
              Volver al Catálogo
            </button>
            <button
              onClick={handleLogout}
              className="py-2.5 px-3 bg-red-950/60 hover:bg-red-900/60 text-red-300 border border-red-800/40 rounded-xl font-medium text-sm transition"
              title="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // PANTALLA: PANEL DE ADMINISTRACIÓN PRINCIPAL
  const pendingCount = recharges.filter((r) => r.status === 'pendiente_verificacion').length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Toast Alert */}
      {toastMessage && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border text-sm font-semibold transition-all animate-bounce ${
            toastType === 'success'
              ? 'bg-emerald-950 border-emerald-500 text-emerald-200'
              : 'bg-rose-950 border-rose-500 text-rose-200'
          }`}
        >
          {toastType === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-rose-400" />
          )}
          <span>{toastMessage}</span>
        </div>
      )}

      {/* TOP HEADER */}
      <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-30 px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-tr from-indigo-600 to-violet-500 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-600/30">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-lg tracking-tight bg-gradient-to-r from-white via-slate-100 to-indigo-300 bg-clip-text text-transparent">
                  LIDINI ADMIN
                </span>
                <span className="px-2 py-0.5 bg-indigo-950 text-indigo-300 border border-indigo-700/60 rounded text-[11px] font-bold uppercase tracking-wider">
                  {adminRole.toUpperCase()}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  En Vivo
                </span>
              </div>
              <p className="text-xs text-slate-400">
                SaaS Central Backoffice &bull; Gestión integral de la plataforma
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
            <button
              onClick={() => setIsSqlModalOpen(true)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-indigo-900/50 rounded-lg text-xs font-semibold transition flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              Script SQL SuperAdmin
            </button>

            <button
              onClick={handleRefreshCurrentTab}
              disabled={actionLoading}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs transition"
              title="Actualizar datos"
            >
              <RefreshCw className={`w-4 h-4 ${actionLoading ? 'animate-spin text-indigo-400' : ''}`} />
            </button>

            {currentStoreSlug && (
              <button
                onClick={onNavigateHome}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium transition flex items-center gap-1.5"
              >
                <Store className="w-3.5 h-3.5 text-slate-400" />
                Mi Tienda ({currentStoreSlug})
              </button>
            )}

            <button
              onClick={handleLogout}
              className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 rounded-lg text-xs font-semibold transition flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Salir
            </button>
          </div>
        </div>

        {/* SUB NAVIGATION TABS */}
        <div className="max-w-7xl mx-auto mt-3 overflow-x-auto no-scrollbar">
          <nav className="flex space-x-1 sm:space-x-2 border-t border-slate-800/80 pt-2 min-w-max">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
              { id: 'empresas', label: 'Empresas', icon: Store, count: stores.length },
              {
                id: 'recargas',
                label: 'Recargas y Vouchers',
                icon: Receipt,
                alertCount: pendingCount,
              },
              { id: 'planes', label: 'Planes SaaS', icon: Package, count: plans.length },
              { id: 'novedades', label: 'Novedades', icon: Megaphone, count: newsList.length },
              { id: 'feedbacks', label: 'Feedbacks', icon: MessageSquareHeart, count: feedbacks.length },
              { id: 'auditoria', label: 'Auditoría', icon: FileText, count: auditLogs.length },
            ].map((tab: any) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as AdminTab)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {tab.alertCount !== undefined && tab.alertCount > 0 && (
                    <span className="px-1.5 py-0.2 bg-rose-500 text-white text-[10px] font-black rounded-full animate-pulse">
                      {tab.alertCount}
                    </span>
                  )}
                  {tab.count !== undefined && !tab.alertCount && (
                    <span
                      className={`px-1.5 py-0.2 text-[10px] rounded-full font-bold ${
                        isActive ? 'bg-indigo-700 text-indigo-100' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* CONTENIDO PRINCIPAL POR PESTAÑA */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6">
        {/* ========================================================================= */}
        {/* TAB 1: DASHBOARD GENERAL */}
        {/* ========================================================================= */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Métricas Globales de la Plataforma
                </h1>
                <p className="text-sm text-slate-400">
                  Resumen consolidado en tiempo real de tiendas, saldo y suscripciones
                </p>
              </div>

              {pendingCount > 0 && (
                <div
                  onClick={() => setActiveTab('recargas')}
                  className="cursor-pointer bg-amber-950/80 border border-amber-600/60 px-4 py-2.5 rounded-xl flex items-center gap-3 text-amber-200 hover:bg-amber-900/60 transition shadow-lg"
                >
                  <AlertCircle className="w-5 h-5 text-amber-400 animate-bounce" />
                  <div className="text-xs">
                    <span className="font-bold block">¡{pendingCount} recargas pendientes!</span>
                    <span className="text-amber-300/80">Haz clic para revisar los comprobantes</span>
                  </div>
                </div>
              )}
            </div>

            {/* Metric Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Tiendas */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 relative overflow-hidden">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Tiendas Registradas
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-blue-950/80 border border-blue-800/50 flex items-center justify-center text-blue-400">
                    <Store className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-3xl font-black text-white">{metrics.totalStores}</div>
                <div className="flex items-center gap-2 mt-2 text-xs">
                  <span className="text-emerald-400 font-semibold">{metrics.activeStores} activas</span>
                  <span className="text-slate-600">&bull;</span>
                  <span className="text-rose-400 font-semibold">{metrics.disabledStores} suspendidas</span>
                </div>
              </div>

              {/* Saldo Circulante */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 relative overflow-hidden">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Saldo Circulante
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-emerald-950/80 border border-emerald-800/50 flex items-center justify-center text-emerald-400">
                    <DollarSign className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-3xl font-black text-white">
                  S/ {Number(metrics.totalCirculatingBalance || 0).toFixed(2)}
                </div>
                <p className="text-xs text-slate-400 mt-2">
                  Saldo total en billeteras de empresas
                </p>
              </div>

              {/* Recargas Pendientes */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 relative overflow-hidden">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Recargas por Auditar
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-amber-950/80 border border-amber-800/50 flex items-center justify-center text-amber-400">
                    <Receipt className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-3xl font-black text-white">{metrics.pendingRecharges}</div>
                <div className="text-xs text-slate-400 mt-2 flex items-center justify-between">
                  <span>Comprobantes Yape/Plin</span>
                  <button
                    onClick={() => setActiveTab('recargas')}
                    className="text-indigo-400 hover:underline font-semibold"
                  >
                    Ver lista &rarr;
                  </button>
                </div>
              </div>

              {/* Suscripciones */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 relative overflow-hidden">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Suscripciones Activas
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-purple-950/80 border border-purple-800/50 flex items-center justify-center text-purple-400">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-3xl font-black text-white">{metrics.activeSubs}</div>
                <div className="flex items-center gap-2 mt-2 text-xs">
                  <span className="text-amber-400 font-semibold">{metrics.commercialSubs} Comercial</span>
                  <span className="text-slate-600">&bull;</span>
                  <span className="text-purple-400 font-semibold">{metrics.premiumSubs} Premium</span>
                </div>
              </div>
            </div>

            {/* Accesos Rápidos y Novedades */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Acciones del Administrador */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-indigo-400" />
                  Operaciones Frecuentes
                </h3>
                <div className="space-y-3">
                  <button
                    onClick={() => setActiveTab('empresas')}
                    className="w-full p-3 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-xl flex items-center justify-between text-sm transition"
                  >
                    <div className="flex items-center gap-3">
                      <Store className="w-4 h-4 text-blue-400" />
                      <div className="text-left">
                        <span className="font-semibold block text-slate-200">Gestionar Empresas</span>
                        <span className="text-xs text-slate-400">Activar, suspender o acreditar saldo</span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  </button>

                  <button
                    onClick={() => setActiveTab('recargas')}
                    className="w-full p-3 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-xl flex items-center justify-between text-sm transition"
                  >
                    <div className="flex items-center gap-3">
                      <Receipt className="w-4 h-4 text-amber-400" />
                      <div className="text-left">
                        <span className="font-semibold block text-slate-200">Auditar Vouchers de Pago</span>
                        <span className="text-xs text-slate-400">Yape, Plin y BCP pendientes</span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  </button>

                  <button
                    onClick={() => {
                      setActiveTab('novedades');
                      setIsNewsModalOpen(true);
                    }}
                    className="w-full p-3 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-xl flex items-center justify-between text-sm transition"
                  >
                    <div className="flex items-center gap-3">
                      <Megaphone className="w-4 h-4 text-emerald-400" />
                      <div className="text-left">
                        <span className="font-semibold block text-slate-200">Publicar Nueva Novedad</span>
                        <span className="text-xs text-slate-400">Difundir aviso a todos los catálogos</span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  </button>
                </div>
              </div>

              {/* Feedbacks Recientes */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 lg:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <MessageSquareHeart className="w-5 h-5 text-rose-400" />
                    Últimos Feedbacks Recibidos
                  </h3>
                  <button
                    onClick={() => setActiveTab('feedbacks')}
                    className="text-xs text-indigo-400 hover:underline font-semibold"
                  >
                    Ver todos ({feedbacks.length}) &rarr;
                  </button>
                </div>

                {feedbacks.length === 0 ? (
                  <p className="text-sm text-slate-500 py-8 text-center">
                    Aún no se han recibido mensajes de feedback de las tiendas.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {feedbacks.slice(0, 4).map((f) => (
                      <div
                        key={f.id}
                        className="p-3.5 bg-slate-950 border border-slate-800/80 rounded-xl flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-indigo-300">{f.storeName}</span>
                          <span className="text-slate-500">{f.createdAt}</span>
                        </div>
                        <p className="text-sm text-slate-300 leading-relaxed italic">
                          "{f.message}"
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: EMPRESAS (TIENDAS) */}
        {/* ========================================================================= */}
        {activeTab === 'empresas' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Directorio de Empresas ({stores.length})
                </h1>
                <p className="text-sm text-slate-400">
                  Control centralizado de tiendas, activación, motivo de suspensión y saldo manual
                </p>
              </div>
            </div>

            {/* Barra de Filtros y Búsqueda */}
            <div className="flex flex-col sm:flex-row gap-3 bg-slate-900 p-4 border border-slate-800 rounded-2xl">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por negocio, slug, email o WhatsApp..."
                  value={storeSearch}
                  onChange={(e) => setStoreSearch(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <select
                value={storeStatusFilter}
                onChange={(e) => setStoreStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm text-slate-300 focus:outline-none focus:border-indigo-500"
              >
                <option value="todas">Todos los estados</option>
                <option value="activas">Solo Activas</option>
                <option value="inactivas">Solo Suspendidas</option>
              </select>
            </div>

            {/* Tabla de Empresas */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-300">
                  <thead className="bg-slate-950/80 text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3.5 px-4">Empresa / Slug</th>
                      <th className="py-3.5 px-4">Contacto</th>
                      <th className="py-3.5 px-4">Plan Actual</th>
                      <th className="py-3.5 px-4">Saldo (PEN)</th>
                      <th className="py-3.5 px-4">Catálogo</th>
                      <th className="py-3.5 px-4">Estado</th>
                      <th className="py-3.5 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {stores
                      .filter((s) => {
                        if (storeStatusFilter === 'activas') return !s.isDisabled;
                        if (storeStatusFilter === 'inactivas') return s.isDisabled;
                        return true;
                      })
                      .filter((s) => {
                        if (!storeSearch.trim()) return true;
                        const q = storeSearch.toLowerCase();
                        return (
                          s.businessName.toLowerCase().includes(q) ||
                          s.username.toLowerCase().includes(q) ||
                          s.email.toLowerCase().includes(q) ||
                          s.whatsappNumber.includes(q)
                        );
                      })
                      .map((st) => (
                        <tr key={st.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-white flex items-center gap-2">
                              {st.businessName}
                              <a
                                href={`/${st.username}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-slate-400 hover:text-indigo-400"
                                title="Abrir catálogo público"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                            <div className="text-xs text-indigo-400 font-mono">@{st.username}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{st.category}</div>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="text-xs text-slate-200">{st.email || 'Sin correo'}</div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {st.whatsappNumber ? (
                                <a
                                  href={`https://wa.me/${st.whatsappNumber.replace(/\D/g, '')}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-emerald-400 hover:underline"
                                >
                                  +{st.whatsappNumber}
                                </a>
                              ) : (
                                'Sin WhatsApp'
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <span className="px-2 py-0.5 bg-slate-800 text-indigo-300 rounded text-xs font-semibold">
                              {st.planName.replace('_', ' ')}
                            </span>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Ciclo: {st.billingCycle || 'trimestral'}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 font-mono font-bold text-white">
                            S/ {st.balance.toFixed(2)}
                          </td>

                          <td className="py-3.5 px-4 text-xs">
                            <div>{st.productCount} productos</div>
                            <div className="text-slate-500">{st.orderCount} pedidos</div>
                          </td>

                          <td className="py-3.5 px-4">
                            {st.isDisabled ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-950 text-rose-300 border border-rose-800 rounded text-xs font-semibold">
                                  <XCircle className="w-3 h-3" /> Suspendida
                                </span>
                                {st.disabledReason && (
                                  <div className="text-[11px] text-rose-400 mt-1 max-w-[180px] truncate" title={st.disabledReason}>
                                    Motivo: {st.disabledReason}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-950 text-emerald-300 border border-emerald-800 rounded text-xs font-semibold">
                                <CheckCircle2 className="w-3 h-3" /> Activa
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                onClick={() => setSelectedStoreForBalance(st)}
                                className="px-2.5 py-1 bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-800/60 rounded-lg text-xs font-semibold transition"
                                title="Agregar o ajustar saldo manual"
                              >
                                + Saldo
                              </button>

                              <button
                                onClick={() => setSelectedStoreForToggle(st)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                                  st.isDisabled
                                    ? 'bg-blue-950/80 hover:bg-blue-900 text-blue-300 border-blue-800/60'
                                    : 'bg-amber-950/80 hover:bg-amber-900 text-amber-300 border-amber-800/60'
                                }`}
                              >
                                {st.isDisabled ? 'Activar' : 'Suspender'}
                              </button>

                              <button
                                onClick={() => setSelectedStoreForDelete(st)}
                                className="p-1.5 bg-rose-950/80 hover:bg-rose-900 text-rose-400 border border-rose-800/60 rounded-lg text-xs transition"
                                title="Eliminar tienda"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: RECARGAS Y VOUCHERS */}
        {/* ========================================================================= */}
        {activeTab === 'recargas' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Auditoría de Recargas y Comprobantes ({recharges.length})
                </h1>
                <p className="text-sm text-slate-400">
                  Verifica comprobantes de Yape, Plin y transferencias antes de acreditar saldo
                </p>
              </div>

              <div className="flex items-center gap-2 bg-slate-900 p-1 rounded-xl border border-slate-800">
                {['pendientes', 'completados', 'rechazados', 'todas'].map((f) => (
                  <button
                    key={f}
                    onClick={() => setRechargeFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition ${
                      rechargeFilter === f
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {/* Listado de Transacciones */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {recharges
                .filter((r) => {
                  if (rechargeFilter === 'pendientes') return r.status === 'pendiente_verificacion';
                  if (rechargeFilter === 'completados') return r.status === 'completado';
                  if (rechargeFilter === 'rechazados') return r.status === 'rechazado';
                  return true;
                })
                .map((tx) => (
                  <div
                    key={tx.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between hover:border-slate-700 transition"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="font-mono text-xs text-indigo-400 font-bold">{tx.id}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                            tx.status === 'pendiente_verificacion'
                              ? 'bg-amber-950 text-amber-400 border border-amber-800'
                              : tx.status === 'completado'
                              ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                              : 'bg-rose-950 text-rose-400 border border-rose-800'
                          }`}
                        >
                          {tx.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="mb-3">
                        <h3 className="font-bold text-white text-base">{tx.storeName}</h3>
                        <p className="text-xs text-slate-400 font-mono">@{tx.storeUsername}</p>
                      </div>

                      <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80 mb-3 space-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Monto Solicitado:</span>
                          <span className="font-bold text-white">S/ {Number(tx.amount || 0).toFixed(2)}</span>
                        </div>
                        {tx.bonusAmount > 0 && (
                          <div className="flex justify-between text-emerald-400">
                            <span>Bono Extra:</span>
                            <span>+ S/ {Number(tx.bonusAmount).toFixed(2)}</span>
                          </div>
                        )}
                        <div className="flex justify-between border-t border-slate-800 pt-1 text-sm font-black text-indigo-300">
                          <span>Total a Acreditar:</span>
                          <span>S/ {Number(tx.totalCredit || tx.amount).toFixed(2)}</span>
                        </div>
                      </div>

                      <div className="text-xs text-slate-400 mb-4 space-y-1">
                        <div>Método: <span className="text-slate-200 font-semibold">{tx.rechargeMethod || 'Yape/Plin'}</span></div>
                        <div>Fecha: <span className="text-slate-200">{tx.createdAt ? new Date(tx.createdAt).toLocaleString('es-PE') : tx.date}</span></div>
                        {tx.adminNotes && (
                          <div className="text-amber-300/90 italic bg-amber-950/40 p-1.5 rounded border border-amber-900/40">
                            Nota: {tx.adminNotes}
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedRecharge(tx);
                        setReviewNotes(tx.adminNotes || '');
                      }}
                      className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/30"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Auditar Voucher y Decidir
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: PLANES SAAS */}
        {/* ========================================================================= */}
        {activeTab === 'planes' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Configuración de Planes de Suscripción ({plans.length})
                </h1>
                <p className="text-sm text-slate-400">
                  Edita tarifas, descuentos, límite de productos y beneficios ofrecidos
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between hover:border-slate-700 transition"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className={`px-2.5 py-1 rounded text-xs font-black uppercase ${p.badgeBg} ${p.badgeText}`}>
                        {p.name}
                      </span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded font-bold ${
                          p.isActive
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : 'bg-rose-950 text-rose-400 border border-rose-800'
                        }`}
                      >
                        {p.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>

                    <div className="mb-4">
                      <div className="text-2xl font-black text-white">
                        S/ {p.monthlyRatePEN.toFixed(2)}{' '}
                        <span className="text-xs text-slate-400 font-normal">/ mes</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1">
                        Capacidad: <span className="font-semibold text-slate-200">{p.maxProducts}</span>
                      </div>
                    </div>

                    <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1.5 text-xs mb-4">
                      <div className="font-bold text-slate-300">Descuentos por Ciclo:</div>
                      <div className="flex justify-between">
                        <span>Trimestral:</span>
                        <span className="font-semibold text-emerald-400">
                          S/ {p.trimestralTotalPricePEN} ({p.trimestralDiscountPercent}% OFF)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Anual:</span>
                        <span className="font-semibold text-emerald-400">
                          S/ {p.anualTotalPricePEN} ({p.anualDiscountPercent}% OFF)
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5 mb-6">
                      <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                        Beneficios:
                      </div>
                      {p.features?.map((f, i) => (
                        <div key={i} className="text-xs text-slate-300 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>{f}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={() => setEditingPlan({ ...p })}
                    className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5"
                  >
                    Editar Tarifas y Beneficios
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: NOVEDADES */}
        {/* ========================================================================= */}
        {activeTab === 'novedades' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Muro de Novedades y Anuncios ({newsList.length})
                </h1>
                <p className="text-sm text-slate-400">
                  Publica noticias y avisos con segmentación de audiencia para las tiendas
                </p>
              </div>

              <button
                onClick={() => {
                  setNewsTitle('');
                  setNewsDescription('');
                  setNewsBadge('NUEVO');
                  setNewsAudience('todos');
                  setIsNewsModalOpen(true);
                }}
                className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-lg shadow-indigo-600/30"
              >
                <Plus className="w-4 h-4" />
                Nueva Publicación
              </button>
            </div>

            <div className="space-y-4">
              {newsList.map((item) => (
                <div
                  key={item.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:border-slate-700 transition"
                >
                  <div className="space-y-2 max-w-3xl">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 bg-indigo-950 text-indigo-300 border border-indigo-700/60 rounded text-[11px] font-black uppercase">
                        {item.badge}
                      </span>
                      <span className="text-xs text-slate-400">
                        {item.dateStr || (item.createdAt ? new Date(item.createdAt).toLocaleDateString('es-PE') : '')}
                      </span>
                      <span className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded text-[11px] font-semibold">
                        Audiencia: {item.targetAudience}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-white">{item.title}</h3>
                    <p className="text-sm text-slate-300 leading-relaxed">{item.description}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleDeleteNews(item.id)}
                      className="p-2 bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-800/60 rounded-xl text-xs transition"
                      title="Eliminar novedad"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 6: FEEDBACKS */}
        {/* ========================================================================= */}
        {activeTab === 'feedbacks' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Bandeja de Feedbacks ({feedbacks.length})
                </h1>
                <p className="text-sm text-slate-400">
                  Opiniones, solicitudes y comentarios enviados por los dueños de tiendas
                </p>
              </div>
            </div>

            {feedbacks.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-500">
                No hay feedbacks registrados en la base de datos todavía.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {feedbacks.map((f) => (
                  <div
                    key={f.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-indigo-400">{f.storeName}</span>
                        <span className="text-xs text-slate-500">{f.createdAt}</span>
                      </div>
                      <p className="text-sm text-slate-200 leading-relaxed italic">
                        "{f.message}"
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 7: AUDITORÍA (admin_audit_logs) */}
        {/* ========================================================================= */}
        {activeTab === 'auditoria' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Registro de Auditoría Central ({auditLogs.length})
                </h1>
                <p className="text-sm text-slate-400">
                  Historial inmutable de acciones administrativas registradas en public.admin_audit_logs
                </p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-300">
                  <thead className="bg-slate-950/80 text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3.5 px-4">Fecha y Hora (PE)</th>
                      <th className="py-3.5 px-4">Acción</th>
                      <th className="py-3.5 px-4">Entidad Afectada</th>
                      <th className="py-3.5 px-4">Objetivo</th>
                      <th className="py-3.5 px-4">Admin</th>
                      <th className="py-3.5 px-4 text-right">Detalle JSON</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-3.5 px-4 text-xs font-mono text-slate-400">
                          {log.createdAt ? new Date(log.createdAt).toLocaleString('es-PE') : 'N/D'}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                              log.action.includes('AGREGAR_SALDO') || log.action.includes('APROBAR')
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                : log.action.includes('RECHAZAR') || log.action.includes('ELIMINAR')
                                ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                : 'bg-indigo-950 text-indigo-300 border border-indigo-800'
                            }`}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-300">{log.targetEntity}</td>
                        <td className="py-3.5 px-4 text-xs font-semibold text-white">
                          {log.targetName || log.targetId || '-'}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-slate-400">
                          {log.adminUserId ? log.adminUserId.slice(0, 8) + '...' : 'System'}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {log.details ? (
                            <button
                              onClick={() => setSelectedLogJson(log.details)}
                              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-indigo-300 rounded text-xs font-mono font-semibold transition"
                            >
                              Ver JSON
                            </button>
                          ) : (
                            <span className="text-xs text-slate-600">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ========================================================================= */}
      {/* MODAL: AGREGAR SALDO MANUAL A EMPRESA */}
      {/* ========================================================================= */}
      {selectedStoreForBalance && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 text-white shadow-2xl">
            <h2 className="text-xl font-bold mb-1 flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-400" />
              Acreditar Saldo Manual
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Empresa: <span className="text-white font-bold">{selectedStoreForBalance.businessName}</span> (@{selectedStoreForBalance.username})
            </p>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Monto Principal (S/):
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white font-mono text-lg font-bold focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Bono Adicional Opcional (S/):
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={manualBonus}
                  onChange={(e) => setManualBonus(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-white font-mono text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Motivo / Justificación (Auditoría):
                </label>
                <input
                  type="text"
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs">
                <div className="flex justify-between text-slate-400">
                  <span>Saldo Actual:</span>
                  <span className="font-mono text-white">S/ {selectedStoreForBalance.balance.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-emerald-400 font-bold mt-1">
                  <span>Nuevo Saldo Resultante:</span>
                  <span className="font-mono">
                    S/{' '}
                    {(
                      selectedStoreForBalance.balance +
                      (parseFloat(manualAmount) || 0) +
                      (parseFloat(manualBonus) || 0)
                    ).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setSelectedStoreForBalance(null)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-semibold transition"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmManualBalance}
                disabled={actionLoading}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-bold transition flex items-center justify-center gap-2"
              >
                {actionLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Confirmar Acreditación'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SUSPENDER / ACTIVAR EMPRESA */}
      {/* ========================================================================= */}
      {selectedStoreForToggle && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 text-white shadow-2xl">
            <h2 className="text-xl font-bold mb-2 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
              {selectedStoreForToggle.isDisabled ? 'Reactivar Empresa' : 'Suspender Empresa'}
            </h2>
            <p className="text-sm text-slate-300 mb-4">
              ¿Estás seguro de {selectedStoreForToggle.isDisabled ? 'reactivar' : 'suspender'} el acceso al catálogo y panel de{' '}
              <strong className="text-white">{selectedStoreForToggle.businessName}</strong>?
            </p>

            {!selectedStoreForToggle.isDisabled && (
              <div className="mb-4">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Motivo de la suspensión:
                </label>
                <textarea
                  value={toggleReason}
                  onChange={(e) => setToggleReason(e.target.value)}
                  placeholder="Ej: Falta de pago, violación de términos o solicitud del dueño..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-indigo-500"
                  rows={3}
                />
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => setSelectedStoreForToggle(null)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-semibold transition"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmToggleStore}
                disabled={actionLoading}
                className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition flex items-center justify-center gap-2 ${
                  selectedStoreForToggle.isDisabled
                    ? 'bg-blue-600 hover:bg-blue-500 text-white'
                    : 'bg-rose-600 hover:bg-rose-500 text-white'
                }`}
              >
                {actionLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : selectedStoreForToggle.isDisabled ? (
                  'Reactivar'
                ) : (
                  'Suspender'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ELIMINAR EMPRESA (SOFT DELETE) */}
      {/* ========================================================================= */}
      {selectedStoreForDelete && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-900/60 rounded-2xl max-w-md w-full p-6 text-white shadow-2xl">
            <h2 className="text-xl font-bold mb-2 text-rose-400 flex items-center gap-2">
              <Trash2 className="w-5 h-5" />
              Eliminar Empresa
            </h2>
            <p className="text-sm text-slate-300 mb-4 leading-relaxed">
              Esta acción marcará la tienda <strong className="text-white">{selectedStoreForDelete.businessName}</strong> como eliminada en la base de datos (Soft Delete) y la ocultará de forma permanente.
            </p>

            <div className="mb-4 bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs">
              <span className="text-slate-400 block mb-1">Para confirmar, escribe el slug de la tienda:</span>
              <span className="font-mono font-bold text-rose-400 text-sm select-all">
                {selectedStoreForDelete.username}
              </span>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="Escribe el slug exacto aquí..."
                className="w-full mt-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500 font-mono"
              />
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  setSelectedStoreForDelete(null);
                  setDeleteConfirmText('');
                }}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-semibold transition"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmDeleteStore}
                disabled={actionLoading || deleteConfirmText.trim().toLowerCase() !== selectedStoreForDelete.username.toLowerCase()}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold transition flex items-center justify-center gap-2"
              >
                {actionLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Confirmar Eliminación'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: VISOR DE COMPROBANTE Y AUDITORÍA DE RECARGA */}
      {/* ========================================================================= */}
      {selectedRecharge && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 text-white shadow-2xl overflow-y-auto max-h-[90vh]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <Receipt className="w-5 h-5 text-indigo-400" />
                Auditoría de Comprobante de Pago
              </h2>
              <button
                onClick={() => setSelectedRecharge(null)}
                className="text-slate-400 hover:text-white text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {/* Preview Voucher / Imagen */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 mb-4 text-center">
              {selectedRecharge.voucherUrl || selectedRecharge.proofImageUrl ? (
                <div className="space-y-2">
                  <img
                    src={selectedRecharge.voucherUrl || selectedRecharge.proofImageUrl}
                    alt="Comprobante de pago"
                    className="max-h-72 mx-auto rounded-lg object-contain border border-slate-800"
                  />
                  <a
                    href={selectedRecharge.voucherUrl || selectedRecharge.proofImageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:underline"
                  >
                    <ExternalLink className="w-3 h-3" /> Ver comprobante en tamaño completo
                  </a>
                </div>
              ) : (
                <div className="py-8 text-slate-500 text-sm flex flex-col items-center">
                  <Receipt className="w-10 h-10 mb-2 opacity-40" />
                  <span>No se adjuntó archivo de imagen para este voucher.</span>
                  <span className="text-xs text-slate-600 mt-1">
                    (Registro directo por método {selectedRecharge.rechargeMethod || 'Yape/Plin'})
                  </span>
                </div>
              )}
            </div>

            {/* Detalles de la Transacción */}
            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs space-y-2 mb-4">
              <div className="flex justify-between">
                <span className="text-slate-400">ID Transacción:</span>
                <span className="font-mono text-white font-bold">{selectedRecharge.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Tienda:</span>
                <span className="text-white font-semibold">{selectedRecharge.storeName} (@{selectedRecharge.storeUsername})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Monto Solicitado:</span>
                <span className="font-mono text-emerald-400 font-bold text-sm">
                  S/ {Number(selectedRecharge.amount || 0).toFixed(2)}
                </span>
              </div>
              {selectedRecharge.bonusAmount > 0 && (
                <div className="flex justify-between text-indigo-400 font-semibold">
                  <span>Bono Promocional:</span>
                  <span>+ S/ {Number(selectedRecharge.bonusAmount).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-800 pt-1 font-bold text-white">
                <span>Total a Acreditar en Saldo:</span>
                <span className="text-emerald-400">
                  S/ {Number(selectedRecharge.totalCredit || selectedRecharge.amount).toFixed(2)}
                </span>
              </div>
            </div>

            {/* Notas del Administrador */}
            <div className="mb-6">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Notas del Administrador (opcional para aprobación, obligatorio para rechazo):
              </label>
              <textarea
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Ej: Comprobante BCP validado en cuenta / Número de operación incorrecto..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-indigo-500"
                rows={2}
              />
            </div>

            {/* Acciones */}
            {selectedRecharge.status === 'pendiente_verificacion' ? (
              <div className="flex gap-3">
                <button
                  onClick={() => handleReviewRecharge(false)}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-sm font-bold transition flex items-center justify-center gap-1.5"
                >
                  <XCircle className="w-4 h-4" /> Rechazar
                </button>
                <button
                  onClick={() => handleReviewRecharge(true)}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-bold transition flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/30"
                >
                  <CheckCircle2 className="w-4 h-4" /> Aprobar y Acreditar
                </button>
              </div>
            ) : (
              <div className="text-center py-2 text-xs text-slate-400">
                Esta transacción ya fue procesada con estado: <strong className="text-white uppercase">{selectedRecharge.status}</strong>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: EDITAR PLAN DE SUSCRIPCIÓN */}
      {/* ========================================================================= */}
      {editingPlan && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 text-white shadow-2xl overflow-y-auto max-h-[90vh]">
            <h2 className="text-xl font-bold mb-1 flex items-center gap-2">
              <Package className="w-5 h-5 text-indigo-400" />
              Editar {editingPlan.name}
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Modifica los precios y características de este plan para la plataforma
            </p>

            <div className="space-y-4 mb-6">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Precio Mensual (PEN):
                  </label>
                  <input
                    type="number"
                    value={editingPlan.monthlyRatePEN}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, monthlyRatePEN: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Límite Productos (vacío = ilimitado):
                  </label>
                  <input
                    type="number"
                    value={editingPlan.productLimit ?? ''}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        productLimit: e.target.value ? parseInt(e.target.value) : null,
                        maxProducts: e.target.value ? `Hasta ${e.target.value} productos.` : 'Sin límite.',
                      })
                    }
                    placeholder="Ilimitados"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Trimestral Total (PEN):
                  </label>
                  <input
                    type="number"
                    value={editingPlan.trimestralTotalPricePEN}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        trimestralTotalPricePEN: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    % Descuento Trimestral:
                  </label>
                  <input
                    type="number"
                    value={editingPlan.trimestralDiscountPercent}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        trimestralDiscountPercent: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Anual Total (PEN):
                  </label>
                  <input
                    type="number"
                    value={editingPlan.anualTotalPricePEN}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        anualTotalPricePEN: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    % Descuento Anual:
                  </label>
                  <input
                    type="number"
                    value={editingPlan.anualDiscountPercent}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        anualDiscountPercent: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono"
                  />
                </div>
              </div>

              {/* Beneficios / Features */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Beneficios del Plan:
                </label>
                <div className="space-y-2 mb-2">
                  {editingPlan.features?.map((f, idx) => (
                    <div key={idx} className="flex items-center gap-2 bg-slate-950 p-2 rounded-lg border border-slate-800 text-xs">
                      <span className="flex-1 text-slate-200">{f}</span>
                      <button
                        onClick={() =>
                          setEditingPlan({
                            ...editingPlan,
                            features: editingPlan.features.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-rose-400 hover:text-rose-300"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newFeatureText}
                    onChange={(e) => setNewFeatureText(e.target.value)}
                    placeholder="Nuevo beneficio o característica..."
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <button
                    onClick={() => {
                      if (newFeatureText.trim()) {
                        setEditingPlan({
                          ...editingPlan,
                          features: [...(editingPlan.features || []), newFeatureText.trim()],
                        });
                        setNewFeatureText('');
                      }
                    }}
                    className="px-3 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold"
                  >
                    Agregar
                  </button>
                </div>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setEditingPlan(null)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-semibold transition"
              >
                Cancelar
              </button>
              <button
                onClick={handleSavePlan}
                disabled={actionLoading}
                className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-bold transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30"
              >
                {actionLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Guardar Cambios'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CREAR NOVEDAD */}
      {/* ========================================================================= */}
      {isNewsModalOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 text-white shadow-2xl">
            <h2 className="text-xl font-bold mb-1 flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-indigo-400" />
              Publicar Novedad
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Crea un aviso o mejora que aparecerá en el panel de los usuarios
            </p>

            <div className="space-y-4 mb-6">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Etiqueta (Badge):
                  </label>
                  <input
                    type="text"
                    value={newsBadge}
                    onChange={(e) => setNewsBadge(e.target.value)}
                    placeholder="NUEVO / AVISO / PROMO"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Audiencia Objetivo:
                  </label>
                  <select
                    value={newsAudience}
                    onChange={(e) => setNewsAudience(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                  >
                    <option value="todos">Todos los usuarios</option>
                    <option value="tiendas_nuevas">Tiendas Nuevas (&lt; 30d)</option>
                    <option value="plan_comercial">Solo Plan Comercial</option>
                    <option value="plan_premium">Solo Plan Premium</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Título de la Noticia:
                </label>
                <input
                  type="text"
                  value={newsTitle}
                  onChange={(e) => setNewsTitle(e.target.value)}
                  placeholder="Ej: Nuevas plantillas de diseño disponibles"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Descripción o Mensaje Detallado:
                </label>
                <textarea
                  value={newsDescription}
                  onChange={(e) => setNewsDescription(e.target.value)}
                  placeholder="Describe las novedades, mejoras o promociones..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-white"
                  rows={4}
                />
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setIsNewsModalOpen(false)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-semibold transition"
              >
                Cancelar
              </button>
              <button
                onClick={handleCreateNews}
                disabled={actionLoading}
                className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-bold transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30"
              >
                {actionLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Publicar Ahora'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: VISOR DE DETALLES JSON DE AUDITORÍA */}
      {/* ========================================================================= */}
      {selectedLogJson && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-400" />
                Detalle JSON del Evento
              </h2>
              <button
                onClick={() => setSelectedLogJson(null)}
                className="text-slate-400 hover:text-white text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <pre className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs font-mono text-emerald-400 overflow-x-auto max-h-80 leading-relaxed">
              {JSON.stringify(selectedLogJson, null, 2)}
            </pre>

            <button
              onClick={() => setSelectedLogJson(null)}
              className="mt-4 w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-semibold transition"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SCRIPT SQL DE CONVENIENCIA PARA PROMOVER A SUPERADMIN */}
      {/* ========================================================================= */}
      {isSqlModalOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-400" />
                Script SQL: Promover Usuario a SuperAdmin
              </h2>
              <button
                onClick={() => setIsSqlModalOpen(false)}
                className="text-slate-400 hover:text-white text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-4">
              Ejecuta este código en el editor SQL de Supabase para convertir a cualquier usuario en SuperAdministrador:
            </p>

            <div className="relative mb-4">
              <pre className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs font-mono text-indigo-300 overflow-x-auto max-h-72 leading-relaxed">
{`-- Promover a SuperAdmin
UPDATE public.users 
SET 
  role = 'superadmin', 
  "isActive" = true,
  notes = COALESCE(notes || E'\\n', '') || 'SuperAdmin activado el ' || NOW()::TEXT
WHERE LOWER(email) = LOWER('${currentAdminUser?.email || 'tu_email@ejemplo.com'}');

-- Verificar lista de administradores
SELECT id, email, role, "isActive", "createdAt" 
FROM public.users 
WHERE role IN ('admin', 'superadmin');`}
              </pre>

              <button
                onClick={() => {
                  const sql = `UPDATE public.users SET role = 'superadmin', "isActive" = true WHERE LOWER(email) = LOWER('${currentAdminUser?.email || 'tu_email@ejemplo.com'}');`;
                  copySqlToClipboard(sql);
                }}
                className="absolute top-3 right-3 px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-semibold flex items-center gap-1 transition"
              >
                <Copy className="w-3 h-3" />
                {copiedSql ? '¡Copiado!' : 'Copiar'}
              </button>
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setIsSqlModalOpen(false)}
                className="py-2 px-5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
