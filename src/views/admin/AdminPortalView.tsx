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
  IoAddOutline,
  IoChevronUpOutline,
  IoChevronDownOutline,
  IoTrashOutline,
  IoCreateOutline,
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoRocketOutline,
  IoNewspaperOutline,
  IoVideocamOutline,
} from '../../components/Icons';
import { DashboardLayout } from '../../components/Header';
import { notifyAction } from '../../components/ActionToast';
import { CANONICAL_PLAN_META, getCanonicalPlanMeta } from '../../utils/planMeta';
import { formatPriceNumber } from '../../utils/formatMoney';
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
import { Switch } from '../../components/ui/switch';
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
  fetchAdminAnnouncements,
  saveAdminAnnouncement,
  deleteAdminAnnouncement,
  fetchAdminBlogData,
  saveAdminBlogPost,
  deleteAdminBlogPost,
  saveAdminBlogCategory,
  deleteAdminBlogCategory,
  fetchAdminTutorialsData,
  saveAdminTutorial,
  deleteAdminTutorial,
  saveAdminTutorialCategory,
  deleteAdminTutorialCategory,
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
  updateAdminNews,
  deleteAdminNews,
  deleteAdminFeedback,
  bulkToggleStoresStatus,
  sendAdminStoreNotice,
  updateStoreModulesByAdmin,
  fetchNewsBadgesFromDB,
  DEFAULT_NEWS_BADGES,
  NEWS_BADGE_CONFIG,
  EMPTY_SAAS_METRICS,
  SaaSMetrics,
  AdminStoreItem,
  AdminPlanItem,
  AdminContentCategory,
  AdminNewsItem,
  AdminAnnouncementItem,
  AdminBlogPost,
  AdminTutorialItem,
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
import { AdminAnuncios } from './AdminAnuncios';
import { AdminBlog } from './AdminBlog';
import { AdminTutoriales } from './AdminTutoriales';
import { AdminFeedbacks } from './AdminFeedbacks';
import { AdminAuditoria } from './AdminAuditoria';
import { AdminConfiguracion } from './AdminConfiguracion';
import { AdminChatbot } from './AdminChatbot';

import { adminPathFromTab, type AdminStoreSection, AdminTabId } from '../../routing/dashboardRoutes';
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
  announcementsList?: AdminAnnouncementItem[];
  blogPostsList?: AdminBlogPost[];
  blogCategories?: AdminContentCategory[];
  tutorialsList?: AdminTutorialItem[];
  tutorialCategories?: AdminContentCategory[];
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
  selectedStoreId?: string | null;
  selectedStoreSection?: AdminStoreSection | null;
  onStoreRouteChange?: (storeId: string | null, section?: AdminStoreSection | null) => void;
}

