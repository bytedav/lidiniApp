import React, { useState, useEffect } from 'react';
import {
  IoShieldCheckmarkOutline,
  IoStorefrontOutline,
  IoReceiptOutline,
  IoLayersOutline,
  IoMegaphoneOutline,
  IoChatbubbleEllipsesOutline,
  IoAlertCircleOutline,
  IoArrowBackOutline,
  IoSettingsOutline,
  IoCalendarOutline,
  IoLogoWhatsapp,
} from '../../components/Icons';
import { DashboardLayout } from '../../components/Header';
import { notifyAction } from '../../components/ActionToast';
import { CANONICAL_PLAN_META, getCanonicalPlanMeta } from '../../utils/planMeta';
import { AdminShellSkeleton, Skeleton } from '../../components/Skeleton';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Checkbox } from '../../components/ui/checkbox';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { RadioGroup, RadioGroupItem } from '../../components/ui/radio-group';
import { Spinner } from '../../components/ui/spinner';
import { Textarea } from '../../components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';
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
import { createSessionSwrStore } from '../../lib/swrStorage';
import { hasBrowserAuthHints } from '../../services/storeService';

interface AdminPortalSwrSnapshot {
  isAdmin: boolean;
  adminUser: { id?: string; email?: string } | null;
  adminRole: string;
  metrics: SaaSMetrics;
  stores: AdminStoreItem[];
  recharges: any[];
  plans: AdminPlanItem[];
  newsList: AdminNewsItem[];
  feedbacks: AdminFeedbackItem[];
  auditLogs: AdminAuditLogItem[];
  availableBadges: string[];
}

