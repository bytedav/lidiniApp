import React, { useState, useEffect } from 'react';
import {
  IoShieldCheckmarkOutline,
  IoStorefrontOutline,
  IoWalletOutline,
  IoReceiptOutline,
  IoLayersOutline,
  IoMegaphoneOutline,
  IoChatbubbleEllipsesOutline,
  IoCloseOutline,
  IoCheckmarkOutline,
  IoAlertCircleOutline,
  IoLogOutOutline,
  IoArrowBackOutline,
  IoAddOutline,
  IoRemoveOutline,
  IoSettingsOutline,
  IoCalendarOutline,
  IoLogoWhatsapp,
} from '../../components/Icons';
import { DashboardLayout } from '../../components/Header';
import { notifyAction } from '../../components/ActionToast';
import { AdminShellSkeleton, Skeleton } from '../../components/Skeleton';
import { useLiveSync } from '../../hooks/useLiveSync';
import {
  isPrivateMediaUrl,
  triggerPrivateMediaAction,
  usePrivateMediaStatus,
} from '../../utils/privateMedia';
import {
  checkIsAdmin,
  fetchSaaSMetrics,
  fetchAllStoresForAdmin,
  fetchAllRechargeTransactions,
  fetchSaaSPlans,
  fetchAdminNews,
  fetchAdminFeedbacks,
  fetchAdminAuditLogs,
  toggleStoreStatus,
  deleteStoreByAdmin,
  adjustStoreBalance,
  updateStoreAdminNotes,
  updateStoreSubscription,
  reviewRechargeTransaction,
  updateSaaSPlan,
  createAdminNews,
  deleteAdminNews,
  fetchNewsBadgesFromDB,
  DEFAULT_NEWS_BADGES,
  NEWS_BADGE_CONFIG,
  EMPTY_SAAS_METRICS,
  SaaSMetrics,
  AdminStoreItem,
  AdminPlanItem,
  AdminNewsItem,
  AdminFeedbackItem,
  AdminAuditLogItem,
  isAdminSuspendedStore,
  CLIENT_SELF_DISABLE_REASON,
} from '../../services/adminService';
import { AdminResumen } from './AdminResumen';
import { AdminTiendas } from './AdminTiendas';
import { AdminRecargas } from './AdminRecargas';
import { AdminPlanes } from './AdminPlanes';
import { AdminNovedades } from './AdminNovedades';
import { AdminFeedbacks } from './AdminFeedbacks';
import { AdminAuditoria } from './AdminAuditoria';
import { AdminConfiguracion } from './AdminConfiguracion';
import { AdminChatbot } from './AdminChatbot';

import { adminPathFromTab, AdminTabId } from '../../routing/dashboardRoutes';

interface AdminPortalViewProps {
  onNavigateToCatalog: () => void;
  onNavigateToLogin: () => void;
  onLogout: () => void;
  activeTab?: AdminTabId;
  onTabChange?: (tab: AdminTabId) => void;
}