export const AdminPortalView: React.FC<AdminPortalViewProps> = ({
  onNavigateToCatalog,
  onNavigateToLogin,
  onLogout,
  activeTab: controlledActiveTab,
  onTabChange,
  selectedStoreId: controlledStoreId,
  selectedStoreSection: controlledStoreSection,
  onStoreRouteChange,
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
  const [storesPlanFilter, setStoresPlanFilter] = useState('todos');

  const [recharges, setRecharges] = useState<any[]>(() => cachedPortal?.recharges ?? []);
  const [rechargesLoading, setRechargesLoading] = useState(false);
  const [rechargesFilter, setRechargesFilter] = useState('pendientes');

  const [plans, setPlans] = useState<AdminPlanItem[]>(() => cachedPortal?.plans ?? []);
  const [plansLoading, setPlansLoading] = useState(false);

  const [newsList, setNewsList] = useState<AdminNewsItem[]>(() => cachedPortal?.newsList ?? []);
  const [newsLoading, setNewsLoading] = useState(false);

  const [announcementsList, setAnnouncementsList] = useState<AdminAnnouncementItem[]>(
    () => cachedPortal?.announcementsList ?? []
  );
  const [announcementsLoading, setAnnouncementsLoading] = useState(false);

  const [blogPostsList, setBlogPostsList] = useState<AdminBlogPost[]>(
    () => cachedPortal?.blogPostsList ?? []
  );
  const [blogCategories, setBlogCategories] = useState<AdminContentCategory[]>(
    () => cachedPortal?.blogCategories ?? []
  );
  const [blogLoading, setBlogLoading] = useState(false);

  const [tutorialsList, setTutorialsList] = useState<AdminTutorialItem[]>(
    () => cachedPortal?.tutorialsList ?? []
  );
  const [tutorialCategories, setTutorialCategories] = useState<AdminContentCategory[]>(
    () => cachedPortal?.tutorialCategories ?? []
  );
  const [tutorialsLoading, setTutorialsLoading] = useState(false);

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
  const [newPlanFeatureText, setNewPlanFeatureText] = useState('');
  const [isSubmittingPlan, setIsSubmittingPlan] = useState(false);

  // 7. Crear / Editar Novedad del Software
  const [isCreateNewsOpen, setIsCreateNewsOpen] = useState(false);
  const [editingNews, setEditingNews] = useState<AdminNewsItem | null>(null);
  const [availableBadges, setAvailableBadges] = useState<string[]>(DEFAULT_NEWS_BADGES);
  const [newNewsTitle, setNewNewsTitle] = useState('');
  const [newNewsBadge, setNewNewsBadge] = useState('NUEVO');
  const [newNewsVersion, setNewNewsVersion] = useState('');
  const [newNewsDesc, setNewNewsDesc] = useState('');
  const [newNewsIsPublished, setNewNewsIsPublished] = useState(true);
  const [isSubmittingNews, setIsSubmittingNews] = useState(false);

  // 8. Confirmar Eliminación de Novedad
  const [newsToDelete, setNewsToDelete] = useState<AdminNewsItem | null>(null);
  const [isDeletingNews, setIsDeletingNews] = useState(false);

  // 8b. Crear / Editar / Eliminar Anuncio o Notificación
  const [isCreateAnnouncementOpen, setIsCreateAnnouncementOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<AdminAnnouncementItem | null>(null);
  const [newAnnTitle, setNewAnnTitle] = useState('');
  const [newAnnBadge, setNewAnnBadge] = useState('AVISO');
  const [newAnnIsGlobal, setNewAnnIsGlobal] = useState(true);
  const [newAnnStoreIds, setNewAnnStoreIds] = useState<string[]>([]);
  const [newAnnStoreSearch, setNewAnnStoreSearch] = useState('');
  const [newAnnDesc, setNewAnnDesc] = useState('');
  const [newAnnCtaUrl, setNewAnnCtaUrl] = useState('');
  const [newAnnIsPublished, setNewAnnIsPublished] = useState(true);
  const [isSubmittingAnnouncement, setIsSubmittingAnnouncement] = useState(false);
  const [announcementToDelete, setAnnouncementToDelete] = useState<AdminAnnouncementItem | null>(null);
  const [isDeletingAnnouncement, setIsDeletingAnnouncement] = useState(false);

  // 10. Acción masiva (Suspender / Reactivar en lote)
  const [bulkToggleConfig, setBulkToggleConfig] = useState<{
    stores: AdminStoreItem[];
    isDisabled: boolean;
  } | null>(null);
  const [bulkToggleReason, setBulkToggleReason] = useState('');
  const [isSubmittingBulkToggle, setIsSubmittingBulkToggle] = useState(false);

  // 11. Aviso directo / masivo a empresas
  const [storesForNotice, setStoresForNotice] = useState<
    Array<{ id: string; businessName: string; username?: string }> | null
  >(null);
  const [noticeBadge, setNoticeBadge] = useState('AVISO');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeDescription, setNoticeDescription] = useState('');
  const [isSubmittingNotice, setIsSubmittingNotice] = useState(false);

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
      stores:
        !storesSearch && storesFilter === 'todas' && storesPlanFilter === 'todos'
          ? stores.slice(0, 150)
          : cachedPortal?.stores ?? [],
      recharges: rechargesFilter === 'pendientes' ? recharges.slice(0, 100) : cachedPortal?.recharges ?? [],
      plans,
      newsList: newsList.slice(0, 80),
      announcementsList: announcementsList.slice(0, 80),
      blogPostsList: blogPostsList.slice(0, 60),
      blogCategories,
      tutorialsList: tutorialsList.slice(0, 60),
      tutorialCategories,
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
    storesPlanFilter,
    recharges,
    rechargesFilter,
    plans,
    newsList,
    announcementsList,
    blogPostsList,
    blogCategories,
    tutorialsList,
    tutorialCategories,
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
    const data = await fetchAllStoresForAdmin(storesSearch, storesFilter, storesPlanFilter);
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

  const loadAnnouncements = async (silent = false) => {
    if (!silent) setAnnouncementsLoading(true);
    try {
      const data = await fetchAdminAnnouncements();
      setAnnouncementsList(data);
    } catch (err) {
      console.warn('Error loading announcements:', err);
    } finally {
      setAnnouncementsLoading(false);
    }
  };

  const loadBlogPosts = async (silent = false) => {
    if (!silent) setBlogLoading(true);
    try {
      const data = await fetchAdminBlogData();
      setBlogPostsList(data.posts);
      if (data.categories.length > 0) setBlogCategories(data.categories);
    } catch (err) {
      console.warn('Error loading blog posts:', err);
    } finally {
      setBlogLoading(false);
    }
  };

  const loadTutorials = async (silent = false) => {
    if (!silent) setTutorialsLoading(true);
    try {
      const data = await fetchAdminTutorialsData();
      setTutorialsList(data.tutorials);
      if (data.categories.length > 0) setTutorialCategories(data.categories);
    } catch (err) {
      console.warn('Error loading tutorials:', err);
    } finally {
      setTutorialsLoading(false);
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
    } else if (activeTab === 'anuncios') {
      loadAnnouncements(announcementsList.length > 0);
      if (stores.length === 0) void loadStores(true);
    } else if (activeTab === 'blog') {
      loadBlogPosts(blogPostsList.length > 0);
    } else if (activeTab === 'tutoriales') {
      loadTutorials(tutorialsList.length > 0);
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
      isCreateAnnouncementOpen ||
      announcementToDelete ||
      viewingReceiptUrl ||
      bulkToggleConfig ||
      storesForNotice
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
    } else if (activeTab === 'anuncios') {
      loadAnnouncements(true);
    } else if (activeTab === 'blog') {
      loadBlogPosts(true);
    } else if (activeTab === 'tutoriales') {
      loadTutorials(true);
    } else if (activeTab === 'feedbacks') {
      loadFeedbacks(true);
    } else if (activeTab === 'auditoria') {
      loadAuditLogs(true);
    }
  };

  // Tiempo real: cualquier cambio en tiendas, recargas, planes, novedades, anuncios, blog, tutoriales, feedbacks o auditoría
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
      { table: 'admin_announcements' },
      { table: 'blog_posts' },
      { table: 'tutorials' },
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
  }, [storesFilter, storesPlanFilter]);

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
          ? `Se acreditaron S/ ${formatPriceNumber(balanceAmount + effectiveBonus)} a ${targetStore.businessName}`
          : `Se descontaron S/ ${formatPriceNumber(balanceAmount)} de ${targetStore.businessName}`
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
                paymentProvider: isFree ? 'free' : 'admin',
                autoRenew: false,
                mpPreapprovalId: null,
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

  // Manejador de creación o edición de novedad de software
  const handleOpenCreateNews = () => {
    setEditingNews(null);
    setNewNewsTitle('');
    setNewNewsBadge('NUEVO');
    setNewNewsVersion('');
    setNewNewsDesc('');
    setNewNewsIsPublished(true);
    setIsCreateNewsOpen(true);
  };

  const handleOpenEditNews = (item: AdminNewsItem) => {
    setEditingNews(item);
    setNewNewsTitle(item.title || '');
    setNewNewsBadge(item.badge || 'NUEVO');
    setNewNewsVersion(item.version || '');
    setNewNewsDesc(item.description || '');
    setNewNewsIsPublished(item.isPublished !== false);
    setIsCreateNewsOpen(true);
  };

  const handleConfirmSaveNews = async () => {
    if (!newNewsTitle.trim() || !newNewsDesc.trim()) {
      showToast('Por favor completa el título y la descripción', 'error');
      return;
    }

    const cleanVersion = newNewsVersion.trim() || null;
    setIsSubmittingNews(true);

    if (editingNews) {
      const targetId = editingNews.id;
      const res = await updateAdminNews(
        targetId,
        {
          title: newNewsTitle.trim(),
          badge: newNewsBadge,
          version: cleanVersion,
          description: newNewsDesc.trim(),
          isPublished: newNewsIsPublished,
        },
        adminUser?.id
      );
      setIsSubmittingNews(false);
      if (res.success) {
        setNewsList((prev) =>
          prev.map((n) =>
            n.id === targetId
              ? {
                  ...n,
                  title: newNewsTitle.trim(),
                  badge: newNewsBadge,
                  version: cleanVersion,
                  description: newNewsDesc.trim(),
                  isPublished: newNewsIsPublished,
                }
              : n
          )
        );
        showToast('Actualización guardada con éxito');
        skipNextModalRefreshRef.current = true;
        setIsCreateNewsOpen(false);
        setEditingNews(null);
        void loadMetrics();
      } else {
        showToast(res.error || 'Error al actualizar novedad', 'error');
      }
      return;
    }

    const res = await createAdminNews(
      {
        title: newNewsTitle.trim(),
        badge: newNewsBadge,
        version: cleanVersion,
        description: newNewsDesc.trim(),
        isPublished: newNewsIsPublished,
      },
      adminUser?.id
    );

    setIsSubmittingNews(false);
    if (res.success) {
      if (res.news) {
        const createdItem: AdminNewsItem = {
          ...res.news,
          version: cleanVersion,
          isPublished: newNewsIsPublished,
        };
        setNewsList((prev) => [createdItem, ...prev]);
      }
      showToast(
        newNewsIsPublished
          ? 'Novedad de software publicada'
          : 'Actualización guardada como borrador'
      );
      skipNextModalRefreshRef.current = true;
      setIsCreateNewsOpen(false);
      setEditingNews(null);
      setNewNewsTitle('');
      setNewNewsVersion('');
      setNewNewsDesc('');
      void loadMetrics();
    } else {
      showToast(res.error || 'Error al crear novedad', 'error');
    }
  };

  const handleToggleNewsPublished = async (item: AdminNewsItem) => {
    const nextPublished = item.isPublished === false;
    const res = await updateAdminNews(
      item.id,
      {
        badge: item.badge,
        version: item.version ?? null,
        title: item.title,
        description: item.description,
        isPublished: nextPublished,
      },
      adminUser?.id
    );
    if (res.success) {
      setNewsList((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isPublished: nextPublished } : n))
      );
      showToast(nextPublished ? 'Actualización publicada' : 'Actualización pausada como borrador');
      void loadMetrics();
    } else {
      showToast(res.error || 'Error al cambiar visibilidad', 'error');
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
        showToast('Novedad eliminada con éxito');
        skipNextModalRefreshRef.current = true;
        setNewsToDelete(null);
        void loadMetrics();
      } else {
        showToast(res.error || 'Error al eliminar novedad', 'error');
      }
    } finally {
      setIsDeletingNews(false);
    }
  };

  // Manejadores de Anuncios y Notificaciones
  const handleOpenCreateAnnouncement = () => {
    setEditingAnnouncement(null);
    setNewAnnTitle('');
    setNewAnnBadge('AVISO');
    setNewAnnIsGlobal(true);
    setNewAnnStoreIds([]);
    setNewAnnStoreSearch('');
    setNewAnnDesc('');
    setNewAnnCtaUrl('');
    setNewAnnIsPublished(true);
    setIsCreateAnnouncementOpen(true);
    if (stores.length === 0) void loadStores(true);
  };

  const handleOpenEditAnnouncement = (item: AdminAnnouncementItem) => {
    const existingIds =
      Array.isArray(item.recipients) && item.recipients.length > 0
        ? item.recipients.map((r) => r.storeId).filter(Boolean)
        : item.storeId
        ? [item.storeId]
        : [];
    const isGlobalItem = item.isGlobal !== false && existingIds.length === 0;
    setEditingAnnouncement(item);
    setNewAnnTitle(item.title || '');
    setNewAnnBadge(item.badge || 'AVISO');
    setNewAnnIsGlobal(isGlobalItem);
    setNewAnnStoreIds(isGlobalItem ? [] : existingIds);
    setNewAnnStoreSearch('');
    setNewAnnDesc(item.description || '');
    setNewAnnCtaUrl(item.ctaUrl || '');
    setNewAnnIsPublished(item.isPublished !== false);
    setIsCreateAnnouncementOpen(true);
    if (stores.length === 0) void loadStores(true);
  };

  const handleConfirmSaveAnnouncement = async () => {
    if (!newAnnTitle.trim() || !newAnnDesc.trim()) {
      showToast('Completa el título y el mensaje del anuncio', 'error');
      return;
    }
    const targetIds = newAnnIsGlobal ? [] : Array.from(new Set(newAnnStoreIds.filter(Boolean)));
    if (!newAnnIsGlobal && targetIds.length === 0) {
      showToast('Selecciona al menos una empresa o marca "Todas las empresas (Global)"', 'error');
      return;
    }

    setIsSubmittingAnnouncement(true);
    const res = await saveAdminAnnouncement({
      ...(editingAnnouncement ? { id: editingAnnouncement.id } : {}),
      badge: newAnnBadge || 'AVISO',
      title: newAnnTitle.trim(),
      description: newAnnDesc.trim(),
      isGlobal: newAnnIsGlobal,
      storeIds: targetIds,
      ctaUrl: newAnnCtaUrl.trim() || null,
      isPublished: newAnnIsPublished,
    });
    setIsSubmittingAnnouncement(false);

    if (res.success && res.announcement) {
      const saved = res.announcement;
      setAnnouncementsList((prev) =>
        editingAnnouncement
          ? prev.map((a) => (a.id === saved.id ? saved : a))
          : [saved, ...prev]
      );
      showToast(
        editingAnnouncement
          ? 'Anuncio actualizado correctamente'
          : newAnnIsPublished
          ? 'Anuncio publicado para las empresas'
          : 'Anuncio guardado como borrador'
      );
      skipNextModalRefreshRef.current = true;
      setIsCreateAnnouncementOpen(false);
      setEditingAnnouncement(null);
    } else {
      showToast(res.error || 'Error al guardar anuncio', 'error');
    }
  };

  const handleToggleAnnouncementPublished = async (item: AdminAnnouncementItem) => {
    const nextPublished = item.isPublished === false;
    const targetIds =
      Array.isArray(item.recipients) && item.recipients.length > 0
        ? item.recipients.map((r) => r.storeId).filter(Boolean)
        : item.storeId
        ? [item.storeId]
        : [];
    const isGlobalItem = item.isGlobal !== false && targetIds.length === 0;
    const res = await saveAdminAnnouncement({
      id: item.id,
      badge: item.badge,
      title: item.title,
      description: item.description,
      isGlobal: isGlobalItem,
      storeIds: targetIds,
      ctaUrl: item.ctaUrl ?? null,
      isPublished: nextPublished,
    });
    if (res.success) {
      setAnnouncementsList((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, isPublished: nextPublished } : a))
      );
      showToast(nextPublished ? 'Anuncio activado' : 'Anuncio pausado como borrador');
    } else {
      showToast(res.error || 'Error al cambiar estado del anuncio', 'error');
    }
  };

  const handleConfirmDeleteAnnouncement = async () => {
    if (!announcementToDelete) return;
    const target = announcementToDelete;
    setIsDeletingAnnouncement(true);
    const res = await deleteAdminAnnouncement(target.id);
    setIsDeletingAnnouncement(false);
    if (res.success) {
      setAnnouncementsList((prev) => prev.filter((a) => a.id !== target.id));
      showToast('Anuncio eliminado correctamente');
      skipNextModalRefreshRef.current = true;
      setAnnouncementToDelete(null);
    } else {
      showToast(res.error || 'Error al eliminar anuncio', 'error');
    }
  };

  // Manejadores de Blog y Tutoriales
  const handleSaveBlogPost = async (payload: Parameters<typeof saveAdminBlogPost>[0]) => {
    const res = await saveAdminBlogPost(payload);
    if (res.success && res.post) {
      const saved = res.post;
      setBlogPostsList((prev) =>
        payload.id ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev]
      );
      showToast(payload.id ? 'Artículo actualizado correctamente' : 'Artículo guardado correctamente');
    } else {
      showToast(res.error || 'Error al guardar artículo', 'error');
    }
    return res;
  };

  const handleDeleteBlogPost = async (postId: string) => {
    const res = await deleteAdminBlogPost(postId);
    if (res.success) {
      setBlogPostsList((prev) => prev.filter((p) => p.id !== postId));
      showToast('Artículo eliminado del blog');
    } else {
      showToast(res.error || 'Error al eliminar artículo', 'error');
    }
    return res;
  };

  const handleSaveBlogCategory = async (payload: { id?: string; name: string }) => {
    const res = await saveAdminBlogCategory(payload);
    if (res.success && res.category) {
      if (Array.isArray(res.categories)) {
        setBlogCategories(res.categories);
      } else {
        setBlogCategories((prev) => {
          const exists = prev.some((c) => c.id === res.category!.id);
          return exists
            ? prev.map((c) => (c.id === res.category!.id ? res.category! : c))
            : [...prev, res.category!];
        });
      }
      if (payload.id) {
        setBlogPostsList((prev) =>
          prev.map((p) => (p.categoryId === res.category!.id ? { ...p, category: res.category!.name } : p))
        );
      }
      showToast(payload.id ? 'Categoría actualizada' : `Categoría "${res.category.name}" creada`);
    } else {
      showToast(res.error || 'Error al guardar categoría', 'error');
    }
    return res;
  };

  const handleDeleteBlogCategory = async (categoryId: string) => {
    const res = await deleteAdminBlogCategory(categoryId);
    if (res.success) {
      if (Array.isArray(res.categories)) {
        setBlogCategories(res.categories);
      } else {
        setBlogCategories((prev) => prev.filter((c) => c.id !== categoryId));
      }
      showToast('Categoría eliminada');
    } else {
      showToast(res.error || 'Error al eliminar categoría', 'error');
    }
    return res;
  };

  const handleSaveTutorial = async (payload: Parameters<typeof saveAdminTutorial>[0]) => {
    const res = await saveAdminTutorial(payload);
    if (res.success && res.tutorial) {
      const saved = res.tutorial;
      setTutorialsList((prev) =>
        payload.id ? prev.map((t) => (t.id === saved.id ? saved : t)) : [saved, ...prev]
      );
      showToast(payload.id ? 'Tutorial actualizado correctamente' : 'Tutorial guardado correctamente');
    } else {
      showToast(res.error || 'Error al guardar tutorial', 'error');
    }
    return res;
  };

  const handleDeleteTutorial = async (tutorialId: string) => {
    const res = await deleteAdminTutorial(tutorialId);
    if (res.success) {
      setTutorialsList((prev) => prev.filter((t) => t.id !== tutorialId));
      showToast('Tutorial eliminado correctamente');
    } else {
      showToast(res.error || 'Error al eliminar tutorial', 'error');
    }
    return res;
  };

  const handleSaveTutorialCategory = async (payload: { id?: string; name: string }) => {
    const res = await saveAdminTutorialCategory(payload);
    if (res.success && res.category) {
      if (Array.isArray(res.categories)) {
        setTutorialCategories(res.categories);
      } else {
        setTutorialCategories((prev) => {
          const exists = prev.some((c) => c.id === res.category!.id);
          return exists
            ? prev.map((c) => (c.id === res.category!.id ? res.category! : c))
            : [...prev, res.category!];
        });
      }
      if (payload.id) {
        setTutorialsList((prev) =>
          prev.map((t) => (t.categoryId === res.category!.id ? { ...t, category: res.category!.name } : t))
        );
      }
      showToast(payload.id ? 'Categoría actualizada' : `Categoría "${res.category.name}" creada`);
    } else {
      showToast(res.error || 'Error al guardar categoría', 'error');
    }
    return res;
  };

  const handleDeleteTutorialCategory = async (categoryId: string) => {
    const res = await deleteAdminTutorialCategory(categoryId);
    if (res.success) {
      if (Array.isArray(res.categories)) {
        setTutorialCategories(res.categories);
      } else {
        setTutorialCategories((prev) => prev.filter((c) => c.id !== categoryId));
      }
      showToast('Categoría eliminada');
    } else {
      showToast(res.error || 'Error al eliminar categoría', 'error');
    }
    return res;
  };

  // Manejador de eliminación de feedback
  const handleDeleteFeedback = async (feedbackId: string): Promise<boolean> => {
    const res = await deleteAdminFeedback(feedbackId);
    if (res.success) {
      setFeedbacks((prev) => prev.filter((f) => f.id !== feedbackId));
      showToast('Feedback eliminado correctamente');
      void loadMetrics();
      return true;
    }
    showToast(res.error || 'Error al eliminar feedback', 'error');
    return false;
  };

  // Manejador de módulos por empresa (Mi Web, Mayoristas, Asesores)
  const handleToggleStoreModules = async (
    store: AdminStoreItem,
    modules: { showMiWebModule?: boolean; moduleMayoristas?: boolean; moduleAsesores?: boolean }
  ): Promise<boolean> => {
    const res = await updateStoreModulesByAdmin(store.id, modules);
    if (res.success) {
      setStores((prev) =>
        prev.map((st) =>
          st.id === store.id ? { ...st, ...modules, ...(res.store || {}) } : st
        )
      );
      showToast(`Módulos actualizados para ${store.businessName}`);
      return true;
    }
    showToast(res.error || 'Error al actualizar módulos', 'error');
    return false;
  };

  // Manejador de suspensión / reactivación masiva
  const handleConfirmBulkToggle = async () => {
    if (!bulkToggleConfig || bulkToggleConfig.stores.length === 0) return;
    setIsSubmittingBulkToggle(true);
    const { stores: targetStores, isDisabled } = bulkToggleConfig;
    const cleanedReason = bulkToggleReason.trim();
    const safeReason =
      isDisabled && cleanedReason.toLowerCase() === CLIENT_SELF_DISABLE_REASON.toLowerCase()
        ? 'Suspensión masiva por el administrador'
        : cleanedReason;
    const ids = targetStores.map((s) => s.id);
    const res = await bulkToggleStoresStatus(ids, isDisabled, safeReason);
    setIsSubmittingBulkToggle(false);

    if (res.success) {
      const idSet = new Set(ids);
      const finalReason = isDisabled ? safeReason || 'Suspendido por el administrador' : '';
      setStores((prev) =>
        prev.map((st) =>
          idSet.has(st.id)
            ? {
                ...st,
                isDisabled,
                disabledReason: finalReason,
                suspensionReason: isDisabled ? 'admin_suspension' : null,
              }
            : st
        )
      );
      showToast(
        isDisabled
          ? `${res.count ?? ids.length} empresa(s) suspendida(s) correctamente`
          : `${res.count ?? ids.length} empresa(s) reactivada(s) correctamente`
      );
      skipNextModalRefreshRef.current = true;
      setBulkToggleConfig(null);
      setBulkToggleReason('');
      void loadMetrics();
    } else {
      showToast(res.error || 'Error en acción masiva', 'error');
    }
  };

  // Manejador de envío de aviso directo / masivo a empresas
  const handleOpenNoticeModal = (
    targets: Array<{ id: string; businessName: string; username?: string }>
  ) => {
    if (!targets.length) return;
    setStoresForNotice(targets);
    setNoticeBadge('AVISO');
    setNoticeTitle('');
    setNoticeDescription('');
  };

  const handleConfirmSendNotice = async () => {
    if (!storesForNotice || storesForNotice.length === 0) return;
    if (!noticeTitle.trim() || !noticeDescription.trim()) {
      showToast('Completa el asunto y el mensaje del aviso', 'error');
      return;
    }
    setIsSubmittingNotice(true);
    const res = await sendAdminStoreNotice({
      storeIds: storesForNotice.map((s) => s.id),
      badge: noticeBadge,
      title: noticeTitle.trim(),
      description: noticeDescription.trim(),
    });
    setIsSubmittingNotice(false);

    if (res.success) {
      showToast(
        `Aviso enviado a ${res.count ?? storesForNotice.length} empresa(s)`
      );
      skipNextModalRefreshRef.current = true;
      setStoresForNotice(null);
      setNoticeTitle('');
      setNoticeDescription('');
      void loadAnnouncements(true);
      void loadMetrics();
    } else {
      showToast(res.error || 'Error al enviar aviso', 'error');
    }
  };

  const handleInspectStore = (storeId: string) => {
    setStoreToInspect(storeId);
    setStoresFilter('todas');
    setStoresPlanFilter('todos');
    setStoresSearch('');
    setActiveTab('tiendas');
    onStoreRouteChange?.(storeId, null);
  };

  // Pantalla de carga mientras se verifica el rol
  if (isCheckingAuth) {
    return <AdminShellSkeleton />;
  }

  // Pantalla de acceso denegado si no es admin
  if (!isAdmin) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md shadow-md p-4 text-center space-y-3">
          <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto border border-rose-100">
            <IoAlertCircleOutline className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-900">Acceso No Autorizado</h2>
            <p className="text-xs text-slate-500 mt-1">{adminUser?.email}</p>
          </div>
          <div className="pt-2 flex flex-col gap-2">
            <Button onClick={onNavigateToCatalog} className="w-full h-11 md:h-9">
              <IoArrowBackOutline className="w-4 h-4" />
              <span>Volver a Mi Tienda / Catálogo</span>
            </Button>
            <Button variant="outline" onClick={onLogout} className="w-full h-11 md:h-9">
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
    { id: 'novedades', label: 'Novedades', icon: <IoRocketOutline className="w-4 h-4" /> },
    { id: 'anuncios', label: 'Anuncios', icon: <IoMegaphoneOutline className="w-4 h-4" /> },
    { id: 'blog', label: 'Blog', icon: <IoNewspaperOutline className="w-4 h-4" /> },
    { id: 'tutoriales', label: 'Tutoriales', icon: <IoVideocamOutline className="w-4 h-4" /> },
    { id: 'feedbacks', label: 'Feedbacks', icon: <IoChatbubbleEllipsesOutline className="w-4 h-4" /> },
    { id: 'auditoria', label: 'Auditoría', icon: <IoShieldCheckmarkOutline className="w-4 h-4" /> },
    { id: 'configuracion', label: 'Configuración', icon: <IoSettingsOutline className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-dvh flex flex-col bg-background text-slate-800 overflow-x-clip">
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
          className={`w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pb-6 ${
            activeTab === 'resumen' || activeTab === 'configuracion' ? 'pt-1' : 'pt-2.5'
          }`}
        >
        {activeTab === 'resumen' && (
          <AdminResumen
            metrics={metrics}
            feedbacks={feedbacks}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onInspectStore={handleInspectStore}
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
            planFilter={storesPlanFilter}
            setPlanFilter={setStoresPlanFilter}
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
            onToggleStoreModules={handleToggleStoreModules}
            onBulkToggleStatus={(list, isDisabled) => {
              setBulkToggleConfig({ stores: list, isDisabled });
              setBulkToggleReason('');
            }}
            onNotifyStores={handleOpenNoticeModal}
            initialSelectedStoreId={storeToInspect}
            onClearInitialSelectedStore={() => setStoreToInspect(null)}
            routeSelectedStoreId={controlledStoreId}
            routeSelectedStoreSection={controlledStoreSection}
            onStoreRouteChange={onStoreRouteChange}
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
            metrics={metrics}
            isLoading={plansLoading}
            onRefresh={loadPlans}
            onEditPlan={(p) => {
              setPlanForEdit(p);
              setEditPlanData({ ...p, features: [...(p.features || [])] });
              setNewPlanFeatureText('');
            }}
          />
        )}

        {activeTab === 'novedades' && (
          <AdminNovedades
            newsList={newsList}
            isLoading={newsLoading}
            onRefresh={loadNews}
            onOpenCreate={handleOpenCreateNews}
            onEditNews={handleOpenEditNews}
            onTogglePublish={handleToggleNewsPublished}
            onDeleteNews={(item) => setNewsToDelete(item)}
          />
        )}

        {activeTab === 'anuncios' && (
          <AdminAnuncios
            announcements={announcementsList}
            isLoading={announcementsLoading}
            onRefresh={loadAnnouncements}
            onOpenCreate={handleOpenCreateAnnouncement}
            onEdit={handleOpenEditAnnouncement}
            onTogglePublish={handleToggleAnnouncementPublished}
            onDelete={(item) => setAnnouncementToDelete(item)}
          />
        )}

        {activeTab === 'blog' && (
          <AdminBlog
            posts={blogPostsList}
            categories={blogCategories}
            isLoading={blogLoading}
            onRefresh={loadBlogPosts}
            onSavePost={handleSaveBlogPost}
            onDeletePost={handleDeleteBlogPost}
            onSaveCategory={handleSaveBlogCategory}
            onDeleteCategory={handleDeleteBlogCategory}
            onToast={showToast}
          />
        )}

        {activeTab === 'tutoriales' && (
          <AdminTutoriales
            tutorials={tutorialsList}
            categories={tutorialCategories}
            isLoading={tutorialsLoading}
            onRefresh={loadTutorials}
            onSaveTutorial={handleSaveTutorial}
            onDeleteTutorial={handleDeleteTutorial}
            onSaveCategory={handleSaveTutorialCategory}
            onDeleteCategory={handleDeleteTutorialCategory}
            onToast={showToast}
          />
        )}

        {activeTab === 'feedbacks' && (
          <AdminFeedbacks
            feedbacks={feedbacks}
            isLoading={feedbacksLoading}
            onRefresh={loadFeedbacks}
            onInspectStore={handleInspectStore}
            onNotifyStore={(st) => handleOpenNoticeModal([st])}
            onDeleteFeedback={handleDeleteFeedback}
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
          <AdminChatbot onToast={showToast} onInspectStore={handleInspectStore} />
        )}
      </main>
      </DashboardLayout>

      {/* =========================================================================
          MODALES DE INTERACCIÓN ADMINISTRATIVA
          ========================================================================= */}

      {/* 1. Modal: Ajustar / Acreditar Saldo Manual (+/-) estilo Admin Clientes */}
      <Dialog open={Boolean(storeForBalance)} onOpenChange={(open) => !open && setStoreForBalance(null)}>
        <DialogContent className="md:max-w-md md:max-h-[90dvh] overflow-y-auto p-3.5 sm:p-4 gap-2.5">
          {storeForBalance && (
            <>
              <DialogHeader className="pr-8">
                <DialogTitle className="text-base">Ajustar saldo</DialogTitle>
                <DialogDescription>{storeForBalance.businessName}</DialogDescription>
              </DialogHeader>

              <div className="space-y-2.5">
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
                      className={`flex items-center gap-2.5 min-h-11 md:min-h-10 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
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
                      className={`flex items-center gap-2.5 min-h-11 md:min-h-10 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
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
                    S/ {formatPriceNumber(storeForBalance.balance || 0)}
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
                      className="h-11 md:h-9 bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-sm"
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
                        className="h-11 md:h-9 bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-sm"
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
                    className="min-h-16 bg-[#edf2f7] border-transparent focus-visible:bg-white text-base md:text-xs"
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
                      <span className="font-bold font-mono">S/ {formatPriceNumber(resulting)}</span>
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
                  className="w-full h-12 md:h-9"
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
        <DialogContent className="md:max-w-md md:max-h-[90dvh] overflow-y-auto p-0 gap-0">
          {storeForToggle && (
            <>
              <DialogHeader className="px-3.5 py-2.5 pr-10 border-b border-slate-100 bg-slate-50 md:rounded-t-2xl">
                <DialogTitle className="text-sm">
                  {isAdminSuspendedStore(storeForToggle) ? 'Reactivar Tienda' : 'Suspender Tienda'}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Cambiar estado operativo de {storeForToggle.businessName}
                </DialogDescription>
              </DialogHeader>

              <div className="p-3.5 space-y-2.5">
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
                    className="min-h-16 bg-slate-50 text-base md:text-xs"
                  />
                </div>
              </div>

              <DialogFooter className="px-3.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-2.5 bg-slate-50 border-t border-slate-100 md:rounded-b-2xl gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setStoreForToggle(null)} className="w-full sm:w-auto h-12 md:h-8">
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={isAdminSuspendedStore(storeForToggle) ? 'default' : 'destructive'}
                  disabled={isSubmittingToggle}
                  onClick={handleConfirmToggleStatus}
                  className="w-full sm:w-auto h-12 md:h-8"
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
        <AlertDialogContent className="md:max-w-md border-rose-200 p-0 gap-0 overflow-hidden">
          {storeForDelete && (
            <>
              <AlertDialogHeader className="px-3.5 py-2.5 border-b border-rose-100 bg-rose-50">
                <AlertDialogTitle className="text-rose-900 text-sm">
                  Confirmar Eliminación de Empresa
                </AlertDialogTitle>
                <AlertDialogDescription className="sr-only">
                  Eliminación definitiva de {storeForDelete.businessName}
                </AlertDialogDescription>
              </AlertDialogHeader>

              <div className="p-3.5 space-y-2.5">
                <p className="text-sm font-bold text-slate-900">
                  {storeForDelete.businessName}{' '}
                  <span className="text-slate-500 font-normal">(/{storeForDelete.username})</span>
                </p>
                <Alert variant="destructive" className="p-2.5 bg-rose-50 border-rose-200 rounded-xl text-rose-800">
                  <AlertTitle className="col-span-full text-xs font-bold text-rose-900">
                    ⚠️ Eliminación definitiva de empresa y usuario
                  </AlertTitle>
                  <AlertDescription className="col-span-full text-xs text-rose-700 leading-relaxed">
                    Se eliminarán permanentemente todos los datos de la empresa (catálogo de productos, variantes, pedidos, visitas, chatbot de WhatsApp, conversaciones, saldo publicitario, comprobantes, horarios, cupones y suscripción) y la cuenta del usuario en el sistema y en Supabase Auth. No quedarán registros huérfanos.
                  </AlertDescription>
                </Alert>
              </div>

              <AlertDialogFooter className="px-3.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-2.5 bg-slate-50 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSubmittingDelete}
                  onClick={() => setStoreForDelete(null)}
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isSubmittingDelete}
                  onClick={handleConfirmDeleteStore}
                  className="w-full sm:w-auto h-12 md:h-8"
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
        <DialogContent className="md:max-w-lg md:max-h-[90dvh] flex flex-col p-0 gap-0 overflow-hidden">
          {viewingReceiptUrl && (
            <>
              <DialogHeader className="px-3.5 py-2.5 pr-10 border-b border-slate-100 bg-slate-50 shrink-0">
                <DialogTitle className="text-sm truncate">Comprobante: {viewingReceiptTitle}</DialogTitle>
                <DialogDescription className="sr-only">Vista previa del comprobante de pago</DialogDescription>
              </DialogHeader>

              <div className="p-3 flex-1 min-h-0 max-h-[65dvh] overflow-auto flex items-center justify-center bg-slate-100/50">
                {resolvedViewingReceiptUrl || !isPrivateMediaUrl(viewingReceiptUrl) ? (
                  <img
                    src={resolvedViewingReceiptUrl || viewingReceiptUrl}
                    alt="Comprobante de Pago"
                    className="max-h-[60dvh] max-w-full rounded-lg object-contain shadow-2xs"
                  />
                ) : viewingReceiptStatus === 'expired' || viewingReceiptStatus === 'error' ? (
                  <div className="py-8 text-xs text-slate-500">Comprobante no disponible</div>
                ) : (
                  <Skeleton className="w-56 h-72 rounded-xl my-4" />
                )}
              </div>

              <DialogFooter className="p-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-3 bg-slate-50 border-t border-slate-100 flex-row flex-wrap justify-between items-center gap-2 shrink-0 sm:justify-between">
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
                  className="min-h-11 md:min-h-0 inline-flex items-center text-xs font-bold text-[#164e43] hover:underline"
                >
                  Abrir en pestaña nueva ↗
                </a>
                <Button type="button" variant="outline" size="xs" onClick={() => setViewingReceiptUrl(null)} className="h-11 md:h-7">
                  Cerrar
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 5. Modal: Aprobar / Rechazar Recarga */}
      <Dialog open={Boolean(txForReview)} onOpenChange={(open) => !open && setTxForReview(null)}>
        <DialogContent className="md:max-w-md md:max-h-[90dvh] overflow-y-auto p-0 gap-0">
          {txForReview && (
            <>
              <DialogHeader className="px-3.5 py-2.5 pr-10 border-b border-slate-100 bg-slate-50 md:rounded-t-2xl">
                <DialogTitle className="text-sm">
                  {reviewIsApprove ? 'Aprobar Recarga de Saldo' : 'Rechazar Comprobante de Recarga'}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Revisión de recarga para {txForReview.storeName}
                </DialogDescription>
              </DialogHeader>

              <div className="p-3.5 space-y-2.5">
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs space-y-1">
                  <div>
                    <span className="text-slate-500">Comercio: </span>
                    <span className="font-bold text-slate-800">{txForReview.storeName}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Monto Solicitado: </span>
                    <span className="font-bold font-mono text-slate-800">
                      S/ {formatPriceNumber(txForReview.amount || 0)}
                    </span>
                  </div>
                  {Number(txForReview.bonusAmount || 0) > 0 && (
                    <div>
                      <span className="text-slate-500">Bono: </span>
                      <span className="font-bold font-mono text-emerald-700">
                        + S/ {formatPriceNumber(txForReview.bonusAmount)}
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
                          className={`h-11 md:h-7 ${
                            reviewBadge === 'AVISO'
                              ? 'bg-purple-100 text-purple-900 border border-purple-300'
                              : ''
                          }`}
                        >
                          AVISO
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant={reviewBadge === 'IMPORTANTE' ? 'secondary' : 'outline'}
                          onClick={() => setReviewBadge('IMPORTANTE')}
                          className={`h-11 md:h-7 ${
                            reviewBadge === 'IMPORTANTE'
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : ''
                          }`}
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
                    className="min-h-16 bg-slate-50 text-base md:text-xs"
                  />
                </div>
              </div>

              <DialogFooter className="px-3.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-2.5 bg-slate-50 border-t border-slate-100 md:rounded-b-2xl gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setTxForReview(null)} className="w-full sm:w-auto h-12 md:h-8">
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={reviewIsApprove ? 'default' : 'destructive'}
                  disabled={isSubmittingReview}
                  onClick={handleConfirmReviewRecharge}
                  className="w-full sm:w-auto h-12 md:h-8"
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
        <DialogContent className="md:max-w-lg md:max-h-[90dvh] flex flex-col p-0 gap-0 overflow-hidden">
          {planForEdit && (
            <>
              <DialogHeader className="px-3.5 py-2.5 pr-10 border-b border-slate-100 bg-slate-50 shrink-0">
                <DialogTitle className="text-sm flex items-center gap-2 flex-wrap">
                  <span>Editar Tarifas y Beneficios:</span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold tracking-wider uppercase ${getCanonicalPlanMeta(planForEdit.planKey).badgeClass}`}>
                    {getCanonicalPlanMeta(planForEdit.planKey).name}
                  </span>
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Configuración de precios y límites del plan {getCanonicalPlanMeta(planForEdit.planKey).name}
                </DialogDescription>
              </DialogHeader>

              <div className="p-3.5 space-y-2.5 flex-1 min-h-0 overflow-y-auto">
                <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100">
                  <div>
                    <p className="text-xs font-bold text-slate-800">Plan visible para los comercios</p>
                    <p className="text-xs text-slate-500">
                      Si está oculto, los comercios no podrán contratarlo directamente.
                    </p>
                  </div>
                  <Switch
                    checked={editPlanData.isActive !== false}
                    onCheckedChange={(checked) =>
                      setEditPlanData({ ...editPlanData, isActive: checked })
                    }
                  />
                </div>

                <div>
                  <Label className="text-xs font-bold text-slate-700 block mb-1">Nombre Público:</Label>
                  <Input
                    type="text"
                    value={editPlanData.name || ''}
                    onChange={(e) => setEditPlanData({ ...editPlanData, name: e.target.value })}
                    className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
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
                      className="h-11 md:h-9 bg-slate-50 font-mono tabular-nums text-base md:text-xs"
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
                      className="h-11 md:h-9 bg-slate-50 font-mono tabular-nums text-base md:text-xs"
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
                    className="h-11 md:h-9 bg-slate-50 font-mono tabular-nums text-base md:text-xs"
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
                          className="h-11 md:h-9 bg-slate-50 font-mono tabular-nums text-base md:text-xs"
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
                          className="h-11 md:h-9 bg-slate-50 font-mono tabular-nums text-base md:text-xs"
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
                          className="h-11 md:h-9 bg-slate-50 font-mono tabular-nums text-base md:text-xs"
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
                          className="h-11 md:h-9 bg-slate-50 font-mono tabular-nums text-base md:text-xs"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-700">
                      Beneficios Incluidos ({(editPlanData.features || []).length})
                    </Label>
                  </div>

                  <div className="space-y-1.5">
                    {(editPlanData.features || []).map((feat, idx, arr) => (
                      <div key={`feat-${idx}`} className="flex items-center gap-1.5">
                        <Input
                          type="text"
                          value={feat}
                          onChange={(e) => {
                            const next = [...arr];
                            next[idx] = e.target.value;
                            setEditPlanData({ ...editPlanData, features: next });
                          }}
                          className="h-11 md:h-9 bg-slate-50 text-base md:text-xs flex-1"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          disabled={idx === 0}
                          onClick={() => {
                            if (idx === 0) return;
                            const next = [...arr];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            setEditPlanData({ ...editPlanData, features: next });
                          }}
                          className="size-11 md:size-7 shrink-0"
                          title="Subir"
                        >
                          <IoChevronUpOutline className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          disabled={idx === arr.length - 1}
                          onClick={() => {
                            if (idx === arr.length - 1) return;
                            const next = [...arr];
                            [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                            setEditPlanData({ ...editPlanData, features: next });
                          }}
                          className="size-11 md:size-7 shrink-0"
                          title="Bajar"
                        >
                          <IoChevronDownOutline className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          onClick={() => {
                            const next = arr.filter((_, i) => i !== idx);
                            setEditPlanData({ ...editPlanData, features: next });
                          }}
                          className="size-11 md:size-7 text-rose-600 hover:bg-rose-50 hover:text-rose-700 shrink-0"
                          title="Quitar beneficio"
                        >
                          <IoTrashOutline className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <Input
                      type="text"
                      placeholder="Agregar nuevo beneficio al plan..."
                      value={newPlanFeatureText}
                      onChange={(e) => setNewPlanFeatureText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const val = newPlanFeatureText.trim();
                          if (!val) return;
                          setEditPlanData({
                            ...editPlanData,
                            features: [...(editPlanData.features || []), val],
                          });
                          setNewPlanFeatureText('');
                        }
                      }}
                      className="h-11 md:h-9 bg-slate-50 text-base md:text-xs flex-1"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const val = newPlanFeatureText.trim();
                        if (!val) return;
                        setEditPlanData({
                          ...editPlanData,
                          features: [...(editPlanData.features || []), val],
                        });
                        setNewPlanFeatureText('');
                      }}
                      className="h-11 md:h-8 whitespace-nowrap shrink-0"
                    >
                      <IoAddOutline className="w-4 h-4" />
                      <span>Agregar</span>
                    </Button>
                  </div>
                </div>
              </div>

              <DialogFooter className="px-3.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-2.5 bg-slate-50 border-t border-slate-100 shrink-0 gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setPlanForEdit(null)} className="w-full sm:w-auto h-12 md:h-8">
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isSubmittingPlan}
                  onClick={handleConfirmEditPlan}
                  className="w-full sm:w-auto h-12 md:h-8"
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

      {/* 7. Modal: Crear / Editar Novedad de Software */}
      <Dialog
        open={isCreateNewsOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsCreateNewsOpen(false);
            setEditingNews(null);
          }
        }}
      >
        <DialogContent className="md:max-w-md md:max-h-[90dvh] overflow-y-auto p-0 gap-0">
          <DialogHeader className="px-3.5 py-2.5 pr-10 border-b border-slate-100 bg-slate-50 md:rounded-t-2xl">
            <DialogTitle className="text-sm flex items-center gap-2">
              {editingNews ? (
                <IoCreateOutline className="w-5 h-5 text-[#164e43]" />
              ) : (
                <IoRocketOutline className="w-5 h-5 text-[#164e43]" />
              )}
              <span>{editingNews ? 'Editar Actualización' : 'Nueva Actualización de Software'}</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Crear o editar una nota de actualización del software visible para los comercios
            </DialogDescription>
          </DialogHeader>

          <div className="p-3.5 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <Label className="text-xs font-bold text-slate-700 block mb-1">
                  Título de la Actualización:
                </Label>
                <Input
                  type="text"
                  placeholder="Ej: Nuevo módulo de combos y promociones"
                  value={newNewsTitle}
                  onChange={(e) => setNewNewsTitle(e.target.value)}
                  className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
                />
              </div>

              <div>
                <Label className="text-xs font-bold text-slate-700 block mb-1">
                  Versión (opcional):
                </Label>
                <Input
                  type="text"
                  placeholder="Ej: v2.4.0"
                  value={newNewsVersion}
                  onChange={(e) => setNewNewsVersion(e.target.value)}
                  className="h-11 md:h-9 bg-slate-50 font-mono text-base md:text-xs"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <Label className="text-xs font-bold text-slate-700">Tipo de cambio:</Label>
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
                <SelectTrigger className="h-11 md:h-9 bg-slate-50 text-base md:text-xs font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {['NUEVO', 'MEJORA', 'ACTUALIZACION'].map((badge) => (
                    <SelectItem key={badge} value={badge}>
                      {badge} {NEWS_BADGE_CONFIG[badge]?.desc ? `• ${NEWS_BADGE_CONFIG[badge].desc}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-1">
                Descripción de mejoras:
              </Label>
              <Textarea
                rows={3}
                placeholder="Detalla las nuevas herramientas, mejoras de rendimiento o cambios de la versión..."
                value={newNewsDesc}
                onChange={(e) => setNewNewsDesc(e.target.value)}
                className="bg-slate-50 text-base md:text-xs leading-relaxed"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <div>
                <p className="text-xs font-bold text-slate-800">Visible en Novedades</p>
                <p className="text-xs text-slate-500">
                  Desactívalo para guardarlo como borrador.
                </p>
              </div>
              <Switch
                checked={newNewsIsPublished}
                onCheckedChange={setNewNewsIsPublished}
              />
            </div>
          </div>

          <DialogFooter className="px-3.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-2.5 bg-slate-50 border-t border-slate-100 md:rounded-b-2xl gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setIsCreateNewsOpen(false);
                setEditingNews(null);
              }}
              className="w-full sm:w-auto h-12 md:h-8"
            >
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={isSubmittingNews} onClick={handleConfirmSaveNews} className="w-full sm:w-auto h-12 md:h-8">
              {isSubmittingNews
                ? 'Guardando...'
                : editingNews
                ? 'Guardar Cambios'
                : newNewsIsPublished
                ? 'Publicar Ahora'
                : 'Guardar Borrador'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 8. Modal: Confirmar Eliminación de Novedad */}
      <AlertDialog open={Boolean(newsToDelete)} onOpenChange={(open) => !open && !isDeletingNews && setNewsToDelete(null)}>
        <AlertDialogContent className="md:max-w-md p-4">
          {newsToDelete && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2 text-base">
                  <IoRocketOutline className="w-5 h-5 text-rose-600" />
                  <span>¿Eliminar esta actualización?</span>
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs sm:text-sm text-slate-500">
                  Esta nota de actualización dejará de mostrarse en el panel de los usuarios. Esta acción no se puede deshacer.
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
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isDeletingNews}
                  onClick={handleConfirmDeleteNews}
                  className="w-full sm:w-auto h-12 md:h-8"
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

      {/* 8b. Modal: Crear / Editar Anuncio o Notificación */}
      <Dialog
        open={isCreateAnnouncementOpen}
        onOpenChange={(open) => {
          if (!open && !isSubmittingAnnouncement) {
            setIsCreateAnnouncementOpen(false);
            setEditingAnnouncement(null);
          }
        }}
      >
        <DialogContent className="md:max-w-lg md:max-h-[90dvh] overflow-y-auto p-0 gap-0">
          <DialogHeader className="px-3.5 py-2.5 pr-10 border-b border-slate-100 bg-slate-50 md:rounded-t-2xl">
            <DialogTitle className="text-sm flex items-center gap-2">
              <IoMegaphoneOutline className="w-5 h-5 text-[#164e43]" />
              <span>{editingAnnouncement ? 'Editar Anuncio / Aviso' : 'Nuevo Anuncio o Notificación'}</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Crear o editar un anuncio o notificación para las empresas
            </DialogDescription>
          </DialogHeader>

          <div className="p-3.5 space-y-2.5">
            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-1">
                Título del Anuncio:
              </Label>
              <Input
                type="text"
                placeholder="Ej: Bono especial del 20% por recargas de fin de mes"
                value={newAnnTitle}
                onChange={(e) => setNewAnnTitle(e.target.value)}
                className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <Label className="text-xs font-bold text-slate-700">Etiqueta:</Label>
                {NEWS_BADGE_CONFIG[newAnnBadge] && (
                  <Badge
                    size="xs"
                    className={`uppercase rounded border ${NEWS_BADGE_CONFIG[newAnnBadge].bg} ${NEWS_BADGE_CONFIG[newAnnBadge].text} ${NEWS_BADGE_CONFIG[newAnnBadge].border}`}
                  >
                    {newAnnBadge}
                  </Badge>
                )}
              </div>
              <Select value={newAnnBadge} onValueChange={setNewAnnBadge}>
                <SelectTrigger className="h-11 md:h-9 bg-slate-50 text-base md:text-xs font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {['AVISO', 'PROMO', 'IMPORTANTE', 'MANTENIMIENTO'].map((badge) => (
                    <SelectItem key={badge} value={badge}>
                      {badge} {NEWS_BADGE_CONFIG[badge]?.desc ? `• ${NEWS_BADGE_CONFIG[badge].desc}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-slate-700 block">Destinatarios:</Label>
              <RadioGroup
                value={newAnnIsGlobal ? 'global' : 'specific'}
                onValueChange={(val) => {
                  const nextGlobal = val === 'global';
                  setNewAnnIsGlobal(nextGlobal);
                  if (nextGlobal) setNewAnnStoreIds([]);
                }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              >
                <Label
                  htmlFor="ann-scope-global"
                  className={`flex items-center gap-2 min-h-11 md:min-h-9 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                    newAnnIsGlobal
                      ? 'border-[#164e43] bg-emerald-50/70 text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  <RadioGroupItem id="ann-scope-global" value="global" />
                  <span>Todas las empresas (Global)</span>
                </Label>
                <Label
                  htmlFor="ann-scope-specific"
                  className={`flex items-center gap-2 min-h-11 md:min-h-9 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                    !newAnnIsGlobal
                      ? 'border-[#164e43] bg-emerald-50/70 text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  <RadioGroupItem id="ann-scope-specific" value="specific" />
                  <span>Empresas específicas</span>
                </Label>
              </RadioGroup>

              {!newAnnIsGlobal && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Input
                      type="text"
                      value={newAnnStoreSearch}
                      onChange={(e) => setNewAnnStoreSearch(e.target.value)}
                      placeholder="Buscar empresa por nombre o /usuario..."
                      className="h-9 bg-white text-xs flex-1"
                    />
                    <Badge variant="outline" size="xs" className="shrink-0 bg-white">
                      {newAnnStoreIds.length} selec.
                    </Badge>
                  </div>
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200/80 bg-white">
                    {stores
                      .filter((st) => {
                        const q = newAnnStoreSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          st.businessName.toLowerCase().includes(q) ||
                          (st.username || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 60)
                      .map((st) => {
                        const checked = newAnnStoreIds.includes(st.id);
                        return (
                          <label
                            key={st.id}
                            className="flex items-center gap-2.5 px-2.5 py-2 text-xs cursor-pointer hover:bg-slate-50"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(val) => {
                                const isOn = val === true;
                                setNewAnnStoreIds((prev) =>
                                  isOn
                                    ? Array.from(new Set([...prev, st.id]))
                                    : prev.filter((id) => id !== st.id)
                                );
                              }}
                            />
                            <span className="font-semibold text-slate-800 truncate flex-1">
                              {st.businessName}
                            </span>
                            {st.username ? (
                              <span className="font-mono text-[0.7rem] text-slate-400 shrink-0">
                                /{st.username}
                              </span>
                            ) : null}
                          </label>
                        );
                      })}
                    {stores.length === 0 && (
                      <div className="p-3 text-center text-xs text-slate-400">
                        Cargando empresas...
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-1">
                Mensaje del Anuncio:
              </Label>
              <Textarea
                rows={3}
                placeholder="Escribe la promoción, aviso comercial o notificación para tus comercios..."
                value={newAnnDesc}
                onChange={(e) => setNewAnnDesc(e.target.value)}
                className="bg-slate-50 text-base md:text-xs leading-relaxed"
              />
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-1">
                Enlace opcional:
              </Label>
              <Input
                type="text"
                placeholder="https://... o /dashboard/planes"
                value={newAnnCtaUrl}
                onChange={(e) => setNewAnnCtaUrl(e.target.value)}
                className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <div>
                <p className="text-xs font-bold text-slate-800">Anuncio activo</p>
                <p className="text-xs text-slate-500">
                  Desactívalo para guardarlo como borrador.
                </p>
              </div>
              <Switch
                checked={newAnnIsPublished}
                onCheckedChange={setNewAnnIsPublished}
              />
            </div>
          </div>

          <DialogFooter className="px-3.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-2.5 bg-slate-50 border-t border-slate-100 md:rounded-b-2xl gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmittingAnnouncement}
              onClick={() => {
                setIsCreateAnnouncementOpen(false);
                setEditingAnnouncement(null);
              }}
              className="w-full sm:w-auto h-12 md:h-8"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmittingAnnouncement}
              onClick={handleConfirmSaveAnnouncement}
              className="w-full sm:w-auto h-12 md:h-8"
            >
              {isSubmittingAnnouncement
                ? 'Guardando...'
                : editingAnnouncement
                ? 'Guardar Cambios'
                : newAnnIsPublished
                ? 'Publicar Anuncio'
                : 'Guardar Borrador'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 8c. Modal: Confirmar Eliminación de Anuncio */}
      <AlertDialog
        open={Boolean(announcementToDelete)}
        onOpenChange={(open) => !open && !isDeletingAnnouncement && setAnnouncementToDelete(null)}
      >
        <AlertDialogContent className="md:max-w-md p-4">
          {announcementToDelete && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2 text-base">
                  <IoMegaphoneOutline className="w-5 h-5 text-rose-600" />
                  <span>¿Eliminar este anuncio?</span>
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs sm:text-sm text-slate-500">
                  El anuncio <strong>{announcementToDelete.title}</strong> dejará de mostrarse en la bandeja de notificaciones de las empresas.
                </AlertDialogDescription>
              </AlertDialogHeader>

              <AlertDialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isDeletingAnnouncement}
                  onClick={() => setAnnouncementToDelete(null)}
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isDeletingAnnouncement}
                  onClick={handleConfirmDeleteAnnouncement}
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  {isDeletingAnnouncement ? (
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
        <DialogContent className="md:max-w-md md:max-h-[90dvh] overflow-y-auto p-3.5 sm:p-4 gap-2.5">
          {storeForSubscription && (
            <>
              <DialogHeader className="pr-8">
                <DialogTitle className="text-base">Gestionar plan</DialogTitle>
                <DialogDescription>{storeForSubscription.businessName}</DialogDescription>
              </DialogHeader>

              <div className="space-y-2.5 text-xs">
                {storeForSubscription.paymentProvider === 'mercadopago' && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[0.71875rem] text-amber-900">
                    Esta tienda tiene una suscripción recurrente activa en Mercado Pago. Si cambias el plan manualmente, se cancelará el débito automático anterior.
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-bold text-slate-800 block mb-1.5">Plan</Label>
                    <Select value={subPlanName} onValueChange={setSubPlanName}>
                      <SelectTrigger className="h-11 md:h-9 bg-[#edf2f7] border-transparent text-base md:text-xs font-bold">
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
                      <SelectTrigger className="h-11 md:h-9 bg-[#edf2f7] border-transparent text-base md:text-xs font-semibold">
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
                      className="h-11 md:h-9 bg-[#edf2f7] border-transparent focus-visible:bg-white font-mono text-base md:text-xs"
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
                          className="h-11 md:h-7"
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
                    className="h-11 md:h-9 bg-[#edf2f7] border-transparent focus-visible:bg-white text-base md:text-xs"
                  />
                </div>

                <Button
                  type="button"
                  disabled={isSubmittingSub}
                  onClick={handleConfirmSubscription}
                  className="w-full h-12 md:h-9"
                >
                  {isSubmittingSub ? 'Guardando...' : 'Guardar plan'}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 10. Modal: Confirmación de Suspensión / Reactivación Masiva */}
      <AlertDialog
        open={Boolean(bulkToggleConfig)}
        onOpenChange={(open) => !open && !isSubmittingBulkToggle && setBulkToggleConfig(null)}
      >
        <AlertDialogContent className="md:max-w-md p-0 gap-0 overflow-hidden">
          {bulkToggleConfig && (
            <>
              <AlertDialogHeader className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50">
                <AlertDialogTitle className="text-sm flex items-center gap-2">
                  {bulkToggleConfig.isDisabled ? (
                    <IoCloseCircleOutline className="w-5 h-5 text-rose-600" />
                  ) : (
                    <IoCheckmarkCircleOutline className="w-5 h-5 text-emerald-600" />
                  )}
                  <span>
                    {bulkToggleConfig.isDisabled
                      ? `Suspender ${bulkToggleConfig.stores.length} empresa(s)`
                      : `Reactivar ${bulkToggleConfig.stores.length} empresa(s)`}
                  </span>
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs text-slate-500">
                  {bulkToggleConfig.isDisabled
                    ? 'Los catálogos y paneles administrativos de las empresas seleccionadas quedarán suspendidos.'
                    : 'Las empresas seleccionadas volverán a estar operativas inmediatamente.'}
                </AlertDialogDescription>
              </AlertDialogHeader>

              <div className="p-3.5 space-y-2.5">
                <div className="text-xs text-slate-600 bg-slate-50 rounded-xl border border-slate-200/80 p-3 max-h-32 overflow-y-auto space-y-1">
                  {bulkToggleConfig.stores.slice(0, 8).map((st) => (
                    <div key={st.id} className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 truncate">{st.businessName}</span>
                      <span className="text-xs font-mono text-slate-400 shrink-0">/{st.username}</span>
                    </div>
                  ))}
                  {bulkToggleConfig.stores.length > 8 && (
                    <p className="text-xs text-slate-400 pt-1">
                      +{bulkToggleConfig.stores.length - 8} empresa(s) más...
                    </p>
                  )}
                </div>

                <div>
                  <Label className="text-xs font-bold text-slate-700 block mb-1">
                    Motivo de la acción (opcional):
                  </Label>
                  <Textarea
                    rows={2}
                    placeholder={
                      bulkToggleConfig.isDisabled
                        ? 'Ej: Verificación administrativa o incumplimiento de términos...'
                        : 'Ej: Regularización verificada por soporte...'
                    }
                    value={bulkToggleReason}
                    onChange={(e) => setBulkToggleReason(e.target.value)}
                    className="min-h-16 bg-slate-50 text-base md:text-xs"
                  />
                </div>
              </div>

              <AlertDialogFooter className="px-3.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-2.5 bg-slate-50 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSubmittingBulkToggle}
                  onClick={() => setBulkToggleConfig(null)}
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant={bulkToggleConfig.isDisabled ? 'destructive' : 'default'}
                  size="sm"
                  disabled={isSubmittingBulkToggle}
                  onClick={handleConfirmBulkToggle}
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  {isSubmittingBulkToggle ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Procesando...</span>
                    </>
                  ) : bulkToggleConfig.isDisabled ? (
                    `Suspender (${bulkToggleConfig.stores.length})`
                  ) : (
                    `Reactivar (${bulkToggleConfig.stores.length})`
                  )}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      {/* 11. Modal: Enviar Aviso Directo / Masivo a Empresas */}
      <Dialog
        open={Boolean(storesForNotice)}
        onOpenChange={(open) => !open && !isSubmittingNotice && setStoresForNotice(null)}
      >
        <DialogContent className="md:max-w-md md:max-h-[90dvh] overflow-y-auto p-0 gap-0">
          {storesForNotice && (
            <>
              <DialogHeader className="px-3.5 py-2.5 pr-10 border-b border-slate-100 bg-slate-50 md:rounded-t-2xl">
                <DialogTitle className="text-sm flex items-center gap-2">
                  <IoMegaphoneOutline className="w-5 h-5 text-[#164e43]" />
                  <span>
                    {storesForNotice.length === 1
                      ? `Aviso para ${storesForNotice[0].businessName}`
                      : `Enviar aviso a ${storesForNotice.length} empresas`}
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  El comunicado aparecerá en la bandeja de Notificaciones de cada empresa seleccionada.
                </DialogDescription>
              </DialogHeader>

              <div className="p-3.5 space-y-2.5">
                {storesForNotice.length > 1 && (
                  <div className="text-xs text-slate-600 bg-slate-50 rounded-xl border border-slate-200/80 px-3 py-2 max-h-24 overflow-y-auto">
                    <span className="font-semibold text-slate-700">Destinatarios: </span>
                    <span>
                      {storesForNotice.map((s) => s.businessName).join(', ')}
                    </span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <Label className="text-xs font-bold text-slate-700">Etiqueta (Badge):</Label>
                    {NEWS_BADGE_CONFIG[noticeBadge] && (
                      <Badge
                        size="xs"
                        className={`uppercase rounded border ${NEWS_BADGE_CONFIG[noticeBadge].bg} ${NEWS_BADGE_CONFIG[noticeBadge].text} ${NEWS_BADGE_CONFIG[noticeBadge].border}`}
                      >
                        {noticeBadge}
                      </Badge>
                    )}
                  </div>
                  <Select value={noticeBadge} onValueChange={setNoticeBadge}>
                    <SelectTrigger className="h-11 md:h-9 bg-slate-50 text-base md:text-xs font-bold">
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
                    Asunto del Aviso:
                  </Label>
                  <Input
                    type="text"
                    placeholder="Ej: Regularización de datos o recordatorio importante"
                    value={noticeTitle}
                    onChange={(e) => setNoticeTitle(e.target.value)}
                    className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
                  />
                </div>

                <div>
                  <Label className="text-xs font-bold text-slate-700 block mb-1">
                    Mensaje para la empresa:
                  </Label>
                  <Textarea
                    rows={3}
                    placeholder="Escribe el mensaje que verá el comercio..."
                    value={noticeDescription}
                    onChange={(e) => setNoticeDescription(e.target.value)}
                    className="bg-slate-50 text-base md:text-xs leading-relaxed"
                  />
                </div>
              </div>

              <DialogFooter className="px-3.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-2.5 bg-slate-50 border-t border-slate-100 md:rounded-b-2xl gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSubmittingNotice}
                  onClick={() => setStoresForNotice(null)}
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isSubmittingNotice || !noticeTitle.trim() || !noticeDescription.trim()}
                  onClick={handleConfirmSendNotice}
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  {isSubmittingNotice ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Enviando...</span>
                    </>
                  ) : (
                    `Enviar Aviso (${storesForNotice.length})`
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