const ADMIN_PORTAL_CACHE_KEY = 'portal';
const adminPortalSwrCache = createSessionSwrStore<AdminPortalSwrSnapshot>('admin-portal', {
  maxChars: 900_000,
});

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
  const cachedPortal = hasBrowserAuthHints() ? adminPortalSwrCache.get(ADMIN_PORTAL_CACHE_KEY) : undefined;

  // Estado de permisos y autenticación
  const [isCheckingAuth, setIsCheckingAuth] = useState(() => !cachedPortal);
  const [isAdmin, setIsAdmin] = useState(() => cachedPortal?.isAdmin ?? false);
  const [adminUser, setAdminUser] = useState<any>(() => cachedPortal?.adminUser ?? null);
  const [adminRole, setAdminRole] = useState<string>(() => cachedPortal?.adminRole ?? 'admin');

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
  const [metrics, setMetrics] = useState<SaaSMetrics>(() => cachedPortal?.metrics ?? EMPTY_SAAS_METRICS);
  const [storeToInspect, setStoreToInspect] = useState<string | null>(null);

  const [stores, setStores] = useState<AdminStoreItem[]>(() => cachedPortal?.stores ?? []);
  const [storesLoading, setStoresLoading] = useState(false);
  const [storesSearch, setStoresSearch] = useState('');
  const [storesFilter, setStoresFilter] = useState('todas');

  const [recharges, setRecharges] = useState<any[]>(() => cachedPortal?.recharges ?? []);
  const [rechargesLoading, setRechargesLoading] = useState(false);
  const [rechargesFilter, setRechargesFilter] = useState('pendientes');

  const [plans, setPlans] = useState<AdminPlanItem[]>(() => cachedPortal?.plans ?? []);
  const [plansLoading, setPlansLoading] = useState(false);

  const [newsList, setNewsList] = useState<AdminNewsItem[]>(() => cachedPortal?.newsList ?? []);
  const [newsLoading, setNewsLoading] = useState(false);

  const [feedbacks, setFeedbacks] = useState<AdminFeedbackItem[]>(() => cachedPortal?.feedbacks ?? []);
  const [feedbacksLoading, setFeedbacksLoading] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>(() => cachedPortal?.auditLogs ?? []);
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

  // 1. Verificación inicial de rol (silenciosa si ya hay snapshot válido en esta pestaña)
  useEffect(() => {
    const verifyAuth = async () => {
      if (!cachedPortal) setIsCheckingAuth(true);
      const authRes = await checkIsAdmin();
      if (!authRes.user) {
        adminPortalSwrCache.clear();
        onNavigateToLogin();
        return;
      }

      if (!authRes.isAdmin) {
        adminPortalSwrCache.clear();
      }
      setIsAdmin(authRes.isAdmin);
      setAdminUser(authRes.user);
      setAdminRole(authRes.role || 'user');
      setIsCheckingAuth(false);
    };

    verifyAuth();
  }, []);

  useEffect(() => {
    if (!isAdmin || !adminUser?.id) return;
    adminPortalSwrCache.set(ADMIN_PORTAL_CACHE_KEY, {
      isAdmin: true,
      adminUser: { id: adminUser.id, email: adminUser.email },
      adminRole,
      metrics,
      stores: !storesSearch && storesFilter === 'todas' ? stores.slice(0, 150) : cachedPortal?.stores ?? [],
      recharges: rechargesFilter === 'pendientes' ? recharges.slice(0, 100) : cachedPortal?.recharges ?? [],
      plans,
      newsList: newsList.slice(0, 80),
      feedbacks: feedbacks.slice(0, 100),
      auditLogs: auditLogs.slice(0, 100),
      availableBadges,
    });
  }, [
    isAdmin,
    adminUser,
    adminRole,
    metrics,
    stores,
    storesSearch,
    storesFilter,
    recharges,
    rechargesFilter,
    plans,
    newsList,
    feedbacks,
    auditLogs,
    availableBadges,
  ]);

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

    const computedStoreLimit: number | null =
      editPlanData.storeLimit === undefined ? (targetPlan.storeLimit ?? null) : editPlanData.storeLimit;

    const {
      trimestralMonthlyRatePEN: _tm,
      anualMonthlyRatePEN: _am,
      ...restPlanData
    } = editPlanData;

    const payload = {
      ...restPlanData,
      productLimit: computedLimit,
      storeLimit: computedStoreLimit,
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
                storeLimit: computedStoreLimit,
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
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md shadow-md p-6 text-center space-y-4">
          <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto border border-rose-100">
            <IoAlertCircleOutline className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-900">Acceso No Autorizado</h2>
            <p className="text-xs text-slate-500 mt-1">{adminUser?.email}</p>
          </div>
          <div className="pt-2 flex flex-col gap-2">
            <Button onClick={onNavigateToCatalog} className="w-full">
              <IoArrowBackOutline className="w-4 h-4" />
              <span>Volver a Mi Tienda / Catálogo</span>
            </Button>
            <Button variant="outline" onClick={onLogout} className="w-full">
              Cerrar Sesión
            </Button>
          </div>
        </Card>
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
    <div className="min-h-screen flex flex-col bg-background text-slate-800 overflow-x-clip">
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
          className={`w-full max-w-[1480px] mx-auto px-3.5 sm:px-5 pb-12 ${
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
      <Dialog open={Boolean(storeForBalance)} onOpenChange={(open) => !open && setStoreForBalance(null)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto p-5 gap-4">
          {storeForBalance && (
            <>
              <DialogHeader className="pr-8">
                <DialogTitle className="text-base">Ajustar saldo</DialogTitle>
                <DialogDescription>{storeForBalance.businessName}</DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div>
                  <Label className="text-xs font-bold text-slate-800 block mb-2">
                    ¿Qué vas a hacer? <span className="text-emerald-600">*</span>
                  </Label>
                  <RadioGroup
                    value={balanceMode}
                    onValueChange={(val) => {
                      const next = val as 'credit' | 'debit';
                      setBalanceMode(next);
                      if (next === 'debit') setBalanceBonus(0);
                    }}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                  >
                    <Label
                      htmlFor="admin-balance-credit"
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                        balanceMode === 'credit'
                          ? 'border-[#10b981] bg-[#ecfdf5] text-slate-900'
                          : 'border-slate-200 bg-slate-50/75 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <RadioGroupItem id="admin-balance-credit" value="credit" />
                      <span>Acreditar (+)</span>
                    </Label>
                    <Label
                      htmlFor="admin-balance-debit"
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                        balanceMode === 'debit'
                          ? 'border-rose-400 bg-rose-50/70 text-slate-900'
                          : 'border-slate-200 bg-slate-50/75 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <RadioGroupItem id="admin-balance-debit" value="debit" />
                      <span>Descontar (-)</span>
                    </Label>
                  </RadioGroup>
                </div>

                <div className="flex items-center justify-between text-xs bg-slate-50/75 border border-slate-200/80 rounded-xl px-3.5 py-2">
                  <span className="text-slate-500">Saldo actual:</span>
                  <span className="font-bold font-mono text-slate-900">
                    S/ {Number(storeForBalance.balance || 0).toFixed(2)}
                  </span>
                </div>

                <div className={balanceMode === 'credit' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                  <div>
                    <Label className="text-xs font-bold text-slate-800 block mb-1.5">
                      {balanceMode === 'credit' ? 'Monto (S/) *' : 'Monto a descontar (S/) *'}
                    </Label>
                    <Input
                      type="number"
                      min="0.01"
                      step="0.10"
                      value={balanceAmount}
                      onChange={(e) => setBalanceAmount(Number(e.target.value))}
                      className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono"
                    />
                  </div>

                  {balanceMode === 'credit' && (
                    <div>
                      <Label className="text-xs font-bold text-slate-800 block mb-1.5">
                        Bono opcional (S/)
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.10"
                        value={balanceBonus}
                        onChange={(e) => setBalanceBonus(Number(e.target.value))}
                        className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <Label className="text-xs font-bold text-slate-800 block mb-1.5">
                    Motivo <span className="text-emerald-600">*</span>
                  </Label>
                  <Textarea
                    rows={2}
                    placeholder={
                      balanceMode === 'credit'
                        ? 'Ej: Bono promocional o recarga directa verificada...'
                        : 'Ej: Corrección de error de recarga o reembolso...'
                    }
                    value={balanceReason}
                    onChange={(e) => setBalanceReason(e.target.value)}
                    className="min-h-[64px] bg-[#edf2f7] border-transparent focus-visible:bg-white text-xs"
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
                      className={`flex items-center justify-between text-xs rounded-xl px-3.5 py-2 border ${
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

                <Button
                  type="button"
                  variant={balanceMode === 'credit' ? 'default' : 'destructive'}
                  disabled={
                    isSubmittingBalance ||
                    balanceAmount <= 0 ||
                    !balanceReason.trim() ||
                    (balanceMode === 'debit' && balanceAmount > Number(storeForBalance.balance || 0))
                  }
                  onClick={handleConfirmAddBalance}
                  className="w-full"
                >
                  {isSubmittingBalance
                    ? 'Procesando...'
                    : balanceMode === 'credit'
                    ? 'Guardar acreditación'
                    : 'Confirmar descuento'}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 2. Modal: Suspender / Activar Tienda */}
      <Dialog open={Boolean(storeForToggle)} onOpenChange={(open) => !open && setStoreForToggle(null)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto p-0 gap-0">
          {storeForToggle && (
            <>
              <DialogHeader className="p-4 pr-10 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
                <DialogTitle className="text-sm">
                  {isAdminSuspendedStore(storeForToggle) ? 'Reactivar Tienda' : 'Suspender Tienda'}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Cambiar estado operativo de {storeForToggle.businessName}
                </DialogDescription>
              </DialogHeader>

              <div className="p-4 space-y-3">
                <p className="text-sm font-bold text-slate-900">{storeForToggle.businessName}</p>
                <div>
                  <Label className="text-xs font-bold text-slate-700 block mb-1">
                    Motivo de la acción:
                  </Label>
                  <Textarea
                    rows={2}
                    placeholder="Ej: Incumplimiento de términos o solicitud del comercio..."
                    value={toggleReason}
                    onChange={(e) => setToggleReason(e.target.value)}
                    className="min-h-[64px] bg-slate-50 text-xs"
                  />
                </div>
              </div>

              <DialogFooter className="p-4 bg-slate-50 border-t border-slate-100 rounded-b-2xl gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setStoreForToggle(null)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={isAdminSuspendedStore(storeForToggle) ? 'default' : 'destructive'}
                  disabled={isSubmittingToggle}
                  onClick={handleConfirmToggleStatus}
                >
                  {isSubmittingToggle ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Guardando...</span>
                    </>
                  ) : isAdminSuspendedStore(storeForToggle) ? (
                    'Reactivar'
                  ) : (
                    'Suspender'
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 3. Modal: Eliminar Tienda */}
      <AlertDialog open={Boolean(storeForDelete)} onOpenChange={(open) => !open && setStoreForDelete(null)}>
        <AlertDialogContent className="max-w-md border-rose-200 p-0 gap-0 overflow-hidden">
          {storeForDelete && (
            <>
              <AlertDialogHeader className="p-4 border-b border-rose-100 bg-rose-50">
                <AlertDialogTitle className="text-rose-900 text-sm">
                  Confirmar Eliminación de Empresa
                </AlertDialogTitle>
                <AlertDialogDescription className="sr-only">
                  Eliminación definitiva de {storeForDelete.businessName}
                </AlertDialogDescription>
              </AlertDialogHeader>

              <div className="p-4 space-y-3">
                <p className="text-sm font-bold text-slate-900">
                  {storeForDelete.businessName}{' '}
                  <span className="text-slate-500 font-normal">(/{storeForDelete.username})</span>
                </p>
                <Alert variant="destructive" className="p-3 bg-rose-50 border-rose-200 rounded-xl text-rose-800">
                  <AlertTitle className="col-span-full text-xs font-bold text-rose-900">
                    ⚠️ Eliminación definitiva de empresa y usuario
                  </AlertTitle>
                  <AlertDescription className="col-span-full text-xs text-rose-700 leading-relaxed">
                    Se eliminarán permanentemente todos los datos de la empresa (catálogo de productos, variantes, pedidos, visitas, chatbot de WhatsApp, conversaciones, saldo publicitario, comprobantes, horarios, cupones y suscripción) y la cuenta del usuario en el sistema y en Supabase Auth. No quedarán registros huérfanos.
                  </AlertDescription>
                </Alert>
              </div>

              <AlertDialogFooter className="p-4 bg-slate-50 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSubmittingDelete}
                  onClick={() => setStoreForDelete(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isSubmittingDelete}
                  onClick={handleConfirmDeleteStore}
                >
                  {isSubmittingDelete ? 'Eliminando...' : 'Eliminar Empresa y Usuario'}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      {/* 4. Modal: Visualización de Voucher */}
      <Dialog open={Boolean(viewingReceiptUrl)} onOpenChange={(open) => !open && setViewingReceiptUrl(null)}>
        <DialogContent className="max-w-lg max-h-[90dvh] flex flex-col p-0 gap-0 overflow-hidden">
          {viewingReceiptUrl && (
            <>
              <DialogHeader className="p-4 pr-10 border-b border-slate-100 bg-slate-50 shrink-0">
                <DialogTitle className="text-sm truncate">Comprobante: {viewingReceiptTitle}</DialogTitle>
                <DialogDescription className="sr-only">Vista previa del comprobante de pago</DialogDescription>
              </DialogHeader>

              <div className="p-4 flex-1 min-h-0 max-h-[65dvh] overflow-auto flex items-center justify-center bg-slate-100/50">
                {resolvedViewingReceiptUrl || !isPrivateMediaUrl(viewingReceiptUrl) ? (
                  <img
                    src={resolvedViewingReceiptUrl || viewingReceiptUrl}
                    alt="Comprobante de Pago"
                    className="max-h-[60dvh] max-w-full rounded-lg object-contain shadow-2xs"
                  />
                ) : viewingReceiptStatus === 'expired' || viewingReceiptStatus === 'error' ? (
                  <div className="py-12 text-xs text-slate-500">Comprobante no disponible</div>
                ) : (
                  <Skeleton className="w-56 h-72 rounded-xl my-4" />
                )}
              </div>

              <DialogFooter className="p-3 bg-slate-50 border-t border-slate-100 flex-row justify-between items-center shrink-0 sm:justify-between">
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
                <Button type="button" variant="outline" size="xs" onClick={() => setViewingReceiptUrl(null)}>
                  Cerrar
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 5. Modal: Aprobar / Rechazar Recarga */}
      <Dialog open={Boolean(txForReview)} onOpenChange={(open) => !open && setTxForReview(null)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto p-0 gap-0">
          {txForReview && (
            <>
              <DialogHeader className="p-4 pr-10 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
                <DialogTitle className="text-sm">
                  {reviewIsApprove ? 'Aprobar Recarga de Saldo' : 'Rechazar Comprobante de Recarga'}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Revisión de recarga para {txForReview.storeName}
                </DialogDescription>
              </DialogHeader>

              <div className="p-4 space-y-3">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs space-y-1">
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
                  <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-900">
                        Etiqueta / Badge para Notificaciones:
                      </span>
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="xs"
                          variant={reviewBadge === 'AVISO' ? 'secondary' : 'outline'}
                          onClick={() => setReviewBadge('AVISO')}
                          className={
                            reviewBadge === 'AVISO'
                              ? 'bg-purple-100 text-purple-900 border border-purple-300'
                              : ''
                          }
                        >
                          AVISO
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant={reviewBadge === 'IMPORTANTE' ? 'secondary' : 'outline'}
                          onClick={() => setReviewBadge('IMPORTANTE')}
                          className={
                            reviewBadge === 'IMPORTANTE'
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : ''
                          }
                        >
                          IMPORTANTE
                        </Button>
                      </div>
                    </div>
                    <p className="text-xs text-amber-800 leading-tight">
                      📢 Se creará automáticamente un aviso en <b>Notificaciones</b> exclusivo para <b>{txForReview.storeName}</b> con la observación para que sepa por qué se rechazó.
                    </p>
                  </div>
                )}

                <div>
                  <Label className="text-xs font-bold text-slate-700 block mb-1">
                    Notas u Observaciones del Administrador:
                  </Label>
                  <Textarea
                    rows={2}
                    placeholder={
                      reviewIsApprove
                        ? 'Opcional: N° de confirmación interna o nota...'
                        : 'Motivo del rechazo (ej: Comprobante ilegible, monto no coincide...)'
                    }
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    className="min-h-[64px] bg-slate-50 text-xs"
                  />
                </div>
              </div>

              <DialogFooter className="p-4 bg-slate-50 border-t border-slate-100 rounded-b-2xl gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setTxForReview(null)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={reviewIsApprove ? 'default' : 'destructive'}
                  disabled={isSubmittingReview}
                  onClick={handleConfirmReviewRecharge}
                >
                  {isSubmittingReview
                    ? 'Procesando...'
                    : reviewIsApprove
                    ? 'Confirmar Aprobación'
                    : 'Confirmar Rechazo'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 6. Modal: Editar Plan */}
      <Dialog open={Boolean(planForEdit)} onOpenChange={(open) => !open && setPlanForEdit(null)}>
        <DialogContent className="max-w-lg max-h-[90dvh] flex flex-col p-0 gap-0 overflow-hidden">
          {planForEdit && (
            <>
              <DialogHeader className="p-4 pr-10 border-b border-slate-100 bg-slate-50 shrink-0">
                <DialogTitle className="text-sm flex items-center gap-2 flex-wrap">
                  <span>Editar Tarifas y Beneficios:</span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wider uppercase ${getCanonicalPlanMeta(planForEdit.planKey).badgeClass}`}>
                    {getCanonicalPlanMeta(planForEdit.planKey).name}
                  </span>
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Configuración de precios y límites del plan {getCanonicalPlanMeta(planForEdit.planKey).name}
                </DialogDescription>
              </DialogHeader>

              <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto">
                <div>
                  <Label className="text-xs font-bold text-slate-700 block mb-1">Nombre Público:</Label>
                  <Input
                    type="text"
                    value={editPlanData.name || ''}
                    onChange={(e) => setEditPlanData({ ...editPlanData, name: e.target.value })}
                    className="bg-slate-50 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-bold text-slate-700 block mb-1">
                      Tarifa Mensual (S/):
                    </Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.10"
                      value={editPlanData.monthlyRatePEN ?? 0}
                      onChange={(e) =>
                        setEditPlanData({ ...editPlanData, monthlyRatePEN: Number(e.target.value) })
                      }
                      className="bg-slate-50 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-bold text-slate-700 block mb-1">
                      Límite de Productos (vacío = Sin límite):
                    </Label>
                    <Input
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
                      className="bg-slate-50 font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-bold text-slate-700 block mb-1">
                    Límite de Negocios por Usuario (vacío = Sin límite):
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    placeholder="Sin límite"
                    value={editPlanData.storeLimit ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const num = raw === '' ? null : Math.max(1, parseInt(raw, 10) || 1);
                      setEditPlanData({
                        ...editPlanData,
                        storeLimit: num,
                      });
                    }}
                    className="bg-slate-50 font-mono text-xs"
                  />
                </div>

                {planForEdit.planKey !== 'gratuito' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs font-bold text-slate-700 block mb-1">
                          Total Trimestral (S/):
                        </Label>
                        <Input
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
                          className="bg-slate-50 font-mono text-xs"
                        />
                      </div>

                      <div>
                        <Label className="text-xs font-bold text-slate-700 block mb-1">
                          Descuento Trimestral (%):
                        </Label>
                        <Input
                          type="number"
                          min="0"
                          value={editPlanData.trimestralDiscountPercent ?? 0}
                          onChange={(e) =>
                            setEditPlanData({
                              ...editPlanData,
                              trimestralDiscountPercent: Number(e.target.value),
                            })
                          }
                          className="bg-slate-50 font-mono text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs font-bold text-slate-700 block mb-1">
                          Total Anual (S/):
                        </Label>
                        <Input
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
                          className="bg-slate-50 font-mono text-xs"
                        />
                      </div>

                      <div>
                        <Label className="text-xs font-bold text-slate-700 block mb-1">
                          Descuento Anual (%):
                        </Label>
                        <Input
                          type="number"
                          min="0"
                          value={editPlanData.anualDiscountPercent ?? 0}
                          onChange={(e) =>
                            setEditPlanData({
                              ...editPlanData,
                              anualDiscountPercent: Number(e.target.value),
                            })
                          }
                          className="bg-slate-50 font-mono text-xs"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              <DialogFooter className="p-4 bg-slate-50 border-t border-slate-100 shrink-0 gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setPlanForEdit(null)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isSubmittingPlan}
                  onClick={handleConfirmEditPlan}
                >
                  {isSubmittingPlan ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    'Guardar Cambios'
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 7. Modal: Crear Novedad */}
      <Dialog open={isCreateNewsOpen} onOpenChange={(open) => !open && setIsCreateNewsOpen(false)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto p-0 gap-0">
          <DialogHeader className="p-4 pr-10 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
            <DialogTitle className="text-sm flex items-center gap-2">
              <IoMegaphoneOutline className="w-5 h-5 text-[#164e43]" />
              <span>Publicar Nueva Novedad</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Crear un comunicado visible para los comercios
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 space-y-3">
            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-1">
                Título del Comunicado:
              </Label>
              <Input
                type="text"
                placeholder="Ej: Nuevos métodos de pago con QR disponibles"
                value={newNewsTitle}
                onChange={(e) => setNewNewsTitle(e.target.value)}
                className="bg-slate-50 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <Label className="text-xs font-bold text-slate-700">Etiqueta (Badge):</Label>
                  {NEWS_BADGE_CONFIG[newNewsBadge] && (
                    <Badge
                      size="xs"
                      className={`uppercase rounded border ${NEWS_BADGE_CONFIG[newNewsBadge].bg} ${NEWS_BADGE_CONFIG[newNewsBadge].text} ${NEWS_BADGE_CONFIG[newNewsBadge].border}`}
                    >
                      {newNewsBadge}
                    </Badge>
                  )}
                </div>
                <Select value={newNewsBadge} onValueChange={setNewNewsBadge}>
                  <SelectTrigger className="bg-slate-50 font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableBadges.map((badge) => (
                      <SelectItem key={badge} value={badge}>
                        {badge} {NEWS_BADGE_CONFIG[badge]?.desc ? `• ${NEWS_BADGE_CONFIG[badge].desc}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-bold text-slate-700 block mb-1">
                  Audiencia Objetivo:
                </Label>
                <Select value={newNewsAudience} onValueChange={setNewNewsAudience}>
                  <SelectTrigger className="bg-slate-50 font-medium">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos los Planes</SelectItem>
                    {plans
                      .filter((p) => p.isActive !== false && String(p.planKey || '').toLowerCase() !== 'gratuito')
                      .map((p) => {
                        const meta = getCanonicalPlanMeta(p.planKey);
                        return (
                          <SelectItem key={p.id} value={p.planKey}>
                            <span className="inline-flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                              <span>Solo {meta.name}</span>
                            </span>
                          </SelectItem>
                        );
                      })}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-1">
                Descripción / Contenido:
              </Label>
              <Textarea
                rows={3}
                placeholder="Escribe el mensaje o anuncio que verán los usuarios en su panel..."
                value={newNewsDesc}
                onChange={(e) => setNewNewsDesc(e.target.value)}
                className="bg-slate-50 text-xs leading-relaxed"
              />
            </div>
          </div>

          <DialogFooter className="p-4 bg-slate-50 border-t border-slate-100 rounded-b-2xl gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateNewsOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={isSubmittingNews} onClick={handleConfirmCreateNews}>
              {isSubmittingNews ? 'Publicando...' : 'Publicar Ahora'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 8. Modal: Confirmar Eliminación de Novedad */}
      <AlertDialog open={Boolean(newsToDelete)} onOpenChange={(open) => !open && !isDeletingNews && setNewsToDelete(null)}>
        <AlertDialogContent className="max-w-md p-6">
          {newsToDelete && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2 text-base">
                  <IoMegaphoneOutline className="w-5 h-5 text-rose-600" />
                  <span>¿Eliminar este comunicado?</span>
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs sm:text-sm text-slate-500">
                  Esta novedad dejará de mostrarse en los catálogos y paneles de los usuarios. Esta acción no se puede deshacer.
                </AlertDialogDescription>
              </AlertDialogHeader>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5">
                <div className="flex items-center gap-2">
                  {(() => {
                    const cfg = NEWS_BADGE_CONFIG[newsToDelete.badge] || {
                      bg: 'bg-emerald-100',
                      text: 'text-emerald-800',
                      border: 'border-emerald-200',
                    };
                    return (
                      <Badge
                        size="xs"
                        className={`uppercase rounded border ${cfg.bg} ${cfg.text} ${cfg.border}`}
                      >
                        {newsToDelete.badge}
                      </Badge>
                    );
                  })()}
                  <span className="text-xs font-bold text-slate-800">{newsToDelete.title}</span>
                </div>
                <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                  {newsToDelete.description}
                </p>
              </div>

              <AlertDialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isDeletingNews}
                  onClick={() => setNewsToDelete(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isDeletingNews}
                  onClick={handleConfirmDeleteNews}
                >
                  {isDeletingNews ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Eliminando...</span>
                    </>
                  ) : (
                    <span>Sí, eliminar</span>
                  )}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      {/* 9. Modal: Gestionar Plan / Suscripción Manual estilo Admin Clientes */}
      <Dialog open={Boolean(storeForSubscription)} onOpenChange={(open) => !open && setStoreForSubscription(null)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto p-5 gap-4">
          {storeForSubscription && (
            <>
              <DialogHeader className="pr-8">
                <DialogTitle className="text-base">Gestionar plan</DialogTitle>
                <DialogDescription>{storeForSubscription.businessName}</DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-bold text-slate-800 block mb-1.5">Plan</Label>
                    <Select value={subPlanName} onValueChange={setSubPlanName}>
                      <SelectTrigger className="bg-[#edf2f7] border-transparent font-bold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PLAN_GRATUITO">
                          <span className="inline-flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${CANONICAL_PLAN_META.gratuito.dotClass}`} />
                            <span>{CANONICAL_PLAN_META.gratuito.name}</span>
                          </span>
                        </SelectItem>
                        <SelectItem value="PLAN_INICIAL">
                          <span className="inline-flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${CANONICAL_PLAN_META.inicial.dotClass}`} />
                            <span>{CANONICAL_PLAN_META.inicial.name}</span>
                          </span>
                        </SelectItem>
                        <SelectItem value="PLAN_COMERCIAL">
                          <span className="inline-flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${CANONICAL_PLAN_META.comercial.dotClass}`} />
                            <span>{CANONICAL_PLAN_META.comercial.name}</span>
                          </span>
                        </SelectItem>
                        <SelectItem value="PLAN_PREMIUM">
                          <span className="inline-flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${CANONICAL_PLAN_META.premium.dotClass}`} />
                            <span>{CANONICAL_PLAN_META.premium.name}</span>
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-xs font-bold text-slate-800 block mb-1.5">Ciclo</Label>
                    <Select
                      disabled={subPlanName === 'PLAN_GRATUITO'}
                      value={subBillingCycle}
                      onValueChange={setSubBillingCycle}
                    >
                      <SelectTrigger className="bg-[#edf2f7] border-transparent font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mensual">Mensual</SelectItem>
                        <SelectItem value="trimestral">Trimestral</SelectItem>
                        <SelectItem value="anual">Anual</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {subPlanName !== 'PLAN_GRATUITO' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <IoCalendarOutline className="w-4 h-4 text-slate-400" />
                        <span>Fecha de vencimiento</span>
                      </Label>
                      <Label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                        <Checkbox
                          checked={subIsActive}
                          onCheckedChange={(checked) => setSubIsActive(Boolean(checked))}
                        />
                        <span>Activa</span>
                      </Label>
                    </div>

                    <Input
                      type="date"
                      value={subExpiryDate}
                      onChange={(e) => setSubExpiryDate(e.target.value)}
                      className="bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-xs"
                    />

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: '+15 días', days: 15 },
                        { label: '+1 mes', days: 30 },
                        { label: '+3 meses', days: 90 },
                        { label: '+1 año', days: 365 },
                      ].map((opt) => (
                        <Button
                          key={opt.days}
                          type="button"
                          variant="soft"
                          size="xs"
                          onClick={() => addDaysToSubExpiry(opt.days)}
                        >
                          {opt.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <Label className="text-xs font-bold text-slate-800 block mb-1.5">
                    Motivo (opcional)
                  </Label>
                  <Input
                    type="text"
                    placeholder="Ej: Extensión comercial por pago directo o cortesía"
                    value={subReason}
                    onChange={(e) => setSubReason(e.target.value)}
                    className="bg-[#edf2f7] border-transparent focus-visible:bg-white text-xs"
                  />
                </div>

                <Button
                  type="button"
                  disabled={isSubmittingSub}
                  onClick={handleConfirmSubscription}
                  className="w-full"
                >
                  {isSubmittingSub ? 'Guardando...' : 'Guardar plan'}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