export const AdminPortalView: React.FC<AdminPortalViewProps> = ({
  onNavigateToCatalog,
  onNavigateToLogin,
  onLogout,
  activeTab: controlledActiveTab,
  onTabChange,
}) => {
  // Estado de permisos y autenticación
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [adminRole, setAdminRole] = useState<string>('admin');

  // Pestaña activa
  const [internalActiveTab, setInternalActiveTab] = useState<AdminTabId>(
    controlledActiveTab ?? 'resumen'
  );
  const activeTab: AdminTabId = controlledActiveTab ?? internalActiveTab;
  const setActiveTab = (tab: string) => {
    const next = tab as AdminTabId;
    setInternalActiveTab(next);
    onTabChange?.(next);
  };
  useEffect(() => {
    if (controlledActiveTab) {
      setInternalActiveTab(controlledActiveTab);
    }
  }, [controlledActiveTab]);

  // Datos
  const [metrics, setMetrics] = useState<SaaSMetrics>(EMPTY_SAAS_METRICS);
  const [storeToInspect, setStoreToInspect] = useState<string | null>(null);

  const [stores, setStores] = useState<AdminStoreItem[]>([]);
  const [storesLoading, setStoresLoading] = useState(false);
  const [storesSearch, setStoresSearch] = useState('');
  const [storesFilter, setStoresFilter] = useState('todas');

  const [recharges, setRecharges] = useState<any[]>([]);
  const [rechargesLoading, setRechargesLoading] = useState(false);
  const [rechargesFilter, setRechargesFilter] = useState('pendientes');

  const [plans, setPlans] = useState<AdminPlanItem[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);

  const [newsList, setNewsList] = useState<AdminNewsItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);

  const [feedbacks, setFeedbacks] = useState<AdminFeedbackItem[]>([]);
  const [feedbacksLoading, setFeedbacksLoading] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [auditLogsLoading, setAuditLogsLoading] = useState(false);

  // Estados de Modales
  // 1. Ajustar / Acreditar Saldo (+/-)
  const [storeForBalance, setStoreForBalance] = useState<AdminStoreItem | null>(null);
  const [balanceMode, setBalanceMode] = useState<'credit' | 'debit'>('credit');
  const [balanceAmount, setBalanceAmount] = useState<number>(0);
  const [balanceBonus, setBalanceBonus] = useState<number>(0);
  const [balanceReason, setBalanceReason] = useState<string>('');
  const [isSubmittingBalance, setIsSubmittingBalance] = useState(false);

  // 1b. Gestionar Plan / Suscripción Manual
  const [storeForSubscription, setStoreForSubscription] = useState<AdminStoreItem | null>(null);
  const [subPlanName, setSubPlanName] = useState<string>('PLAN_GRATUITO');
  const [subBillingCycle, setSubBillingCycle] = useState<string>('mensual');
  const [subExpiryDate, setSubExpiryDate] = useState<string>('');
  const [subIsActive, setSubIsActive] = useState<boolean>(true);
  const [subReason, setSubReason] = useState<string>('');
  const [isSubmittingSub, setIsSubmittingSub] = useState<boolean>(false);

  // 2. Suspender / Activar Tienda
  const [storeForToggle, setStoreForToggle] = useState<AdminStoreItem | null>(null);
  const [toggleReason, setToggleReason] = useState<string>('');
  const [isSubmittingToggle, setIsSubmittingToggle] = useState(false);

  // 3. Eliminar Tienda
  const [storeForDelete, setStoreForDelete] = useState<AdminStoreItem | null>(null);
  const [isSubmittingDelete, setIsSubmittingDelete] = useState(false);

  // 4. Ver Voucher
  const [viewingReceiptUrl, setViewingReceiptUrl] = useState<string | null>(null);
  const { url: resolvedViewingReceiptUrl, status: viewingReceiptStatus } =
    usePrivateMediaStatus(viewingReceiptUrl);
  const [viewingReceiptTitle, setViewingReceiptTitle] = useState<string>('');

  // 5. Revisar Recarga (Aprobar / Rechazar)
  const [txForReview, setTxForReview] = useState<any | null>(null);
  const [reviewIsApprove, setReviewIsApprove] = useState<boolean>(true);
  const [reviewNotes, setReviewNotes] = useState<string>('');
  const [reviewBadge, setReviewBadge] = useState<string>('AVISO');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  // 6. Editar Plan
  const [planForEdit, setPlanForEdit] = useState<AdminPlanItem | null>(null);
  const [editPlanData, setEditPlanData] = useState<Partial<AdminPlanItem>>({});
  const [isSubmittingPlan, setIsSubmittingPlan] = useState(false);

  // 7. Crear Novedad
  const [isCreateNewsOpen, setIsCreateNewsOpen] = useState(false);
  const [availableBadges, setAvailableBadges] = useState<string[]>(DEFAULT_NEWS_BADGES);
  const [newNewsTitle, setNewNewsTitle] = useState('');
  const [newNewsBadge, setNewNewsBadge] = useState('NUEVO');
  const [newNewsAudience, setNewNewsAudience] = useState('todos');
  const [newNewsDesc, setNewNewsDesc] = useState('');
  const [isSubmittingNews, setIsSubmittingNews] = useState(false);

  // 8. Confirmar Eliminación de Novedad
  const [newsToDelete, setNewsToDelete] = useState<AdminNewsItem | null>(null);
  const [isDeletingNews, setIsDeletingNews] = useState(false);

  // Notificación tipo toast
  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    notifyAction(text, type);
  };

  // 1. Verificación inicial de rol
  useEffect(() => {
    const verifyAuth = async () => {
      setIsCheckingAuth(true);
      const authRes = await checkIsAdmin();
      if (!authRes.user) {
        // Redirigir a login
        onNavigateToLogin();
        return;
      }

      setIsAdmin(authRes.isAdmin);
      setAdminUser(authRes.user);
      setAdminRole(authRes.role || 'user');
      setIsCheckingAuth(false);

      if (authRes.isAdmin) {
        // Solo cargamos la métrica principal; el tab activo cargará su propia data bajo demanda
      }
    };

    verifyAuth();
  }, []);

  // Recargas de datos
  const loadMetrics = async () => {
    const m = await fetchSaaSMetrics();
    setMetrics(m);
  };

  const loadStores = async (silent = false) => {
    if (!silent) setStoresLoading(true);
    const data = await fetchAllStoresForAdmin(storesSearch, storesFilter);
    setStores(data);
    setStoresLoading(false);
  };

  const loadRecharges = async (silent = false) => {
    if (!silent) setRechargesLoading(true);
    const data = await fetchAllRechargeTransactions(rechargesFilter);
    setRecharges(data);
    setRechargesLoading(false);
  };

  const loadPlans = async (silent = false) => {
    if (!silent) setPlansLoading(true);
    const data = await fetchSaaSPlans();
    setPlans(data);
    setPlansLoading(false);
  };

  const loadNews = async (silent = false) => {
    if (!silent) setNewsLoading(true);
    try {
      const [data, badges] = await Promise.all([
        fetchAdminNews(),
        fetchNewsBadgesFromDB(),
      ]);
      setNewsList(data);
      if (badges && badges.length > 0) {
        setAvailableBadges(badges);
      }
    } catch (err) {
      console.warn('Error loading news and badges:', err);
    } finally {
      setNewsLoading(false);
    }
  };

  const loadFeedbacks = async (silent = false) => {
    if (!silent) setFeedbacksLoading(true);
    const data = await fetchAdminFeedbacks();
    setFeedbacks(data);
    setFeedbacksLoading(false);
  };

  const loadAuditLogs = async (silent = false) => {
    if (!silent) setAuditLogsLoading(true);
    const data = await fetchAdminAuditLogs();
    setAuditLogs(data);
    setAuditLogsLoading(false);
  };

  // Recargar datos bajo demanda: AJAX silencioso si la pestaña ya tiene datos previos
  useEffect(() => {
    if (!isAdmin) return;
    if (activeTab === 'resumen') {
      loadMetrics();
      loadFeedbacks(true);
    } else if (activeTab === 'tiendas') {
      loadStores(stores.length > 0);
    } else if (activeTab === 'recargas') {
      loadRecharges(recharges.length > 0);
    } else if (activeTab === 'planes') {
      loadPlans(plans.length > 0);
    } else if (activeTab === 'novedades') {
      loadNews(newsList.length > 0);
      if (plans.length === 0) {
        void loadPlans(true);
      }
    } else if (activeTab === 'feedbacks') {
      loadFeedbacks(feedbacks.length > 0);
    } else if (activeTab === 'auditoria') {
      loadAuditLogs(auditLogs.length > 0);
    }
  }, [activeTab, isAdmin]);

  // Actualización automática (AJAX silencioso) de la pestaña activa, sin parpadeos ni recargar la página.
  // Se pausa cuando hay un modal abierto para no interferir con lo que el admin está haciendo.
  const anyModalOpen = Boolean(
    storeForBalance ||
      storeForToggle ||
      storeForSubscription ||
      storeForDelete ||
      txForReview ||
      planForEdit ||
      isCreateNewsOpen ||
      newsToDelete ||
      viewingReceiptUrl
  );

  const refreshActiveTab = () => {
    if (!isAdmin || document.visibilityState !== 'visible' || anyModalOpen) return;
    if (activeTab === 'resumen') {
      loadMetrics();
      loadFeedbacks(true);
    } else if (activeTab === 'tiendas') {
      loadStores(true);
    } else if (activeTab === 'recargas') {
      loadRecharges(true);
    } else if (activeTab === 'planes') {
      loadPlans(true);
    } else if (activeTab === 'novedades') {
      loadNews(true);
    } else if (activeTab === 'feedbacks') {
      loadFeedbacks(true);
    } else if (activeTab === 'auditoria') {
      loadAuditLogs(true);
    }
  };

  // Tiempo real: cualquier cambio en tiendas, recargas, planes, novedades, feedbacks o auditoría
  // refresca silenciosamente la pestaña activa (con polling de respaldo si Realtime no conecta).
  useLiveSync({
    enabled: isAdmin,
    channelName: 'admin-live',
    tables: [
      { table: 'stores' },
      { table: 'subscriptions' },
      { table: 'balance_transactions' },
      { table: 'plans' },
      { table: 'news' },
      { table: 'feedbacks' },
      { table: 'admin_audit_logs' },
    ],
    onSync: refreshActiveTab,
    syncOnMount: false,
    pollMs: 8000,
    safetyPollMs: 30000,
    debounceMs: 600,
  });

  // Al cerrar un modal se recupera lo que pasó mientras estaba abierto (salvo cuando el propio handler ya actualizó el estado).
  const wasModalOpenRef = React.useRef(false);
  const skipNextModalRefreshRef = React.useRef(false);
  useEffect(() => {
    if (wasModalOpenRef.current && !anyModalOpen) {
      if (skipNextModalRefreshRef.current) {
        skipNextModalRefreshRef.current = false;
      } else {
        refreshActiveTab();
      }
    }
    wasModalOpenRef.current = anyModalOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyModalOpen]);

  // Hooks para cambios de filtros (solo cuando la pestaña correspondiente está activa)
  const storesFilterDidMountRef = React.useRef(false);
  useEffect(() => {
    if (!storesFilterDidMountRef.current) {
      storesFilterDidMountRef.current = true;
      return;
    }
    if (isAdmin && activeTab === 'tiendas') {
      loadStores(stores.length > 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storesFilter]);

  const storesSearchDidMountRef = React.useRef(false);
  useEffect(() => {
    if (!storesSearchDidMountRef.current) {
      storesSearchDidMountRef.current = true;
      return;
    }
    if (!isAdmin || activeTab !== 'tiendas') return;
    const timer = window.setTimeout(() => {
      void loadStores(true);
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storesSearch]);

  useEffect(() => {
    if (isAdmin && activeTab === 'recargas') {
      loadRecharges();
    }
  }, [rechargesFilter]);

  // Manejador de ajuste de saldo manual (+/-)
  const handleConfirmAddBalance = async () => {
    if (!storeForBalance) return;
    setIsSubmittingBalance(true);

    const targetStore = storeForBalance;
    const effectiveBonus = balanceMode === 'credit' ? balanceBonus : 0;
    const res = await adjustStoreBalance(
      targetStore.id,
      balanceMode,
      balanceAmount,
      effectiveBonus,
      balanceReason
    );

    setIsSubmittingBalance(false);
    if (res.success) {
      const nextBalance =
        typeof res.newBalance === 'number' && !isNaN(res.newBalance)
          ? res.newBalance
          : Number(
              (
                Number(targetStore.balance || 0) +
                (balanceMode === 'credit' ? balanceAmount + effectiveBonus : -balanceAmount)
              ).toFixed(2)
            );
      setStores((prev) =>
        prev.map((st) => (st.id === targetStore.id ? { ...st, balance: nextBalance } : st))
      );
      showToast(
        balanceMode === 'credit'
          ? `Se acreditaron S/ ${(balanceAmount + effectiveBonus).toFixed(2)} a ${targetStore.businessName}`
          : `Se descontaron S/ ${balanceAmount.toFixed(2)} de ${targetStore.businessName}`
      );
      skipNextModalRefreshRef.current = true;
      setStoreForBalance(null);
      void loadMetrics();
    } else {
      showToast(res.error || 'Error al ajustar saldo', 'error');
    }
  };

  // Manejador de notas internas de la empresa
  const handleSaveAdminNotes = async (store: AdminStoreItem, notes: string): Promise<boolean> => {
    const res = await updateStoreAdminNotes(store.id, notes);
    if (res.success) {
      const savedNotes = res.adminNotes ?? notes.trim();
      setStores((prev) =>
        prev.map((st) => (st.id === store.id ? { ...st, adminNotes: savedNotes } : st))
      );
      showToast(`Notas internas guardadas para ${store.businessName}`);
      return true;
    }
    showToast(res.error || 'Error al guardar notas', 'error');
    return false;
  };

  // Manejador de suscripción manual
  const handleOpenSubscriptionModal = (st: AdminStoreItem) => {
    setStoreForSubscription(st);
    setSubPlanName(st.planName || 'PLAN_GRATUITO');
    setSubBillingCycle(st.billingCycle || 'mensual');
    setSubExpiryDate(st.planExpiryDate ? st.planExpiryDate.slice(0, 10) : '');
    setSubIsActive(st.planIsActive !== false);
    setSubReason('');
  };

  const addDaysToSubExpiry = (days: number) => {
    const currentMs = subExpiryDate ? new Date(`${subExpiryDate}T00:00:00`).getTime() : 0;
    const baseMs = currentMs > Date.now() ? currentMs : Date.now();
    const nextDate = new Date(baseMs + days * 24 * 60 * 60 * 1000);
    setSubExpiryDate(nextDate.toISOString().slice(0, 10));
  };

  const handleConfirmSubscription = async () => {
    if (!storeForSubscription) return;
    setIsSubmittingSub(true);
    const targetStore = storeForSubscription;
    const payload = {
      planName: subPlanName,
      billingCycle: subBillingCycle,
      planExpiryDate:
        subPlanName === 'PLAN_GRATUITO'
          ? null
          : subExpiryDate
          ? new Date(`${subExpiryDate}T23:59:59`).toISOString()
          : null,
      planIsActive: subPlanName === 'PLAN_GRATUITO' ? true : subIsActive,
      reason: subReason,
    };
    const res = await updateStoreSubscription(targetStore.id, payload);
    setIsSubmittingSub(false);
    if (res.success) {
      const updatedPlanName = res.subscription?.planName || payload.planName;
      const isFree = updatedPlanName === 'PLAN_GRATUITO';
      setStores((prev) =>
        prev.map((st) =>
          st.id === targetStore.id
            ? {
                ...st,
                planName: updatedPlanName,
                billingCycle: res.subscription?.billingCycle || payload.billingCycle,
                planExpiryDate: isFree ? '' : (res.subscription?.planExpiryDate || payload.planExpiryDate || ''),
                planIsActive: res.subscription?.planIsActive ?? payload.planIsActive,
              }
            : st
        )
      );
      showToast(`Suscripción actualizada para ${targetStore.businessName}`);
      skipNextModalRefreshRef.current = true;
      setStoreForSubscription(null);
      void loadMetrics();
    } else {
      showToast(res.error || 'Error al actualizar suscripción', 'error');
    }
  };

  // Manejador de suspender/activar tienda
  const handleConfirmToggleStatus = async () => {
    if (!storeForToggle) return;
    setIsSubmittingToggle(true);

    const targetStore = storeForToggle;
    const isCurrentlySuspended = isAdminSuspendedStore(targetStore);
    const newDisabled = !isCurrentlySuspended;
    const cleanedReason = toggleReason.trim();
    const safeReason =
      newDisabled && cleanedReason.toLowerCase() === CLIENT_SELF_DISABLE_REASON.toLowerCase()
        ? 'Desactivado por el administrador'
        : cleanedReason;
    const res = await toggleStoreStatus(
      targetStore.id,
      newDisabled,
      safeReason,
      adminUser?.id
    );

    setIsSubmittingToggle(false);
    if (res.success) {
      const finalReason = newDisabled ? (safeReason || 'Desactivado por el administrador') : '';
      setStores((prev) =>
        prev.map((st) =>
          st.id === targetStore.id
            ? {
                ...st,
                isDisabled: newDisabled,
                disabledReason: finalReason,
                suspensionReason: newDisabled ? 'admin_suspension' : null,
              }
            : st
        )
      );
      showToast(
        newDisabled
          ? `Tienda ${targetStore.businessName} suspendida correctamente`
          : `Tienda ${targetStore.businessName} reactivada correctamente`
      );
      skipNextModalRefreshRef.current = true;
      setStoreForToggle(null);
      setToggleReason('');
      void loadMetrics();
    } else {
      showToast(res.error || 'Error al cambiar estado', 'error');
    }
  };

  // Manejador de eliminar tienda
  const handleConfirmDeleteStore = async () => {
    if (!storeForDelete) return;
    setIsSubmittingDelete(true);

    const targetStore = storeForDelete;
    const res = await deleteStoreByAdmin(
      targetStore.id,
      targetStore.username,
      adminUser?.id
    );

    setIsSubmittingDelete(false);
    if (res.success) {
      setStores((prev) => prev.filter((st) => st.id !== targetStore.id));
      setRecharges((prev) => prev.filter((r) => r.storeId !== targetStore.id));
      setFeedbacks((prev) => prev.filter((f) => f.storeId !== targetStore.id));
      const parts: string[] = [`Empresa ${targetStore.businessName} eliminada en cascada`];
      if (res.userDeleted) parts.push('usuario eliminado');
      if (res.storageDeletedCount && res.storageDeletedCount > 0) {
        parts.push(`${res.storageDeletedCount} archivo(s) R2 borrados`);
      }
      showToast(parts.join(' · '));
      skipNextModalRefreshRef.current = true;
      setStoreForDelete(null);
      void loadMetrics();
    } else {
      showToast(res.error || 'Error al eliminar tienda', 'error');
    }
  };

  // Manejador de revisión de recargas (Aprobar o Rechazar)
  const handleConfirmReviewRecharge = async () => {
    if (!txForReview) return;
    setIsSubmittingReview(true);

    const targetTx = txForReview;
    const nextStatus = reviewIsApprove ? 'completado' : 'rechazado';
    const res = await reviewRechargeTransaction(
      targetTx.id,
      nextStatus,
      reviewNotes,
      adminUser?.id,
      reviewBadge
    );

    setIsSubmittingReview(false);
    if (res.success) {
      setRecharges((prev) => {
        if (rechargesFilter === 'pendientes') {
          return prev.filter((r) => r.id !== targetTx.id);
        }
        return prev.map((r) =>
          r.id === targetTx.id
            ? { ...r, status: nextStatus, adminNotes: reviewNotes.trim() || r.adminNotes }
            : r
        );
      });
      showToast(
        reviewIsApprove
          ? 'Recarga aprobada y saldo acreditado con éxito.'
          : 'Comprobante rechazado y aviso enviado a Notificaciones de la empresa.'
      );
      skipNextModalRefreshRef.current = true;
      setTxForReview(null);
      setReviewNotes('');
      setReviewBadge('AVISO');
      void loadMetrics();
    } else {
      showToast(res.error || 'Error al procesar comprobante', 'error');
    }
  };

  // Manejador de edición de plan
  const handleConfirmEditPlan = async () => {
    if (!planForEdit) return;
    setIsSubmittingPlan(true);

    const targetPlan = planForEdit;
    let computedLimit: number | null =
      editPlanData.productLimit === undefined ? (targetPlan.productLimit ?? null) : editPlanData.productLimit;

    if (editPlanData.productLimit === undefined && editPlanData.maxProducts) {
      const lower = editPlanData.maxProducts.toLowerCase();
      if (lower.includes('sin l') || lower.includes('ilimitad')) {
        computedLimit = null;
      } else {
        const match = editPlanData.maxProducts.match(/(\d+)/);
        if (match) {
          computedLimit = parseInt(match[1], 10);
        }
      }
    }

    const {
      trimestralMonthlyRatePEN: _tm,
      anualMonthlyRatePEN: _am,
      ...restPlanData
    } = editPlanData;

    const payload = {
      ...restPlanData,
      productLimit: computedLimit,
    };

    const res = await updateSaaSPlan(targetPlan.id, payload, adminUser?.id);
    setIsSubmittingPlan(false);

    if (res.success) {
      const trimTotal = Number(payload.trimestralTotalPricePEN ?? targetPlan.trimestralTotalPricePEN) || 0;
      const anualTotal = Number(payload.anualTotalPricePEN ?? targetPlan.anualTotalPricePEN) || 0;
      setPlans((prev) =>
        prev.map((p) =>
          p.id === targetPlan.id
            ? {
                ...p,
                ...payload,
                maxProducts: computedLimit ? `Hasta ${computedLimit} productos.` : 'Sin límite.',
                trimestralMonthlyRatePEN: trimTotal > 0 ? Number((trimTotal / 3).toFixed(2)) : 0,
                anualMonthlyRatePEN: anualTotal > 0 ? Number((anualTotal / 12).toFixed(2)) : 0,
              }
            : p
        )
      );
      showToast(`Plan ${targetPlan.name} actualizado correctamente`);
      skipNextModalRefreshRef.current = true;
      setPlanForEdit(null);
    } else {
      showToast(res.error || 'Error al actualizar plan', 'error');
    }
  };

  // Manejador de creación de novedad
  const handleConfirmCreateNews = async () => {
    if (!newNewsTitle.trim() || !newNewsDesc.trim()) {
      showToast('Por favor completa el título y la descripción', 'error');
      return;
    }

    setIsSubmittingNews(true);
    const res = await createAdminNews(
      {
        title: newNewsTitle,
        badge: newNewsBadge,
        description: newNewsDesc,
        targetAudience: newNewsAudience,
      },
      adminUser?.id
    );

    setIsSubmittingNews(false);
    if (res.success) {
      if (res.news) {
        setNewsList((prev) => [res.news!, ...prev]);
      }
      showToast('Novedad publicada para los usuarios');
      skipNextModalRefreshRef.current = true;
      setIsCreateNewsOpen(false);
      setNewNewsTitle('');
      setNewNewsDesc('');
      void loadMetrics();
    } else {
      showToast(res.error || 'Error al crear novedad', 'error');
    }
  };

  // Manejador de confirmación de eliminación de novedad
  const handleConfirmDeleteNews = async () => {
    if (!newsToDelete) return;
    const targetNews = newsToDelete;
    try {
      setIsDeletingNews(true);
      const res = await deleteAdminNews(targetNews.id, adminUser?.id);
      if (res.success) {
        setNewsList((prev) => prev.filter((n) => n.id !== targetNews.id));
        showToast('Comunicado eliminado con éxito');
        skipNextModalRefreshRef.current = true;
        setNewsToDelete(null);
        void loadMetrics();
      } else {
        showToast(res.error || 'Error al eliminar comunicado', 'error');
      }
    } finally {
      setIsDeletingNews(false);
    }
  };

  // Pantalla de carga mientras se verifica el rol
  if (isCheckingAuth) {
    return <AdminShellSkeleton />;
  }

  // Pantalla de acceso denegado si no es admin
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/80 shadow-md p-6 text-center space-y-4">
          <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto border border-rose-100">
            <IoAlertCircleOutline className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-900">Acceso No Autorizado</h2>
            <p className="text-xs text-slate-500 mt-1">{adminUser?.email}</p>
          </div>
          <div className="pt-2 flex flex-col gap-2">
            <button
              onClick={onNavigateToCatalog}
              className="w-full py-2.5 px-4 bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold rounded-xl transition shadow-2xs flex items-center justify-center gap-2"
            >
              <IoArrowBackOutline className="w-4 h-4" />
              <span>Volver a Mi Tienda / Catálogo</span>
            </button>
            <button
              onClick={onLogout}
              className="w-full py-2 px-4 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200/70 transition"
            >
              Cerrar Sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Definición de pestañas del panel administrativo
  const adminTabs = [
    { id: 'resumen', label: 'Resumen', icon: <IoShieldCheckmarkOutline className="w-4 h-4" /> },
    { id: 'tiendas', label: 'Empresas', icon: <IoStorefrontOutline className="w-4 h-4" /> },
    { id: 'recargas', label: 'Recargas', icon: <IoReceiptOutline className="w-4 h-4" />, badge: metrics.pendingRecharges },
    { id: 'chatbot', label: 'Chatbot WA', icon: <IoLogoWhatsapp className="w-4 h-4" /> },
    { id: 'planes', label: 'Tarifas y Planes', icon: <IoLayersOutline className="w-4 h-4" /> },
    { id: 'novedades', label: 'Novedades', icon: <IoMegaphoneOutline className="w-4 h-4" /> },
    { id: 'feedbacks', label: 'Feedbacks', icon: <IoChatbubbleEllipsesOutline className="w-4 h-4" /> },
    { id: 'auditoria', label: 'Auditoría', icon: <IoShieldCheckmarkOutline className="w-4 h-4" /> },
    { id: 'configuracion', label: 'Configuración', icon: <IoSettingsOutline className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] text-slate-800 overflow-x-clip">
      {/* Layout principal con sidebar en laptop */}
      <DashboardLayout
        activeTab={activeTab as any}
        onTabChange={(tab) => setActiveTab(tab)}
        getTabHref={(tab) => adminPathFromTab(tab)}
        balance={0}
        onOpenBalance={() => {}}
        onNavigateToCatalog={onNavigateToCatalog}
        onLogout={onLogout}
        isAdminMode={true}
        adminRole={adminRole}
        tabs={adminTabs}
      >
        {/* Contenedor Principal */}
        <main
          className={`w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12 ${
            activeTab === 'resumen' || activeTab === 'configuracion' ? 'pt-1' : 'pt-3'
          }`}
        >
        {activeTab === 'resumen' && (
          <AdminResumen
            metrics={metrics}
            feedbacks={feedbacks}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onInspectStore={(storeId) => {
              setStoreToInspect(storeId);
              setStoresFilter('todas');
              setStoresSearch('');
              setActiveTab('tiendas');
            }}
          />
        )}

        {activeTab === 'tiendas' && (
          <AdminTiendas
            stores={stores}
            isLoading={storesLoading}
            searchQuery={storesSearch}
            setSearchQuery={setStoresSearch}
            statusFilter={storesFilter}
            setStatusFilter={setStoresFilter}
            onRefresh={loadStores}
            onAddBalance={(st) => {
              setStoreForBalance(st);
              setBalanceMode('credit');
              setBalanceAmount(0);
              setBalanceBonus(0);
              setBalanceReason('');
            }}
            onManageSubscription={handleOpenSubscriptionModal}
            onSaveAdminNotes={handleSaveAdminNotes}
            onToggleStatus={(st) => {
              setStoreForToggle(st);
              setToggleReason('');
            }}
            onDeleteStore={(st) => setStoreForDelete(st)}
            initialSelectedStoreId={storeToInspect}
            onClearInitialSelectedStore={() => setStoreToInspect(null)}
          />
        )}

        {activeTab === 'recargas' && (
          <AdminRecargas
            recharges={recharges}
            isLoading={rechargesLoading}
            statusFilter={rechargesFilter}
            setStatusFilter={setRechargesFilter}
            onRefresh={loadRecharges}
            onViewReceipt={(url, title) => {
              setViewingReceiptUrl(url);
              setViewingReceiptTitle(title);
            }}
            onReview={(tx, isApprove) => {
              setTxForReview(tx);
              setReviewIsApprove(isApprove);
              setReviewNotes('');
              setReviewBadge('AVISO');
            }}
          />
        )}

        {activeTab === 'planes' && (
          <AdminPlanes
            plans={plans}
            isLoading={plansLoading}
            onRefresh={loadPlans}
            onEditPlan={(p) => {
              setPlanForEdit(p);
              setEditPlanData({ ...p });
            }}
          />
        )}

        {activeTab === 'novedades' && (
          <AdminNovedades
            newsList={newsList}
            isLoading={newsLoading}
            onRefresh={loadNews}
            onOpenCreate={() => setIsCreateNewsOpen(true)}
            onDeleteNews={(item) => setNewsToDelete(item)}
          />
        )}

        {activeTab === 'feedbacks' && (
          <AdminFeedbacks
            feedbacks={feedbacks}
            isLoading={feedbacksLoading}
            onRefresh={loadFeedbacks}
          />
        )}

        {activeTab === 'auditoria' && (
          <AdminAuditoria
            logs={auditLogs}
            isLoading={auditLogsLoading}
            onRefresh={loadAuditLogs}
            onToast={showToast}
            onAuditCompleted={() => {
              void loadAuditLogs();
              void loadMetrics();
              void loadStores();
            }}
          />
        )}

        {activeTab === 'configuracion' && (
          <AdminConfiguracion
            adminRole={adminRole}
            currentUserId={adminUser?.id}
            onToast={showToast}
          />
        )}

        {activeTab === 'chatbot' && (
          <AdminChatbot onToast={showToast} />
        )}
      </main>
      </DashboardLayout>

      {/* =========================================================================
          MODALES DE INTERACCIÓN ADMINISTRATIVA
          ========================================================================= */}

      {/* 1. Modal: Ajustar / Acreditar Saldo Manual (+/-) estilo Admin Clientes */}
      {storeForBalance && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs animate-fade-in">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-md max-h-[90dvh] overflow-y-auto animate-scale-up">
            <div className="px-5 pt-5 pb-3 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 text-base">
                  Ajustar saldo
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">{storeForBalance.businessName}</p>
              </div>
              <button
                onClick={() => setStoreForBalance(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 pb-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-800 block mb-2">
                  ¿Qué vas a hacer? <span className="text-emerald-600">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setBalanceMode('credit')}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      balanceMode === 'credit'
                        ? 'border-[#10b981] bg-[#ecfdf5] text-slate-900'
                        : 'border-slate-200 bg-[#f8fafc] text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        balanceMode === 'credit' ? 'border-[#1b4d3e]' : 'border-slate-300'
                      }`}
                    >
                      {balanceMode === 'credit' && (
                        <span className="w-2 h-2 rounded-full bg-[#1b4d3e]" />
                      )}
                    </span>
                    <span>Acreditar (+)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBalanceMode('debit');
                      setBalanceBonus(0);
                    }}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      balanceMode === 'debit'
                        ? 'border-rose-400 bg-rose-50/70 text-slate-900'
                        : 'border-slate-200 bg-[#f8fafc] text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        balanceMode === 'debit' ? 'border-rose-700' : 'border-slate-300'
                      }`}
                    >
                      {balanceMode === 'debit' && (
                        <span className="w-2 h-2 rounded-full bg-rose-700" />
                      )}
                    </span>
                    <span>Descontar (-)</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs bg-[#f8fafc] border border-slate-200/80 rounded-lg px-3.5 py-2">
                <span className="text-slate-500">Saldo actual:</span>
                <span className="font-bold font-mono text-slate-900">
                  S/ {Number(storeForBalance.balance || 0).toFixed(2)}
                </span>
              </div>

              <div className={balanceMode === 'credit' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1.5">
                    {balanceMode === 'credit' ? 'Monto (S/) *' : 'Monto a descontar (S/) *'}
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.10"
                    value={balanceAmount}
                    onChange={(e) => setBalanceAmount(Number(e.target.value))}
                    className="w-full px-3 py-2.5 md:text-sm bg-[#edf2f7] rounded-lg border border-transparent focus:border-slate-300 focus:bg-white text-slate-800 font-mono outline-none"
                  />
                </div>

                {balanceMode === 'credit' && (
                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-1.5">
                      Bono opcional (S/)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.10"
                      value={balanceBonus}
                      onChange={(e) => setBalanceBonus(Number(e.target.value))}
                      className="w-full px-3 py-2.5 md:text-sm bg-[#edf2f7] rounded-lg border border-transparent focus:border-slate-300 focus:bg-white text-slate-800 font-mono outline-none"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-800 block mb-1.5">
                  Motivo <span className="text-emerald-600">*</span>
                </label>
                <textarea
                  rows={2}
                  placeholder={
                    balanceMode === 'credit'
                      ? 'Ej: Bono promocional o recarga directa verificada...'
                      : 'Ej: Corrección de error de recarga o reembolso...'
                  }
                  value={balanceReason}
                  onChange={(e) => setBalanceReason(e.target.value)}
                  className="w-full px-3 py-2 md:text-xs bg-[#edf2f7] rounded-lg border border-transparent focus:border-slate-300 focus:bg-white text-slate-800 outline-none"
                />
              </div>

              {(() => {
                const current = Number(storeForBalance.balance || 0);
                const delta =
                  balanceMode === 'credit'
                    ? (Number(balanceAmount) || 0) + (Number(balanceBonus) || 0)
                    : -(Number(balanceAmount) || 0);
                const resulting = current + delta;
                return (
                  <div
                    className={`flex items-center justify-between text-xs rounded-lg px-3.5 py-2 border ${
                      resulting < 0
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-[#ecfdf5] border-emerald-200 text-emerald-900'
                    }`}
                  >
                    <span className="font-semibold">Saldo resultante:</span>
                    <span className="font-bold font-mono">S/ {resulting.toFixed(2)}</span>
                  </div>
                );
              })()}

              <button
                disabled={
                  isSubmittingBalance ||
                  balanceAmount <= 0 ||
                  !balanceReason.trim() ||
                  (balanceMode === 'debit' && balanceAmount > Number(storeForBalance.balance || 0))
                }
                onClick={handleConfirmAddBalance}
                className={`w-full py-2.5 px-4 text-xs font-bold text-white rounded-lg transition shadow-2xs disabled:opacity-50 cursor-pointer ${
                  balanceMode === 'credit'
                    ? 'bg-[#1b4d3e] hover:bg-[#164034]'
                    : 'bg-rose-700 hover:bg-rose-800'
                }`}
              >
                {isSubmittingBalance
                  ? 'Procesando...'
                  : balanceMode === 'credit'
                  ? 'Guardar acreditación'
                  : 'Confirmar descuento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Modal: Suspender / Activar Tienda */}
      {storeForToggle && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 w-full max-w-md max-h-[90dvh] overflow-y-auto animate-scale-up">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h4 className="font-bold text-slate-800 text-sm">
                {isAdminSuspendedStore(storeForToggle) ? 'Reactivar Tienda' : 'Suspender Tienda'}
              </h4>
              <button
                onClick={() => setStoreForToggle(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <p className="text-sm font-bold text-slate-900">{storeForToggle.businessName}</p>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Motivo de la acción:
                </label>
                <textarea
                  rows={2}
                  placeholder="Ej: Incumplimiento de términos o solicitud del comercio..."
                  value={toggleReason}
                  onChange={(e) => setToggleReason(e.target.value)}
                  className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800"
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-wrap justify-end gap-2">
              <button
                onClick={() => setStoreForToggle(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                disabled={isSubmittingToggle}
                onClick={handleConfirmToggleStatus}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-white rounded-lg transition shadow-2xs disabled:opacity-75 disabled:cursor-not-allowed ${
                  isAdminSuspendedStore(storeForToggle)
                    ? 'bg-[#164e43] hover:bg-[#123e35]'
                    : 'bg-rose-700 hover:bg-rose-800'
                }`}
              >
                {isSubmittingToggle ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : isAdminSuspendedStore(storeForToggle) ? (
                  'Reactivar'
                ) : (
                  'Suspender'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Modal: Eliminar Tienda */}
      {storeForDelete && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl border border-rose-200 w-full max-w-md max-h-[90dvh] overflow-y-auto animate-scale-up">
            <div className="p-4 border-b border-rose-100 flex items-center justify-between bg-rose-50">
              <h4 className="font-bold text-rose-900 text-sm">
                Confirmar Eliminación de Empresa
              </h4>
              <button
                onClick={() => setStoreForDelete(null)}
                className="p-1 rounded-lg text-rose-400 hover:text-rose-700 hover:bg-rose-200/50 transition"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <p className="text-sm font-bold text-slate-900">
                {storeForDelete.businessName} <span className="text-slate-500 font-normal">(/{storeForDelete.username})</span>
              </p>
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 space-y-1">
                <p className="font-bold flex items-center gap-1.5 text-rose-900">
                  ⚠️ Eliminación definitiva de empresa y usuario
                </p>
                <p className="text-xs text-rose-700 leading-relaxed">
                  Se eliminarán permanentemente todos los datos de la empresa (catálogo de productos, variantes, pedidos, visitas, chatbot de WhatsApp, conversaciones, saldo publicitario, comprobantes, horarios, cupones y suscripción) y la cuenta del usuario en el sistema y en Supabase Auth. No quedarán registros huérfanos.
                </p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-wrap justify-end gap-2">
              <button
                onClick={() => setStoreForDelete(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                disabled={isSubmittingDelete}
                onClick={handleConfirmDeleteStore}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition shadow-2xs disabled:opacity-50"
              >
                {isSubmittingDelete ? 'Eliminando...' : 'Eliminar Empresa y Usuario'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Modal: Visualización de Voucher */}
      {viewingReceiptUrl && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-2xs animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-100 max-w-lg w-full max-h-[90dvh] flex flex-col overflow-hidden animate-scale-up">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
              <h4 className="font-bold text-slate-800 text-sm">
                Comprobante: {viewingReceiptTitle}
              </h4>
              <button
                onClick={() => setViewingReceiptUrl(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 flex-1 min-h-0 max-h-[65dvh] overflow-auto flex items-center justify-center bg-slate-100/50">
              {resolvedViewingReceiptUrl || !isPrivateMediaUrl(viewingReceiptUrl) ? (
                <img
                  src={resolvedViewingReceiptUrl || viewingReceiptUrl}
                  alt="Comprobante de Pago"
                  className="max-h-[60dvh] max-w-full rounded-lg object-contain shadow-2xs"
                />
              ) : viewingReceiptStatus === 'expired' || viewingReceiptStatus === 'error' ? (
                <div className="py-12 text-xs text-slate-500">
                  Comprobante no disponible
                </div>
              ) : (
                <Skeleton className="w-56 h-72 rounded-xl my-4" />
              )}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-between items-center shrink-0">
              <a
                href={resolvedViewingReceiptUrl || viewingReceiptUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  if (isPrivateMediaUrl(viewingReceiptUrl)) {
                    e.preventDefault();
                    void triggerPrivateMediaAction(viewingReceiptUrl);
                  }
                }}
                className="text-xs font-bold text-[#164e43] hover:underline"
              >
                Abrir en pestaña nueva ↗
              </a>
              <button
                onClick={() => setViewingReceiptUrl(null)}
                className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Modal: Aprobar / Rechazar Recarga */}
      {txForReview && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 w-full max-w-md max-h-[90dvh] overflow-y-auto animate-scale-up">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h4 className="font-bold text-slate-800 text-sm">
                {reviewIsApprove ? 'Aprobar Recarga de Saldo' : 'Rechazar Comprobante de Recarga'}
              </h4>
              <button
                onClick={() => setTxForReview(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs space-y-1">
                <div>
                  <span className="text-slate-500">Comercio: </span>
                  <span className="font-bold text-slate-800">{txForReview.storeName}</span>
                </div>
                <div>
                  <span className="text-slate-500">Monto Solicitado: </span>
                  <span className="font-bold font-mono text-slate-800">
                    S/ {Number(txForReview.amount || 0).toFixed(2)}
                  </span>
                </div>
                {Number(txForReview.bonusAmount || 0) > 0 && (
                  <div>
                    <span className="text-slate-500">Bono: </span>
                    <span className="font-bold font-mono text-emerald-700">
                      + S/ {Number(txForReview.bonusAmount).toFixed(2)}
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-slate-500">Operación: </span>
                  <span className="font-mono text-slate-800">{txForReview.operationCode || 'N/A'}</span>
                </div>
              </div>

              {!reviewIsApprove && (
                <div className="p-2.5 rounded-lg bg-amber-50/80 border border-amber-200/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-900">
                      Etiqueta / Badge para Notificaciones:
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReviewBadge('AVISO')}
                        className={`px-2 py-0.5 rounded text-xs font-bold uppercase border transition cursor-pointer ${
                          reviewBadge === 'AVISO'
                            ? 'bg-purple-100 text-purple-900 border-purple-300 ring-2 ring-purple-400/40'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        AVISO
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewBadge('IMPORTANTE')}
                        className={`px-2 py-0.5 rounded text-xs font-bold uppercase border transition cursor-pointer ${
                          reviewBadge === 'IMPORTANTE'
                            ? 'bg-amber-100 text-amber-900 border-amber-300 ring-2 ring-amber-400/40'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        IMPORTANTE
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-amber-800 leading-tight">
                    📢 Se creará automáticamente un aviso en <b>Notificaciones</b> exclusivo para <b>{txForReview.storeName}</b> con la observación para que sepa por qué se rechazó.
                  </p>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Notas u Observaciones del Administrador:
                </label>
                <textarea
                  rows={2}
                  placeholder={
                    reviewIsApprove
                      ? 'Opcional: N° de confirmación interna o nota...'
                      : 'Motivo del rechazo (ej: Comprobante ilegible, monto no coincide...)'
                  }
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800"
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-wrap justify-end gap-2">
              <button
                onClick={() => setTxForReview(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                disabled={isSubmittingReview}
                onClick={handleConfirmReviewRecharge}
                className={`px-4 py-2 text-xs font-bold text-white rounded-lg transition shadow-2xs disabled:opacity-50 ${
                  reviewIsApprove
                    ? 'bg-[#164e43] hover:bg-[#123e35]'
                    : 'bg-rose-700 hover:bg-rose-800'
                }`}
              >
                {isSubmittingReview
                  ? 'Procesando...'
                  : reviewIsApprove
                  ? 'Confirmar Aprobación'
                  : 'Confirmar Rechazo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Modal: Editar Plan */}
      {planForEdit && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden animate-scale-up">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
              <h4 className="font-bold text-slate-800 text-sm">
                Editar Tarifas y Beneficios: {planForEdit.name}
              </h4>
              <button
                onClick={() => setPlanForEdit(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Nombre Público:</label>
                <input
                  type="text"
                  value={editPlanData.name || ''}
                  onChange={(e) => setEditPlanData({ ...editPlanData, name: e.target.value })}
                  className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Tarifa Mensual (S/):
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.10"
                    value={editPlanData.monthlyRatePEN ?? 0}
                    onChange={(e) =>
                      setEditPlanData({ ...editPlanData, monthlyRatePEN: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800 font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Límite de Productos (vacío = Sin límite):
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Sin límite"
                    value={editPlanData.productLimit ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const num = raw === '' ? null : Math.max(1, parseInt(raw, 10) || 1);
                      setEditPlanData({
                        ...editPlanData,
                        productLimit: num,
                        maxProducts: num === null ? 'Sin límite.' : `Hasta ${num} productos.`,
                      });
                    }}
                    className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800 font-mono"
                  />
                </div>
              </div>

              {planForEdit.planKey !== 'gratuito' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Total Trimestral (S/):
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.10"
                        value={editPlanData.trimestralTotalPricePEN ?? 0}
                        onChange={(e) =>
                          setEditPlanData({
                            ...editPlanData,
                            trimestralTotalPricePEN: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800 font-mono"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Descuento Trimestral (%):
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={editPlanData.trimestralDiscountPercent ?? 0}
                        onChange={(e) =>
                          setEditPlanData({
                            ...editPlanData,
                            trimestralDiscountPercent: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Total Anual (S/):
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.10"
                        value={editPlanData.anualTotalPricePEN ?? 0}
                        onChange={(e) =>
                          setEditPlanData({
                            ...editPlanData,
                            anualTotalPricePEN: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800 font-mono"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Descuento Anual (%):
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={editPlanData.anualDiscountPercent ?? 0}
                        onChange={(e) =>
                          setEditPlanData({
                            ...editPlanData,
                            anualDiscountPercent: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800 font-mono"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-wrap justify-end gap-2 shrink-0">
              <button
                onClick={() => setPlanForEdit(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                disabled={isSubmittingPlan}
                onClick={handleConfirmEditPlan}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition shadow-2xs disabled:opacity-75 disabled:cursor-not-allowed"
              >
                {isSubmittingPlan ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  'Guardar Cambios'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Modal: Crear Novedad */}
      {isCreateNewsOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 w-full max-w-md max-h-[90dvh] overflow-y-auto animate-scale-up">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <IoMegaphoneOutline className="w-5 h-5 text-[#164e43]" />
                <h4 className="font-bold text-slate-800 text-sm">
                  Publicar Nueva Novedad
                </h4>
              </div>
              <button
                onClick={() => setIsCreateNewsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Título del Comunicado:
                </label>
                <input
                  type="text"
                  placeholder="Ej: Nuevos métodos de pago con QR disponibles"
                  value={newNewsTitle}
                  onChange={(e) => setNewNewsTitle(e.target.value)}
                  className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700">
                      Etiqueta (Badge):
                    </label>
                    {NEWS_BADGE_CONFIG[newNewsBadge] && (
                      <span
                        className={`px-1.5 py-0.5 text-xs font-bold uppercase rounded border ${NEWS_BADGE_CONFIG[newNewsBadge].bg} ${NEWS_BADGE_CONFIG[newNewsBadge].text} ${NEWS_BADGE_CONFIG[newNewsBadge].border}`}
                      >
                        {newNewsBadge}
                      </span>
                    )}
                  </div>
                  <select
                    value={newNewsBadge}
                    onChange={(e) => setNewNewsBadge(e.target.value)}
                    className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800 font-bold"
                  >
                    {availableBadges.map((badge) => (
                      <option key={badge} value={badge}>
                        {badge} {NEWS_BADGE_CONFIG[badge]?.desc ? `• ${NEWS_BADGE_CONFIG[badge].desc}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Audiencia Objetivo:
                  </label>
                  <select
                    value={newNewsAudience}
                    onChange={(e) => setNewNewsAudience(e.target.value)}
                    className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800 font-medium"
                  >
                    <option value="todos">Todos los Planes</option>
                    {plans
                      .filter((p) => p.isActive !== false && String(p.planKey || '').toLowerCase() !== 'gratuito')
                      .map((p) => (
                        <option key={p.id} value={p.planKey}>
                          Solo {p.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Descripción / Contenido:
                </label>
                <textarea
                  rows={3}
                  placeholder="Escribe el mensaje o anuncio que verán los usuarios en su panel..."
                  value={newNewsDesc}
                  onChange={(e) => setNewNewsDesc(e.target.value)}
                  className="w-full px-3 py-2 md:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#164e43]/30 text-slate-800 leading-relaxed"
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-wrap justify-end gap-2">
              <button
                onClick={() => setIsCreateNewsOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                disabled={isSubmittingNews}
                onClick={handleConfirmCreateNews}
                className="px-4 py-2 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition shadow-2xs disabled:opacity-50"
              >
                {isSubmittingNews ? 'Publicando...' : 'Publicar Ahora'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Modal: Confirmar Eliminación de Novedad */}
      {newsToDelete && (
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-100 relative space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <IoMegaphoneOutline className="w-5 h-5 text-rose-600" />
                ¿Eliminar este comunicado?
              </h3>
              <button
                type="button"
                disabled={isDeletingNews}
                onClick={() => setNewsToDelete(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-md transition"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5">
              <div className="flex items-center gap-2">
                {(() => {
                  const cfg = NEWS_BADGE_CONFIG[newsToDelete.badge] || {
                    bg: 'bg-emerald-100',
                    text: 'text-emerald-800',
                    border: 'border-emerald-200',
                  };
                  return (
                    <span
                      className={`px-2 py-0.5 text-xs font-bold uppercase rounded border ${cfg.bg} ${cfg.text} ${cfg.border}`}
                    >
                      {newsToDelete.badge}
                    </span>
                  );
                })()}
                <span className="text-xs font-bold text-slate-800">{newsToDelete.title}</span>
              </div>
              <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                {newsToDelete.description}
              </p>
            </div>

            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              Esta novedad dejará de mostrarse en los catálogos y paneles de los usuarios. Esta acción no se puede deshacer.
            </p>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isDeletingNews}
                onClick={() => setNewsToDelete(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingNews}
                onClick={handleConfirmDeleteNews}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs sm:text-sm font-semibold transition shadow-xs cursor-pointer flex items-center gap-2 disabled:opacity-75"
              >
                {isDeletingNews ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Eliminando...</span>
                  </>
                ) : (
                  <span>Sí, eliminar</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 9. Modal: Gestionar Plan / Suscripción Manual estilo Admin Clientes */}
      {storeForSubscription && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs animate-fade-in">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-md max-h-[90dvh] overflow-y-auto animate-scale-up">
            <div className="px-5 pt-5 pb-3 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 text-base">
                  Gestionar plan
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">{storeForSubscription.businessName}</p>
              </div>
              <button
                onClick={() => setStoreForSubscription(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 pb-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1.5">Plan</label>
                  <select
                    value={subPlanName}
                    onChange={(e) => setSubPlanName(e.target.value)}
                    className="w-full px-3 py-2.5 md:text-xs bg-[#edf2f7] rounded-lg font-bold text-slate-800 outline-none border border-transparent focus:border-slate-300 focus:bg-white"
                  >
                    <option value="PLAN_GRATUITO">Plan Gratuito</option>
                    <option value="PLAN_INICIAL">Plan Inicial</option>
                    <option value="PLAN_COMERCIAL">Plan Comercial</option>
                    <option value="PLAN_PREMIUM">Plan Premium</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1.5">Ciclo</label>
                  <select
                    disabled={subPlanName === 'PLAN_GRATUITO'}
                    value={subBillingCycle}
                    onChange={(e) => setSubBillingCycle(e.target.value)}
                    className="w-full px-3 py-2.5 md:text-xs bg-[#edf2f7] rounded-lg font-semibold text-slate-800 outline-none border border-transparent focus:border-slate-300 focus:bg-white disabled:opacity-50"
                  >
                    <option value="mensual">Mensual</option>
                    <option value="trimestral">Trimestral</option>
                    <option value="anual">Anual</option>
                  </select>
                </div>
              </div>

              {subPlanName !== 'PLAN_GRATUITO' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <IoCalendarOutline className="w-4 h-4 text-slate-400" />
                      <span>Fecha de vencimiento</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={subIsActive}
                        onChange={(e) => setSubIsActive(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-[#1b4d3e] focus:ring-[#1b4d3e]"
                      />
                      <span>Activa</span>
                    </label>
                  </div>

                  <input
                    type="date"
                    value={subExpiryDate}
                    onChange={(e) => setSubExpiryDate(e.target.value)}
                    className="w-full px-3 py-2.5 md:text-xs bg-[#edf2f7] rounded-lg font-mono text-slate-800 outline-none border border-transparent focus:border-slate-300 focus:bg-white"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: '+15 días', days: 15 },
                      { label: '+1 mes', days: 30 },
                      { label: '+3 meses', days: 90 },
                      { label: '+1 año', days: 365 },
                    ].map((opt) => (
                      <button
                        key={opt.days}
                        type="button"
                        onClick={() => addDaysToSubExpiry(opt.days)}
                        className="px-2.5 py-1 text-xs font-bold text-[#1b4d3e] bg-[#ecfdf5] hover:bg-emerald-100 border border-[#10b981]/50 rounded-md transition cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-800 block mb-1.5">
                  Motivo (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej: Extensión comercial por pago directo o cortesía"
                  value={subReason}
                  onChange={(e) => setSubReason(e.target.value)}
                  className="w-full px-3 py-2.5 md:text-xs bg-[#edf2f7] rounded-lg text-slate-800 outline-none border border-transparent focus:border-slate-300 focus:bg-white"
                />
              </div>

              <button
                disabled={isSubmittingSub}
                onClick={handleConfirmSubscription}
                className="w-full py-2.5 px-4 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-lg transition shadow-2xs disabled:opacity-50 cursor-pointer"
              >
                {isSubmittingSub ? 'Guardando...' : 'Guardar plan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
