import React, { useEffect, useRef, useState } from 'react';
import {
  IoAddOutline,
  IoCardOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoCodeWorkingOutline,
  IoCopyOutline,
  IoCubeOutline,
  IoDownloadOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoGlobeOutline,
  IoKeyOutline,
  IoLogoWhatsapp,
  IoNotificationsOutline,
  IoOpenOutline,
  IoPeopleOutline,
  IoPhonePortraitOutline,
  IoRefreshOutline,
  IoShieldCheckmarkOutline,
  IoSparklesOutline,
  IoStorefrontOutline,
  IoTrashOutline,
  IoVolumeHighOutline,
} from '../../components/Icons';
import { StoreSettings } from '../../types';
import { notifyAction } from '../../components/ActionToast';
import { normalizePublicIntegrationOrigin } from '../../../lib/publicOrigin';
import {
  buildStoreInviteUrl,
  createStoreInvitationApi,
  getActiveSession,
  revokeStoreInvitationApi,
} from '../../services/storeService';
import { supabase } from '../../utils/supabase';
import { playNotificationSound } from '../../utils/notificationSound';
import { resolveStorePermissions } from '../../utils/rolePermissions';
import {
  PUSH_STATE_CHANGED_EVENT,
  disableStorePushNotifications,
  enableStorePushNotifications,
  getBrowserNotificationPermission,
  getPushStatusSnapshot,
  isPushBlockedByIframe,
  isPushNotificationSupported,
  sendTestPushNotification,
  showOrderNotificationViaSW,
  subscribeBrowserPermissionChanges,
} from '../../services/pushNotificationService';
import {
  BusinessApiKeyItem,
  BusinessBillingCard,
  BusinessPendingInvite,
  BusinessWorkspaceConfig,
  loadWorkspaceConfig,
  saveWorkspaceConfigSection,
  setPendingInvitesLocally,
} from '../../services/workspaceConfigService';

import { isPlainLeftClick, pathFromState } from '../../routing/dashboardRoutes';
import { Avatar, AvatarFallback } from '../../components/ui/avatar';
import { Button } from '../../components/ui/button';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '../../components/ui/empty';
import { Field, FieldLabel } from '../../components/ui/field';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Badge } from '../../components/ui/badge';
import { Switch } from '../../components/ui/switch';
import { ScrollArea, ScrollBar } from '../../components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../../components/ui/collapsible';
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
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';

export type BusinessConfigTabId =
  | 'cuenta'
  | 'miembros'
  | 'modulos'
  | 'maya'
  | 'notificaciones'
  | 'metodos_pago'
  | 'api_keys';

interface BusinessConfigViewProps {
  settings: StoreSettings;
  currentUserEmail?: string;
  businessName: string;
  setBusinessName: (v: string) => void;
  country: string;
  setCountry: (v: string) => void;
  currency: string;
  setCurrency: (v: string) => void;
  email: string;
  isAccountDisabled: boolean;
  onOpenEmailModal: () => void;
  onToggleDisableModal: () => void;
  onSaveBusinessBasics: () => Promise<boolean> | void;
  onLogoutEverywhere?: () => Promise<void> | void;
  initialTab?: BusinessConfigTabId;
  activeTab?: BusinessConfigTabId;
  onTabChange?: (tab: BusinessConfigTabId) => void;
  onSyncModulesState?: (patch: Partial<Pick<StoreSettings, 'moduleMayoristas'>>) => void;
  onNavigateToProducts?: () => void;
  collapseSignal?: number;
}

const COUNTRY_OPTIONS = [
  'Argentina',
  'Bolivia',
  'Brasil',
  'Chile',
  'Colombia',
  'Costa Rica',
  'Ecuador',
  'España',
  'Guatemala',
  'México',
  'Panamá',
  'Paraguay',
  'Perú',
  'Uruguay',
  'Venezuela',
];
const CURRENCY_OPTIONS = [
  'PEN - Sol Peruano',
  'USD - Dólar Estadounidense',
  'ARS - Peso Argentino',
  'BOB - Boliviano',
  'BRL - Real Brasileño',
  'CLP - Peso Chileno',
  'COP - Peso Colombiano',
  'CRC - Colón Costarricense',
  'EUR - Euro',
  'GTQ - Quetzal Guatemalteco',
  'MXN - Peso Mexicano',
  'PAB - Balboa Panameño',
  'PYG - Guaraní Paraguayo',
  'UYU - Peso Uruguayo',
  'VES - Bolívar Venezolano',
];

export const BusinessConfigView: React.FC<BusinessConfigViewProps> = ({
  settings,
  currentUserEmail,
  businessName,
  setBusinessName,
  country,
  setCountry,
  currency,
  setCurrency,
  email,
  isAccountDisabled,
  onOpenEmailModal,
  onToggleDisableModal,
  onSaveBusinessBasics,
  onLogoutEverywhere,
  initialTab = 'cuenta',
  activeTab: controlledActiveTab,
  onTabChange,
  onSyncModulesState,
  onNavigateToProducts,
  collapseSignal = 0,
}) => {
  const [dangerZoneOpen, setDangerZoneOpen] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [pendingInvitesOpen, setPendingInvitesOpen] = useState(false);
  const [corsOpenByKeyId, setCorsOpenByKeyId] = useState<Record<string, boolean>>({});
  const [headlessToolsOpen, setHeadlessToolsOpen] = useState(false);
  const [internalActiveTab, setInternalActiveTab] = useState<BusinessConfigTabId>(
    controlledActiveTab ?? initialTab
  );
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const setActiveTab = (next: BusinessConfigTabId) => {
    setInternalActiveTab(next);
    onTabChange?.(next);
  };

  useEffect(() => {
    setInternalActiveTab(controlledActiveTab ?? initialTab);
  }, [controlledActiveTab, initialTab]);

  useEffect(() => {
    if (!collapseSignal) return;
    setDangerZoneOpen(false);
    setSessionsOpen(false);
    setPendingInvitesOpen(false);
    setCorsOpenByKeyId({});
    setHeadlessToolsOpen(false);
  }, [collapseSignal]);

  const activeSession = getActiveSession();
  const resolvedCurrentUserEmail = (currentUserEmail || activeSession?.email || '')
    .trim()
    .toLowerCase();
  const resolvedOwnerName = activeSession?.fullName?.trim() || '';

  const reloadBiz = () =>
    loadWorkspaceConfig(settings.username, {
      storeName: settings.businessName,
      email: settings.email,
      phone: settings.whatsappNumber || settings.personalPhone,
      country: settings.country,
      currency: settings.currency,
      ownerName: resolvedOwnerName,
    });

  const [wsBundle, setWsBundle] = useState(() => reloadBiz());

  useEffect(() => {
    setWsBundle(reloadBiz());
    const onWsChanged = (e: Event) => {
      const section = (e as CustomEvent)?.detail?.section;
      if (
        section === 'business' ||
        section === 'workspaceHydration' ||
        section === 'serverHydration'
      ) {
        setWsBundle(reloadBiz());
      }
    };
    window.addEventListener('lidini:workspace-cfg-changed', onWsChanged);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', onWsChanged);
  }, [settings.username, settings.businessName, settings.email, settings.country, settings.currency, settings.members, resolvedCurrentUserEmail]);

  const biz: BusinessWorkspaceConfig = wsBundle.business;

  const updateBusiness = (next: Partial<BusinessWorkspaceConfig>) => {
    const merged: BusinessWorkspaceConfig = { ...biz, ...next };
    setWsBundle((prev) => ({ ...prev, business: merged }));
    saveWorkspaceConfigSection(settings.username, 'business', merged);
  };

  // Modals states
  const [deleteBusinessModalOpen, setDeleteBusinessModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [logoutEverywhereModalOpen, setLogoutEverywhereModalOpen] = useState(false);

  const [pushSupported] = useState<boolean>(() => isPushNotificationSupported());
  const [pushPermission, setPushPermission] = useState(() => getBrowserNotificationPermission());
  const [pushBlockedByIframe, setPushBlockedByIframe] = useState<boolean>(() =>
    isPushBlockedByIframe()
  );
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(false);
  const [pushBusy, setPushBusy] = useState<boolean>(false);
  const [pushTestBusy, setPushTestBusy] = useState<boolean>(false);

  useEffect(() => {
    const syncPush = async () => {
      const snap = await getPushStatusSnapshot(settings.id);
      setPushPermission(snap.permission);
      setPushSubscribed(snap.subscribed);
      setPushBlockedByIframe(snap.blockedByIframe);
    };
    void syncPush();
    window.addEventListener(PUSH_STATE_CHANGED_EVENT, syncPush);
    const unsubPermChanges = subscribeBrowserPermissionChanges(() => {
      void syncPush();
    });
    return () => {
      window.removeEventListener(PUSH_STATE_CHANGED_EVENT, syncPush);
      unsubPermChanges();
    };
  }, [settings.id]);

  // Members tab
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'Admin' | 'Usuario'>('Admin');
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [lastCreatedInvite, setLastCreatedInvite] = useState<BusinessPendingInvite | null>(null);
  const [roleHelpOpen, setRoleHelpOpen] = useState(false);

  // Modules tab
  const [moduleGuideModal, setModuleGuideModal] = useState<'mayoristas' | 'asesores' | null>(null);

  // Maya numbers tab
  const [addMayaModalOpen, setAddMayaModalOpen] = useState(false);
  const [newMayaLabel, setNewMayaLabel] = useState('');
  const [newMayaPhone, setNewMayaPhone] = useState('');
  const [newMayaPerms, setNewMayaPerms] = useState<'Completo' | 'Solo consultas'>('Completo');

  // Notifications tab
  const [newRecipientInput, setNewRecipientInput] = useState('');

  // Billing cards tab
  const [addCardModalOpen, setAddCardModalOpen] = useState(false);
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');

  // API keys tab
  const [createKeyModalOpen, setCreateKeyModalOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyType, setNewKeyType] = useState<'publishable' | 'secret'>('publishable');
  const [newKeyScope, setNewKeyScope] = useState<BusinessApiKeyItem['scope']>('Lectura y escritura');
  const [newKeyOrigins, setNewKeyOrigins] = useState<string[]>([
    'http://localhost:3000',
    'http://localhost:5173',
  ]);
  const [newKeyOriginInput, setNewKeyOriginInput] = useState('');
  const [newKeyShowOriginForm, setNewKeyShowOriginForm] = useState(false);
  const [originDraftByKeyId, setOriginDraftByKeyId] = useState<Record<string, string>>({});
  const [originFormKeyId, setOriginFormKeyId] = useState<string | null>(null);
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>({});
  const [sessionPlaintextKeys, setSessionPlaintextKeys] = useState<Record<string, string>>({});
  const [skillDownloading, setSkillDownloading] = useState(false);
  const [apiDocsModalOpen, setApiDocsModalOpen] = useState(false);

  const tabsListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const activeEl = tabsListRef.current?.querySelector<HTMLElement>('[data-state="active"]');
    activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [activeTab]);

  const tabs: Array<{ id: BusinessConfigTabId; label: string }> = [
    { id: 'cuenta', label: 'Cuenta' },
    { id: 'miembros', label: 'Gestión de miembros' },
    { id: 'modulos', label: 'Módulos' },
    { id: 'maya', label: 'Maya' },
    { id: 'notificaciones', label: 'Notificaciones' },
    { id: 'metodos_pago', label: 'Métodos de pago' },
    { id: 'api_keys', label: 'Claves API' },
  ];

  const handleToggleSound = () => {
    const next = !biz.notifications.soundEnabled;
    updateBusiness({
      notifications: { ...biz.notifications, soundEnabled: next },
    });
    try {
      localStorage.setItem('lidini_notif_sound', String(next));
      window.dispatchEvent(new CustomEvent('lidini:notif-sound-changed', { detail: { enabled: next } }));
    } catch {
      // ignore
    }
    if (next) {
      playNotificationSound('order', true);
    }
  };

  const perms = resolveStorePermissions(settings);
  const isReadOnlyMember = perms.isRestrictedUser;
  const canEditIdentity = perms.canEditStoreIdentity;
  const totalTeamCount = biz.members.length + biz.pendingInvites.length;
  const canInviteMore = totalTeamCount < 15 && perms.canManageTeam;

  const handleCopyInviteLink = async (invite: BusinessPendingInvite) => {
    if (!invite.inviteToken) {
      notifyAction('Recarga la página para generar el enlace de esta invitación.', 'info');
      return;
    }
    const url = buildStoreInviteUrl(invite.inviteToken);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInviteId(invite.id);
      window.setTimeout(() => {
        setCopiedInviteId((prev) => (prev === invite.id ? null : prev));
      }, 2200);
      notifyAction('Enlace de invitación copiado', 'success');
    } catch {
      notifyAction(`Copia este enlace: ${url}`, 'info');
    }
  };

  const buildWhatsappInviteHref = (invite: BusinessPendingInvite): string => {
    if (!invite.inviteToken) return '#';
    const inviteUrl = buildStoreInviteUrl(invite.inviteToken);
    const storeName = (settings.businessName || settings.username || 'nuestro negocio').trim();
    const message = `Hola, te invito a unirte al equipo de *${storeName}* en Lidini como ${invite.role}.\n\nIngresa con tu correo (${invite.email}) usando este enlace:\n${inviteUrl}`;
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  };

  const handleInviteMember = async () => {
    if (isCreatingInvite) return;
    if (isReadOnlyMember) {
      notifyAction('Solo propietarios o administradores pueden invitar miembros.', 'error');
      return;
    }
    if (totalTeamCount >= 15) {
      notifyAction('Alcanzaste el límite de 15 miembros en tu plan.', 'error');
      return;
    }
    const clean = inviteEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      notifyAction('Ingresa un correo electrónico válido.', 'error');
      return;
    }
    if (
      biz.members.some((m) => m.email.toLowerCase() === clean) ||
      biz.pendingInvites.some((p) => p.email.toLowerCase() === clean)
    ) {
      notifyAction('Este correo ya pertenece al equipo o tiene una invitación pendiente.', 'info');
      return;
    }

    setIsCreatingInvite(true);
    try {
      const res = await createStoreInvitationApi(settings.username, clean, inviteRole);
      if (!res.success || !res.invite) {
        notifyAction(res.error || 'No se pudo generar la invitación.', 'error');
        return;
      }

      const createdInvite: BusinessPendingInvite = {
        id: res.invite.id,
        email: res.invite.email,
        role: res.invite.role,
        sentAt: res.invite.sentAt,
        inviteToken: res.invite.inviteToken,
      };
      const nextInvites = [
        createdInvite,
        ...biz.pendingInvites.filter((i) => i.email.toLowerCase() !== clean),
      ];
      setWsBundle((prev) => ({
        ...prev,
        business: { ...prev.business, pendingInvites: nextInvites },
      }));
      setPendingInvitesLocally(settings.username, nextInvites);
      setLastCreatedInvite(createdInvite);
      setInviteEmail('');
      notifyAction(`Enlace de invitación listo para ${clean}`, 'success');
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleRevokePendingInvite = async (invite: BusinessPendingInvite) => {
    if (isReadOnlyMember || revokingInviteId) return;
    setRevokingInviteId(invite.id);
    try {
      const res = await revokeStoreInvitationApi(settings.username, invite.id);
      if (!res.success) {
        notifyAction(res.error || 'No se pudo eliminar la invitación.', 'error');
        return;
      }
      const nextInvites = biz.pendingInvites.filter((i) => i.id !== invite.id);
      setWsBundle((prev) => ({
        ...prev,
        business: { ...prev.business, pendingInvites: nextInvites },
      }));
      setPendingInvitesLocally(settings.username, nextInvites);
      if (lastCreatedInvite?.id === invite.id) {
        setLastCreatedInvite(null);
      }
      notifyAction(`Invitación cancelada para ${invite.email}`, 'info');
    } finally {
      setRevokingInviteId(null);
    }
  };

  const handleUpdateMemberRole = (memberId: string, nextRole: 'Admin' | 'Usuario') => {
    if (isReadOnlyMember) {
      notifyAction('Solo propietarios o administradores pueden cambiar roles.', 'error');
      return;
    }
    const target = biz.members.find((m) => m.id === memberId);
    if (!target || target.isOwner || target.role === nextRole) return;
    updateBusiness({
      members: biz.members.map((m) => (m.id === memberId ? { ...m, role: nextRole } : m)),
    });
    notifyAction(`Rol de ${target.name || target.email} actualizado a ${nextRole}`, 'success');
  };

  const handleRemoveMember = (memberId: string) => {
    if (isReadOnlyMember) {
      notifyAction('Solo propietarios o administradores pueden quitar miembros.', 'error');
      return;
    }
    const target = biz.members.find((m) => m.id === memberId);
    if (!target || target.isOwner) return;
    updateBusiness({
      members: biz.members.filter((m) => m.id !== memberId),
    });
    notifyAction(`Acceso revocado para ${target.name || target.email}`, 'info');
  };

  const handleAddMayaNumber = () => {
    if (!perms.canEditStoreSettings) {
      notifyAction('Solo propietarios o administradores pueden configurar números de Maya.', 'error');
      return;
    }
    const cleanPhone = newMayaPhone.trim();
    if (!cleanPhone) {
      notifyAction('Ingresa el número de WhatsApp.', 'error');
      return;
    }
    updateBusiness({
      mayaNumbers: [
        ...biz.mayaNumbers,
        {
          id: `maya-${Date.now()}`,
          label: newMayaLabel.trim() || 'Administrador',
          phone: cleanPhone,
          permissions: newMayaPerms,
          active: true,
        },
      ],
    });
    setNewMayaLabel('');
    setNewMayaPhone('');
    setAddMayaModalOpen(false);
    notifyAction('Número autorizado para Maya guardado', 'success');
  };

  const handleAddCard = () => {
    if (!perms.canManageBilling) {
      notifyAction('Solo propietarios o administradores pueden gestionar métodos de pago.', 'error');
      return;
    }
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 12 || !cardExpiry.trim() || !cardHolder.trim()) {
      notifyAction('Completa los datos de la tarjeta.', 'error');
      return;
    }
    const brand: BusinessBillingCard['brand'] = digits.startsWith('5')
      ? 'Mastercard'
      : digits.startsWith('3')
      ? 'Amex'
      : 'Visa';
    const nextCard: BusinessBillingCard = {
      id: `card-${Date.now()}`,
      brand,
      last4: digits.slice(-4),
      expiry: cardExpiry.trim(),
      holderName: cardHolder.trim(),
      isDefault: biz.billingCards.length === 0,
    };
    updateBusiness({ billingCards: [...biz.billingCards, nextCard] });
    setCardHolder('');
    setCardNumber('');
    setCardExpiry('');
    setAddCardModalOpen(false);
    notifyAction('Tarjeta guardada correctamente', 'success');
  };

  const normalizeClientOrigin = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.includes('*')) return null;
    try {
      const candidate = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : trimmed.startsWith('localhost') || trimmed.startsWith('127.0.0.1')
          ? `http://${trimmed}`
          : `https://${trimmed}`;
      const u = new URL(candidate);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (
        u.protocol === 'http:' &&
        !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname.toLowerCase())
      ) {
        return null;
      }
      return u.origin.toLowerCase();
    } catch {
      return null;
    }
  };

  const generateHexToken = (bytesLen = 18): string => {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const arr = new Uint8Array(bytesLen);
      window.crypto.getRandomValues(arr);
      return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  };

  const handleCreateApiKey = () => {
    if (!perms.canManageApiKeys) {
      notifyAction('Solo propietarios o administradores pueden crear claves API.', 'error');
      return;
    }
    const isPublishable = newKeyType === 'publishable';
    const name =
      newKeyName.trim() || (isPublishable ? 'Storefront Headless' : 'Integración Backend / MCP');
    const rand = generateHexToken(18);
    const full = isPublishable ? `pk_live_${rand}` : `sk_live_${rand}`;
    const maskedPreview = `${full.slice(0, 10)}...${full.slice(-4)}`;
    const newId = `key-${Date.now()}`;
    const cleanOrigins = isPublishable
      ? Array.from(
          new Set(
            [...newKeyOrigins, ...(newKeyOriginInput.trim() ? [newKeyOriginInput] : [])]
              .map((o) => normalizeClientOrigin(o))
              .filter((o): o is string => Boolean(o))
          )
        )
      : [];
    const item: BusinessApiKeyItem = {
      id: newId,
      name,
      prefix: full.slice(0, 12),
      secretPreview: maskedPreview,
      rawKey: full,
      keyType: isPublishable ? 'publishable' : 'secret',
      publicKey: isPublishable ? full : null,
      allowedOrigins: cleanOrigins,
      scope: isPublishable ? 'Storefront público' : newKeyScope,
      createdAt: new Date().toLocaleDateString('es-PE'),
      lastUsedAt: 'Sin uso aún',
      active: true,
    };
    setSessionPlaintextKeys((prev) => ({ ...prev, [newId]: full }));
    updateBusiness({ apiKeys: [item, ...biz.apiKeys] });
    setRevealedKeyIds((prev) => ({ ...prev, [newId]: true }));
    setNewKeyName('');
    setNewKeyOriginInput('');
    setNewKeyShowOriginForm(false);
    setCreateKeyModalOpen(false);
    notifyAction(
      isPublishable
        ? 'Llave pública (pk_live_) creada para tu storefront.'
        : 'Llave secreta (sk_live_) creada. Guárdala ahora, no se volverá a mostrar completa.',
      'success'
    );
  };

  const handleAddOriginToKey = (keyId: string, rawOrigin: string) => {
    const normalized = normalizeClientOrigin(rawOrigin);
    if (!normalized) {
      notifyAction(
        'Ingresa un origen válido (ej: https://mitienda.com o http://localhost:3000).',
        'error'
      );
      return;
    }
    updateBusiness({
      apiKeys: biz.apiKeys.map((k) => {
        if (k.id !== keyId) return k;
        const current = Array.isArray(k.allowedOrigins) ? k.allowedOrigins : [];
        if (current.includes(normalized)) return k;
        return { ...k, allowedOrigins: [...current, normalized] };
      }),
    });
    setOriginDraftByKeyId((prev) => ({ ...prev, [keyId]: '' }));
    setOriginFormKeyId(null);
    setCorsOpenByKeyId((prev) => ({ ...prev, [keyId]: true }));
    notifyAction(`Origen ${normalized} autorizado`, 'success');
  };

  const handleRemoveOriginFromKey = (keyId: string, originToRemove: string) => {
    updateBusiness({
      apiKeys: biz.apiKeys.map((k) =>
        k.id === keyId
          ? {
              ...k,
              allowedOrigins: (k.allowedOrigins || []).filter((o) => o !== originToRemove),
            }
          : k
      ),
    });
    notifyAction('Origen eliminado', 'info');
  };

  const fetchOfficialSkillMarkdown = async (): Promise<string> => {
    const activePub = biz.apiKeys.find(
      (k) => k.keyType === 'publishable' && k.active && (k.publicKey || sessionPlaintextKeys[k.id])
    );
    const activePubKey =
      (activePub && (activePub.publicKey || sessionPlaintextKeys[activePub.id])) || '';
    const qs = new URLSearchParams();
    if (settings.username) qs.set('store', settings.username);
    if (activePubKey) qs.set('pk', activePubKey);
    const resp = await fetch(`/api/storefront/skill.md?${qs.toString()}`);
    if (!resp.ok) {
      throw new Error('No se pudo obtener la guía SKILL.md');
    }
    return resp.text();
  };

  const handleCopySkillMd = async () => {
    setSkillDownloading(true);
    try {
      const md = await fetchOfficialSkillMarkdown();
      await navigator.clipboard?.writeText(md);
      notifyAction('SKILL.md copiada al portapapeles', 'success');
    } catch {
      notifyAction('No se pudo copiar SKILL.md en este momento', 'error');
    } finally {
      setSkillDownloading(false);
    }
  };

  const handleDownloadSkillMd = async () => {
    setSkillDownloading(true);
    try {
      const md = await fetchOfficialSkillMarkdown();
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `LIDINI_STOREFRONT_SKILL_${settings.username || 'tienda'}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notifyAction('SKILL.md descargada', 'success');
    } catch {
      notifyAction('No se pudo descargar SKILL.md en este momento', 'error');
    } finally {
      setSkillDownloading(false);
    }
  };

  return (
    <div className="w-full space-y-3 md:space-y-2.5">
      <h1 className="text-[1.375rem] md:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
        Configuración de tu negocio
      </h1>

      {/* 7-Tab Horizontal Strip */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as BusinessConfigTabId)}
        className="w-full"
      >
        <ScrollArea type="auto" className="w-full pb-2.5">
          <TabsList
            ref={tabsListRef}
            className="w-max min-w-full max-w-none overflow-visible justify-start md:justify-start bg-slate-100/90 border border-slate-200/70 rounded-xl p-1 md:p-0.5 h-auto"
          >
            {tabs.map((tab) => {
              const href = pathFromState({
                tab: 'configuracion',
                subtab: tab.id === 'api_keys' ? 'cuenta-api-keys' : 'cuenta',
                businessConfigTab: tab.id,
              });
              return (
                <TabsTrigger
                  key={tab.id}
                  value={tab.id}
                  asChild
                  className="min-h-11 md:min-h-8 rounded-lg px-3 py-2 md:px-2.5 md:py-1 text-sm md:text-xs font-semibold data-[state=active]:text-slate-900 select-none active:scale-[0.98]"
                >
                  <a
                    href={href}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      setActiveTab(tab.id);
                    }}
                  >
                    {tab.label}
                  </a>
                </TabsTrigger>
              );
            })}
          </TabsList>
          <ScrollBar
            orientation="horizontal"
            className="h-2 [&_[data-slot=scroll-area-thumb]]:bg-slate-300 hover:[&_[data-slot=scroll-area-thumb]]:bg-slate-400"
          />
        </ScrollArea>
      </Tabs>

      {/* TAB 1: Cuenta */}
      {activeTab === 'cuenta' && (
        <div className="space-y-3 md:space-y-2.5 animate-fade-in">
          <div className="bg-white rounded-2xl border border-slate-200/85 p-3.5 md:p-4 space-y-3 md:space-y-2.5">
            <h2 className="text-base md:text-[0.9375rem] font-bold text-slate-900">Mi negocio</h2>

            <Field className="gap-1.5 md:gap-1">
              <FieldLabel className="text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800">
                Nombre de tu negocio
              </FieldLabel>
              <Input
                type="text"
                value={businessName}
                disabled={!perms.canEditStoreSettings}
                onChange={(e) => setBusinessName(e.target.value)}
                className="h-11 md:h-9 rounded-xl bg-slate-50 border-slate-200 focus:bg-white text-base md:text-[0.8125rem] text-slate-900 disabled:opacity-65"
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800 mb-1.5 md:mb-1">País</Label>
                <Select
                  value={country || COUNTRY_OPTIONS[0]}
                  disabled={!perms.canEditStoreSettings}
                  onValueChange={setCountry}
                >
                  <SelectTrigger className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem] font-normal text-slate-800 disabled:opacity-65">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COUNTRY_OPTIONS.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800 mb-1.5 md:mb-1">Moneda</Label>
                <Select
                  value={
                    CURRENCY_OPTIONS.find((opt) =>
                      opt.startsWith(String(currency || 'PEN').toUpperCase())
                    ) || biz.currency || CURRENCY_OPTIONS[0]
                  }
                  disabled={!perms.canEditStoreSettings}
                  onValueChange={(selected) => {
                    if (!perms.canEditStoreSettings) return;
                    const code = selected.split(' - ')[0].trim().toUpperCase();
                    if (code) setCurrency(code);
                    updateBusiness({ currency: selected });
                  }}
                >
                  <SelectTrigger className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem] font-normal text-slate-800 disabled:opacity-65">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCY_OPTIONS.map((curr) => (
                      <SelectItem key={curr} value={curr}>
                        {curr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5">
              <div className="flex-1">
                <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800 mb-1.5 md:mb-1">
                  Correo electrónico de acceso del propietario
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="email"
                    value={email}
                    readOnly
                    className="flex-1 h-11 md:h-9 rounded-xl bg-slate-100 border-slate-200 text-base md:text-[0.8125rem] text-slate-700"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canEditIdentity}
                    onClick={onOpenEmailModal}
                    title={!canEditIdentity ? 'Solo el propietario del negocio puede cambiar el correo principal' : undefined}
                    className="h-11 md:h-9 rounded-xl text-sm md:text-[0.78125rem] font-semibold disabled:opacity-50 select-none active:scale-[0.98]"
                  >
                    Modificar
                  </Button>
                </div>
              </div>

              <Button
                type="button"
                disabled={!perms.canEditStoreSettings}
                onClick={() => void onSaveBusinessBasics()}
                className="h-11 md:h-9 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold disabled:opacity-50 select-none active:scale-[0.98]"
              >
                Guardar cambios
              </Button>
            </div>
            {isReadOnlyMember && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2">
                Tu cuenta tiene rol <strong>Usuario</strong>. Solo propietarios o administradores pueden modificar estos datos del negocio.
              </p>
            )}
            {!isReadOnlyMember && !canEditIdentity && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
                Tienes rol <strong>Admin</strong>. Puedes editar la configuración general, pero solo el <strong>Propietario</strong> puede cambiar el correo de acceso o pausar/eliminar el negocio.
              </p>
            )}
          </div>

          {/* Zona de peligro */}
          <Collapsible open={dangerZoneOpen} onOpenChange={setDangerZoneOpen} className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="group w-full min-h-11 p-3.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50/70 transition-colors cursor-pointer select-none"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-base md:text-sm font-bold text-slate-900">Zona de peligro</h3>
                  {isAccountDisabled && (
                    <Badge variant="secondary" size="xs" className="rounded-full bg-amber-100 text-amber-800">
                      Tienda pausada
                    </Badge>
                  )}
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 shrink-0">
                  <span className="hidden sm:inline">Opciones</span>
                  <IoChevronDownOutline className="w-4 h-4 transition-transform group-data-[state=open]:rotate-180" />
                </span>
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="px-3.5 pb-3.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!canEditIdentity}
                onClick={onToggleDisableModal}
                className="h-11 md:h-9 rounded-xl text-sm md:text-[0.78125rem] font-semibold text-slate-700 disabled:opacity-50 select-none active:scale-[0.98]"
              >
                {isAccountDisabled ? 'Habilitar tienda web' : 'Pausar tienda web'}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={!canEditIdentity}
                onClick={() => setDeleteBusinessModalOpen(true)}
                className="h-11 md:h-9 rounded-xl bg-rose-700 hover:bg-rose-800 text-sm md:text-[0.78125rem] font-semibold disabled:opacity-50 select-none active:scale-[0.98]"
              >
                Eliminar negocio
              </Button>
              {!canEditIdentity && (
                <span className="text-xs md:text-[0.71875rem] text-slate-500">
                  Solo el propietario puede pausar o eliminar este negocio.
                </span>
              )}
            </CollapsibleContent>
          </Collapsible>

          {/* Sesiones de tu cuenta */}
          <Collapsible open={sessionsOpen} onOpenChange={setSessionsOpen} className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="group w-full min-h-11 p-3.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50/70 transition-colors cursor-pointer select-none"
              >
                <h3 className="text-base md:text-sm font-bold text-slate-900">Sesiones de tu cuenta</h3>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 shrink-0">
                  <span className="hidden sm:inline">Gestionar</span>
                  <IoChevronDownOutline className="w-4 h-4 transition-transform group-data-[state=open]:rotate-180" />
                </span>
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="px-3.5 pb-3.5 pt-2.5 border-t border-slate-100">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setLogoutEverywhereModalOpen(true)}
                className="h-11 md:h-9 rounded-xl text-sm md:text-xs font-semibold select-none active:scale-[0.98]"
              >
                Cerrar sesión en todos los dispositivos
              </Button>
            </CollapsibleContent>
          </Collapsible>
        </div>
      )}

      {/* TAB 2: Gestión de miembros */}
      {activeTab === 'miembros' && (
        <div className="space-y-3 md:space-y-2.5 animate-fade-in">
          {isReadOnlyMember && (
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
              Tienes rol <strong>Usuario</strong> en este negocio. Puedes consultar el equipo, pero solo propietarios o administradores pueden invitar miembros o cambiar roles.
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/85 p-3.5 space-y-2.5">
            <h2 className="text-base md:text-sm font-bold text-slate-900">Invita a tu equipo</h2>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                type="email"
                value={inviteEmail}
                disabled={!canInviteMore}
                data-dirty-ignore
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="nuevousuario@email.com"
                className="flex-1 h-11 md:h-9 rounded-xl bg-slate-50 border-slate-200 focus:bg-white text-base md:text-[0.8125rem] disabled:opacity-60"
              />
              <Select
                value={inviteRole}
                disabled={!canInviteMore}
                onValueChange={(v) => setInviteRole(v as 'Admin' | 'Usuario')}
              >
                <SelectTrigger className="w-full sm:w-[8.125rem] h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem] font-medium text-slate-800 disabled:opacity-60">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Admin">Admin</SelectItem>
                  <SelectItem value="Usuario">Usuario</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                disabled={!canInviteMore || isCreatingInvite}
                onClick={() => void handleInviteMember()}
                className="h-11 md:h-9 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold disabled:opacity-50 select-none active:scale-[0.98]"
              >
                {isCreatingInvite ? 'Creando enlace...' : 'Invitar'}
              </Button>
            </div>
            {lastCreatedInvite && lastCreatedInvite.inviteToken && (
              <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/70 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-sm md:text-[0.78125rem] font-semibold text-emerald-950 truncate">
                    Enlace creado para {lastCreatedInvite.email}
                  </p>
                  <p className="text-xs md:text-[0.71875rem] text-emerald-800/90 leading-normal">
                    Compártelo por WhatsApp o cópialo para que se una al equipo.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleCopyInviteLink(lastCreatedInvite)}
                    className="h-11 md:h-8 px-3 md:px-2.5 rounded-xl md:rounded-lg border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-950 text-sm md:text-xs font-semibold gap-1.5 select-none active:scale-[0.98]"
                  >
                    {copiedInviteId === lastCreatedInvite.id ? (
                      <>
                        <IoCheckmarkOutline className="w-4 h-4 md:w-3.5 md:h-3.5 text-emerald-600" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <IoCopyOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                        <span>Copiar enlace</span>
                      </>
                    )}
                  </Button>
                  <Button
                    asChild
                    size="sm"
                    className="h-11 md:h-8 px-3 md:px-2.5 rounded-xl md:rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-xs font-semibold gap-1.5 select-none active:scale-[0.98]"
                  >
                    <a
                      href={buildWhatsappInviteHref(lastCreatedInvite)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <IoLogoWhatsapp className="w-4 h-4 md:w-3.5 md:h-3.5" />
                      <span>Enviar por WhatsApp</span>
                    </a>
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base md:text-sm font-bold text-slate-900">Usuarios</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {biz.members.length} de 15 usuarios de tu plan
                </p>
              </div>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => setRoleHelpOpen(true)}
                className="px-0 min-h-11 md:min-h-0 h-auto text-xs font-semibold text-[#164e43]"
              >
                ¿Qué puede hacer cada rol?
              </Button>
            </div>

            <div className="divide-y divide-slate-100">
              {biz.members.map((m) => {
                const isCurrentUser = resolvedCurrentUserEmail
                  ? m.email.trim().toLowerCase() === resolvedCurrentUserEmail
                  : Boolean(m.isOwner);
                const displayName = (m.name || m.email.split('@')[0] || 'Usuario').trim();
                return (
                <div key={m.id} className="py-2.5 md:py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar className="size-9 md:size-8 shrink-0">
                      <AvatarFallback className="bg-[#164e43] text-white text-xs font-bold">
                        {(displayName[0] || 'U').toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm md:text-[0.8125rem] font-bold text-slate-900 truncate">{displayName}</span>
                        {isCurrentUser && (
                          <Badge variant="secondary" size="xs" className="rounded-full text-xs md:text-[0.6875rem]">
                            Tú
                          </Badge>
                        )}
                      </div>
                      {m.phone && <p className="text-xs md:text-[0.6875rem] text-slate-500">{m.phone}</p>}
                      <p className="text-xs md:text-[0.6875rem] text-slate-400 truncate">{m.email}</p>
                    </div>
                  </div>
                  {!m.isOwner && !isReadOnlyMember ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Select
                        value={m.role}
                        onValueChange={(v) => handleUpdateMemberRole(m.id, v as 'Admin' | 'Usuario')}
                      >
                        <SelectTrigger className="w-[7rem] md:w-[6.5rem] h-11 md:h-8 rounded-xl md:rounded-lg border-slate-200 text-sm md:text-xs font-medium text-slate-800">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Admin">Admin</SelectItem>
                          <SelectItem value="Usuario">Usuario</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Quitar a ${displayName || m.email}`}
                        onClick={() => handleRemoveMember(m.id)}
                        className="h-11 w-11 md:h-8 md:w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Revocar acceso"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                      </Button>
                    </div>
                  ) : (
                    <Badge variant="secondary" size="sm" className="rounded-full shrink-0 text-xs">
                      {m.isOwner ? 'Propietario' : m.role}
                    </Badge>
                  )}
                </div>
                );
              })}
            </div>
          </div>

          <Collapsible
            open={pendingInvitesOpen}
            onOpenChange={setPendingInvitesOpen}
            className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden"
          >
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="group w-full min-h-11 p-3.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50/70 transition-colors cursor-pointer select-none"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-base md:text-sm font-bold text-slate-900">Invitaciones pendientes</h2>
                  <Badge variant="secondary" size="xs" className="rounded-full">
                    {biz.pendingInvites.length}
                  </Badge>
                </div>
                <IoChevronDownOutline className="w-4 h-4 text-slate-500 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="px-3.5 pb-3.5 pt-2.5 border-t border-slate-100">
              {biz.pendingInvites.length === 0 ? (
                <p className="text-xs text-slate-500">Sin invitaciones pendientes.</p>
              ) : (
                <div className="space-y-2 md:space-y-1.5">
                  {biz.pendingInvites.map((inv) => {
                    const isCopied = copiedInviteId === inv.id;
                    const isRevoking = revokingInviteId === inv.id;
                    const hasToken = Boolean(inv.inviteToken);
                    return (
                      <div
                        key={inv.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 md:p-2.5 rounded-xl bg-slate-50 border border-slate-200/70"
                      >
                        <div className="min-w-0">
                          <p className="text-sm md:text-[0.78125rem] font-semibold text-slate-900 truncate">{inv.email}</p>
                          <p className="text-xs md:text-[0.6875rem] text-slate-500 leading-normal">
                            Rol: {inv.role} · Enviada el {inv.sentAt}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          {hasToken && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void handleCopyInviteLink(inv)}
                                className="h-11 md:h-8 px-3 md:px-2.5 rounded-xl md:rounded-lg border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-sm md:text-xs font-medium gap-1.5 select-none active:scale-[0.98]"
                              >
                                {isCopied ? (
                                  <>
                                    <IoCheckmarkOutline className="w-4 h-4 md:w-3.5 md:h-3.5 text-emerald-600" />
                                    <span>Copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <IoCopyOutline className="w-4 h-4 md:w-3.5 md:h-3.5 text-slate-500" />
                                    <span>Copiar enlace</span>
                                  </>
                                )}
                              </Button>
                              <Button
                                asChild
                                size="sm"
                                className="h-11 md:h-8 px-3 md:px-2.5 rounded-xl md:rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-xs font-semibold gap-1.5 select-none active:scale-[0.98]"
                              >
                                <a
                                  href={buildWhatsappInviteHref(inv)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <IoLogoWhatsapp className="w-4 h-4 md:w-3.5 md:h-3.5" />
                                  <span>Enviar por WhatsApp</span>
                                </a>
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={isReadOnlyMember || isRevoking}
                            aria-label="Eliminar invitación"
                            title="Eliminar invitación"
                            onClick={() => void handleRevokePendingInvite(inv)}
                            className="h-11 w-11 md:h-8 md:w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                          >
                            <IoTrashOutline className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CollapsibleContent>
          </Collapsible>
        </div>
      )}

      {/* TAB 3: Módulos */}
      {activeTab === 'modulos' && (
        <div className="space-y-3 md:space-y-2.5 animate-fade-in">
          <div>
            <h2 className="text-base md:text-[0.9375rem] font-bold text-slate-900">Módulos de tu comercio</h2>
          </div>

          {isReadOnlyMember && (
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
              Tienes rol <strong>Usuario</strong>. Solo propietarios o administradores pueden activar o desactivar módulos.
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100">
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <IoCubeOutline className="w-5 h-5 text-[#164e43] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <h3 className="text-base md:text-sm font-bold text-slate-900">Mayoristas</h3>
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      onClick={() => setModuleGuideModal('mayoristas')}
                      className="px-0 min-h-11 md:min-h-0 h-auto text-[0.8125rem] md:text-[0.78125rem] font-semibold text-[#164e43]"
                    >
                      Ver cómo funciona
                    </Button>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-xs text-slate-500">
                    {biz.modules.mayoristas ? 'Activo' : 'Inactivo'}
                  </span>
                  <Switch
                    checked={biz.modules.mayoristas}
                    disabled={!perms.canEditStoreSettings}
                    onCheckedChange={(checked) => {
                      if (!perms.canEditStoreSettings) return;
                      updateBusiness({
                        modules: { ...biz.modules, mayoristas: checked },
                      });
                      onSyncModulesState?.({ moduleMayoristas: checked });
                      notifyAction('Módulo Mayoristas actualizado', 'success');
                    }}
                  />
                </div>
              </div>

              {biz.modules.mayoristas && onNavigateToProducts && perms.canManageCatalog && (
                <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-end gap-3">
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={onNavigateToProducts}
                    className="px-0 min-h-11 md:min-h-0 h-auto text-[0.8125rem] md:text-[0.78125rem] font-semibold text-[#164e43]"
                  >
                    Configurar productos
                  </Button>
                </div>
              )}
            </div>

            <div className="p-3.5 flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                <IoPeopleOutline className="w-5 h-5 text-[#164e43] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <h3 className="text-base md:text-sm font-bold text-slate-900">Asesores</h3>
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={() => setModuleGuideModal('asesores')}
                    className="px-0 min-h-11 md:min-h-0 h-auto text-xs font-semibold text-[#164e43]"
                  >
                    Ver cómo funciona
                  </Button>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs text-slate-500">
                  {biz.modules.asesores ? 'Activo' : 'Inactivo'}
                </span>
                <Switch
                  checked={biz.modules.asesores}
                  disabled={!perms.canEditStoreSettings}
                  onCheckedChange={(checked) => {
                    if (!perms.canEditStoreSettings) return;
                    updateBusiness({
                      modules: { ...biz.modules, asesores: checked },
                    });
                    notifyAction('Módulo Asesores actualizado', 'success');
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Maya */}
      {activeTab === 'maya' && (
        <div className="bg-white rounded-2xl border border-slate-200/85 py-3 px-3 sm:px-3.5 space-y-2.5 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base md:text-[0.90625rem] font-bold text-slate-900">Números con acceso a Maya</h2>
            {perms.canEditStoreSettings && (
              <Button
                type="button"
                size="sm"
                onClick={() => setAddMayaModalOpen(true)}
                className="rounded-full bg-slate-900 hover:bg-[#164e43] text-white select-none active:scale-[0.98]"
              >
                <IoAddOutline className="w-4 h-4" />
                <span>Añadir número</span>
              </Button>
            )}
          </div>

          {isReadOnlyMember && (
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
              Tienes rol <strong>Usuario</strong>. Solo propietarios o administradores pueden gestionar los números autorizados de Maya.
            </div>
          )}

          <div className="space-y-2">
            {biz.mayaNumbers.length === 0 ? (
              <Empty className="py-4 border border-dashed border-slate-200 rounded-xl">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <IoPhonePortraitOutline className="size-5 text-slate-400" />
                  </EmptyMedia>
                  <EmptyTitle className="text-sm font-semibold text-slate-700">
                    Sin números autorizados
                  </EmptyTitle>
                </EmptyHeader>
              </Empty>
            ) : (
              biz.mayaNumbers.map((num) => (
                <div
                  key={num.id}
                  className="flex items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-200/75"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 md:w-8 md:h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <IoPhonePortraitOutline className="w-5 h-5 md:w-4 md:h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900 tabular-nums truncate">{num.phone}</p>
                      <p className="text-xs md:text-[0.6875rem] text-slate-500 truncate">
                        {num.label} · Acceso {num.permissions.toLowerCase()}
                      </p>
                    </div>
                  </div>
                  {perms.canEditStoreSettings && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Eliminar número"
                      onClick={() => {
                        updateBusiness({
                          mayaNumbers: biz.mayaNumbers.filter((n) => n.id !== num.id),
                        });
                        notifyAction('Número eliminado', 'info');
                      }}
                      className="h-11 w-11 md:h-8 md:w-8 shrink-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Notificaciones */}
      {activeTab === 'notificaciones' && (
        <div className="space-y-3 animate-fade-in">
          <div className="bg-white rounded-2xl border border-slate-200/85 py-3 px-3 sm:px-3.5 space-y-3">
            <h2 className="text-base md:text-[0.90625rem] font-bold text-slate-900">Alertas de sonido y navegador</h2>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <IoVolumeHighOutline className="w-5 h-5 md:w-4.5 md:h-4.5 text-[#164e43] shrink-0" />
                <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                  Sonido de nuevos pedidos y mensajes
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => playNotificationSound('order', true)}
                  className="h-11 md:h-7 px-3 md:px-2.5 rounded-xl md:rounded-lg text-xs md:text-[0.71875rem] font-semibold select-none active:scale-[0.98]"
                >
                  Probar
                </Button>
                <Switch
                  checked={biz.notifications.soundEnabled}
                  onCheckedChange={handleToggleSound}
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <IoNotificationsOutline className="w-5 h-5 md:w-4.5 md:h-4.5 text-[#164e43] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                    Notificaciones push de nuevos pedidos
                  </p>
                  {pushBlockedByIframe ? (
                    <p className="text-xs md:text-[0.71875rem] font-medium text-amber-600 mt-1">
                      Las vistas incrustadas bloquean los permisos de notificaciones. Abre el panel en una pestaña nueva para activarlas.
                    </p>
                  ) : pushPermission === 'denied' ? (
                    <p className="text-xs md:text-[0.71875rem] font-medium text-amber-600 mt-1">
                      Permiso bloqueado en tu navegador. Habilítalo desde el candado de la barra de direcciones y vuelve a intentar.
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {pushSupported && pushPermission === 'granted' && pushSubscribed && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pushTestBusy}
                    onClick={async () => {
                      if (!settings.id || pushTestBusy) return;
                      setPushTestBusy(true);
                      try {
                        const res = await sendTestPushNotification(settings.id, true);
                        if (res.sent > 0) {
                          notifyAction('Notificación push de prueba enviada', 'success');
                        } else {
                          await showOrderNotificationViaSW({
                            title: `Prueba de alertas · ${settings.businessName || 'Lidini'}`,
                            body: 'Las alertas push para nuevos pedidos están activas.',
                            tag: `lidini-push-test-${settings.id}`,
                            url: pathFromState({ tab: 'inicio', subtab: 'pedidos' }),
                          });
                          notifyAction('Aviso de prueba emitido mediante Service Worker', 'info');
                        }
                      } catch (err: any) {
                        notifyAction(err?.message || 'Error al probar notificaciones push', 'error');
                      } finally {
                        setPushTestBusy(false);
                      }
                    }}
                    className="h-11 md:h-7 px-3 md:px-2.5 rounded-xl md:rounded-lg text-xs md:text-[0.71875rem] font-semibold select-none active:scale-[0.98]"
                  >
                    {pushTestBusy ? 'Enviando...' : 'Probar'}
                  </Button>
                )}
                {!pushSupported || pushPermission === 'unsupported' ? (
                  <span className="text-xs font-medium text-slate-400">No compatible</span>
                ) : pushBlockedByIframe ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-11 md:h-7 px-3 md:px-2.5 rounded-xl md:rounded-lg text-xs md:text-[0.71875rem] font-semibold"
                  >
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir pestaña
                    </a>
                  </Button>
                ) : pushPermission === 'denied' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pushBusy}
                    onClick={async () => {
                      if (!settings.id || pushBusy) return;
                      setPushBusy(true);
                      try {
                        const snap = await enableStorePushNotifications(settings.id);
                        setPushPermission(snap.permission);
                        setPushSubscribed(snap.subscribed);
                        setPushBlockedByIframe(snap.blockedByIframe);
                        if (snap.permission === 'granted' && snap.subscribed) {
                          notifyAction('Notificaciones push activadas para nuevos pedidos', 'success');
                        } else if (snap.permission === 'denied') {
                          notifyAction('Permiso bloqueado en el navegador', 'error');
                        }
                      } catch (err: any) {
                        notifyAction(err?.message || 'No se pudo actualizar la suscripción push', 'error');
                      } finally {
                        setPushBusy(false);
                      }
                    }}
                    className="h-11 md:h-7 px-3 md:px-2.5 rounded-xl md:rounded-lg text-xs md:text-[0.71875rem] font-semibold"
                  >
                    {pushBusy ? 'Verificando...' : 'Reintentar'}
                  </Button>
                ) : (
                  <Switch
                    disabled={pushBusy}
                    checked={pushPermission === 'granted' && pushSubscribed}
                    onCheckedChange={async () => {
                      if (!settings.id || pushBusy) return;
                      setPushBusy(true);
                      try {
                        if (pushPermission === 'granted' && pushSubscribed) {
                          await disableStorePushNotifications(settings.id);
                          setPushSubscribed(false);
                          notifyAction('Notificaciones push desactivadas', 'info');
                        } else {
                          const snap = await enableStorePushNotifications(settings.id);
                          setPushPermission(snap.permission);
                          setPushSubscribed(snap.subscribed);
                          setPushBlockedByIframe(snap.blockedByIframe);
                          if (snap.permission === 'granted' && snap.subscribed) {
                            notifyAction('Notificaciones push activadas para nuevos pedidos', 'success');
                          } else if (snap.permission === 'denied') {
                            notifyAction('Permiso bloqueado en el navegador', 'error');
                          }
                        }
                      } catch (err: any) {
                        notifyAction(err?.message || 'No se pudo actualizar la suscripción push', 'error');
                      } finally {
                        setPushBusy(false);
                      }
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 p-3 sm:p-3.5 space-y-2.5">
            <h2 className="text-base md:text-[0.90625rem] font-bold text-slate-900">Notificaciones por correo</h2>

            {isReadOnlyMember && (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
                Tienes rol <strong>Usuario</strong>. Solo propietarios o administradores pueden cambiar las notificaciones por correo y destinatarios.
              </div>
            )}

            {[
              {
                key: 'emailNewOrder' as const,
                title: 'Nuevo pedido confirmado',
              },
              {
                key: 'emailLowStock' as const,
                title: 'Alertas de stock bajo',
              },
              {
                key: 'emailDailySummary' as const,
                title: 'Resumen diario de ventas',
              },
            ].map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-3 py-1 md:py-0.5">
                <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">{row.title}</p>
                <Switch
                  checked={biz.notifications[row.key]}
                  disabled={!perms.canEditStoreSettings}
                  onCheckedChange={(checked) => {
                    if (!perms.canEditStoreSettings) return;
                    updateBusiness({
                      notifications: {
                        ...biz.notifications,
                        [row.key]: checked,
                      },
                    });
                  }}
                  className="shrink-0"
                />
              </div>
            ))}

            <div className="pt-2.5 border-t border-slate-100 space-y-2">
              <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800">
                Correos destinatarios
              </Label>
              <div className="flex gap-2">
                <Input
                  type="email"
                  value={newRecipientInput}
                  disabled={!perms.canEditStoreSettings}
                  onChange={(e) => setNewRecipientInput(e.target.value)}
                  placeholder="alertas@tudominio.com"
                  className="flex-1 h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem] disabled:opacity-60"
                />
                <Button
                  type="button"
                  disabled={!perms.canEditStoreSettings}
                  onClick={() => {
                    if (!perms.canEditStoreSettings) return;
                    const clean = newRecipientInput.trim().toLowerCase();
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
                      notifyAction('Correo inválido', 'error');
                      return;
                    }
                    if (!biz.notifications.recipientEmails.includes(clean)) {
                      updateBusiness({
                        notifications: {
                          ...biz.notifications,
                          recipientEmails: [...biz.notifications.recipientEmails, clean],
                        },
                      });
                    }
                    setNewRecipientInput('');
                  }}
                  className="h-11 md:h-9 px-4 md:px-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold disabled:opacity-50 select-none active:scale-[0.98]"
                >
                  Agregar
                </Button>
              </div>
              <div className="flex flex-wrap gap-2 md:gap-1.5">
                {biz.notifications.recipientEmails.map((rec) => (
                  <Badge
                    key={rec}
                    variant="success"
                    size="sm"
                    className={`gap-1.5 py-1 md:py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] border-0 ${perms.canEditStoreSettings ? 'pl-2.5 pr-1.5 md:pr-1' : 'px-2.5'}`}
                  >
                    <span>{rec}</span>
                    {perms.canEditStoreSettings && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Quitar ${rec}`}
                        onClick={() =>
                          updateBusiness({
                            notifications: {
                              ...biz.notifications,
                              recipientEmails: biz.notifications.recipientEmails.filter((r) => r !== rec),
                            },
                          })
                        }
                        className="relative before:absolute before:-inset-3 md:before:hidden size-5 md:size-4 p-0 text-[#164e43] hover:text-rose-600 hover:bg-transparent"
                      >
                        <IoCloseOutline className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Métodos de pago (facturación SaaS) */}
      {activeTab === 'metodos_pago' && (
        <div className="space-y-3 animate-fade-in">
          <div>
            <h2 className="text-base md:text-[0.9375rem] font-bold text-slate-900">Métodos de pago</h2>
          </div>

          {!perms.canManageBilling ? (
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-[0.8125rem] md:text-[0.78125rem] text-amber-900">
              Tienes rol <strong>Usuario</strong>. Por seguridad, solo propietarios o administradores pueden ver o administrar tarjetas y métodos de facturación del negocio.
            </div>
          ) : (
            <>
              {biz.billingCards.length === 0 ? (
                <Empty className="bg-white rounded-2xl border border-dashed border-slate-300 py-4">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <IoCardOutline className="size-5 text-slate-400" />
                    </EmptyMedia>
                    <EmptyTitle className="text-sm md:text-[0.84375rem] font-bold text-slate-900">
                      No tienes ninguna tarjeta guardada
                    </EmptyTitle>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="space-y-2">
                  {biz.billingCards.map((c) => (
                    <div
                      key={c.id}
                      className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 md:w-8 md:h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                          <IoCardOutline className="w-5 h-5 md:w-4.5 md:h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm md:text-[0.8125rem] font-bold text-slate-900 truncate">
                            {c.brand} •••• {c.last4}
                          </p>
                          <p className="text-xs md:text-[0.6875rem] text-slate-500 truncate">
                            {c.holderName} · Vence {c.expiry}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {c.isDefault && (
                          <Badge variant="success" size="xs" className="rounded-full bg-[#ecfdf5] text-[#164e43]">
                            Principal
                          </Badge>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Eliminar tarjeta"
                          onClick={() =>
                            updateBusiness({
                              billingCards: biz.billingCards.filter((x) => x.id !== c.id),
                            })
                          }
                          className="h-11 w-11 md:h-8 md:w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setAddCardModalOpen(true)}
                  className="rounded-full px-4 bg-[#164e43] hover:bg-[#123e35] text-white select-none active:scale-[0.98]"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Agregar tarjeta</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => notifyAction('Historial de facturas disponible en Planes y precios', 'info')}
                  className="text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-700 hover:text-[#164e43]"
                >
                  Ver historial de facturación
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 7: Claves API */}
      {activeTab === 'api_keys' && (
        <div className="space-y-3 animate-fade-in">
          {!perms.canManageApiKeys ? (
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-[0.8125rem] md:text-[0.78125rem] text-amber-900">
              Tienes rol <strong>Usuario</strong>. Por seguridad, las claves API solo están disponibles para propietarios y administradores.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => notifyAction('Lista de claves actualizada', 'info')}
                  className="h-11 w-11 md:h-8 md:w-8 rounded-full"
                  aria-label="Actualizar"
                >
                  <IoRefreshOutline className="w-4 h-4" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setNewKeyType('publishable');
                    setCreateKeyModalOpen(true);
                  }}
                  className="rounded-full px-4 bg-[#164e43] hover:bg-[#123e35] text-white select-none active:scale-[0.98]"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Crear API Key</span>
                </Button>
              </div>

              {biz.apiKeys.length === 0 ? (
                <Empty className="bg-white rounded-2xl border border-slate-200/85 py-5">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <IoKeyOutline className="size-5 text-slate-400" />
                    </EmptyMedia>
                    <EmptyTitle className="text-sm font-semibold text-slate-700">
                      Sin API Keys configuradas
                    </EmptyTitle>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100">
                  {biz.apiKeys.map((k) => {
                    const isPub =
                      k.keyType === 'publishable' || String(k.prefix || '').startsWith('pk_live_');
                    const revealed = Boolean(revealedKeyIds[k.id]);
                    const recoverableValue =
                      sessionPlaintextKeys[k.id] || (isPub ? k.publicKey || '' : '');
                    const origins = Array.isArray(k.allowedOrigins) ? k.allowedOrigins : [];
                    return (
                      <div key={k.id} className="p-3 sm:p-3.5 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {isPub ? (
                                <IoGlobeOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                              ) : (
                                <IoShieldCheckmarkOutline className="w-4 h-4 text-slate-700 shrink-0" />
                              )}
                              <span className="text-sm md:text-[0.84375rem] font-bold text-slate-900">
                                {k.name}
                              </span>
                              <Badge
                                variant={isPub ? 'success' : 'secondary'}
                                size="xs"
                                className={
                                  isPub
                                    ? 'rounded-full bg-[#ecfdf5] text-[#164e43]'
                                    : 'rounded-full bg-slate-100 text-slate-700'
                                }
                              >
                                {isPub ? 'Pública (pk_live_)' : 'Secreta (sk_live_)'}
                              </Badge>
                              {!isPub && k.scope && (
                                <Badge variant="outline" size="xs" className="rounded-full">
                                  {k.scope}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs md:text-[0.71875rem] font-mono text-slate-600 break-all">
                              {revealed
                                ? recoverableValue || k.secretPreview
                                : `${k.prefix}••••••••••••••••`}
                            </p>
                            <p className="text-xs md:text-[0.6875rem] text-slate-400">
                              Creada: {k.createdAt || 'Reciente'} · Último uso: {k.lastUsedAt || 'Sin uso aún'}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              onClick={() =>
                                setRevealedKeyIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))
                              }
                              className="h-11 w-11 md:h-8 md:w-8"
                              title={revealed ? 'Ocultar' : 'Mostrar'}
                              aria-label={revealed ? 'Ocultar' : 'Mostrar'}
                            >
                              {revealed ? (
                                <IoEyeOffOutline className="w-4 h-4" />
                              ) : (
                                <IoEyeOutline className="w-4 h-4" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              onClick={() => {
                                const toCopy = recoverableValue || k.secretPreview;
                                navigator.clipboard?.writeText(toCopy);
                                notifyAction(
                                  recoverableValue
                                    ? isPub
                                      ? 'Llave pública pk_live_ copiada'
                                      : 'API Key secreta copiada'
                                    : 'Vista previa copiada',
                                  'success'
                                );
                              }}
                              className="h-11 w-11 md:h-8 md:w-8"
                              title="Copiar"
                              aria-label="Copiar"
                            >
                              <IoCopyOutline className="w-4 h-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              onClick={() => {
                                updateBusiness({ apiKeys: biz.apiKeys.filter((x) => x.id !== k.id) });
                                notifyAction('API Key revocada', 'info');
                              }}
                              className="h-11 w-11 md:h-8 md:w-8 text-slate-500 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200"
                              title="Revocar"
                              aria-label="Revocar"
                            >
                              <IoTrashOutline className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>

                        {isPub && (
                          <Collapsible
                            open={Boolean(corsOpenByKeyId[k.id] || originFormKeyId === k.id)}
                            onOpenChange={(open) =>
                              setCorsOpenByKeyId((prev) => ({ ...prev, [k.id]: open }))
                            }
                            className="rounded-xl bg-slate-50 border border-slate-200/75 overflow-hidden"
                          >
                            <CollapsibleTrigger asChild>
                              <button
                                type="button"
                                className="group w-full min-h-9 px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 transition-colors cursor-pointer select-none"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-[0.71875rem] font-semibold text-slate-700">
                                    Orígenes CORS
                                  </span>
                                  <Badge
                                    variant={origins.length > 0 ? 'secondary' : 'outline'}
                                    size="xs"
                                    className={`rounded-full text-[0.6875rem] ${
                                      origins.length > 0
                                        ? 'bg-white text-slate-700'
                                        : 'border-amber-300 bg-amber-50 text-amber-700'
                                    }`}
                                  >
                                    {origins.length > 0
                                      ? `${origins.length} ${origins.length === 1 ? 'autorizado' : 'autorizados'}`
                                      : 'Sin orígenes'}
                                  </Badge>
                                </div>
                                <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
                              </button>
                            </CollapsibleTrigger>

                            <CollapsibleContent className="px-2.5 pb-2.5 pt-2 border-t border-slate-200/70 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                {origins.length > 0 ? (
                                  <div className="flex flex-wrap gap-1.5">
                                    {origins.map((orig) => (
                                      <span
                                        key={orig}
                                        className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[0.71875rem] font-mono text-slate-700"
                                      >
                                        {orig}
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveOriginFromKey(k.id, orig)}
                                          className="text-slate-400 hover:text-rose-600 ml-0.5"
                                          aria-label={`Quitar ${orig}`}
                                        >
                                          <IoCloseOutline className="w-3.5 h-3.5" />
                                        </button>
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-[0.6875rem] text-slate-500">
                                    Sin dominios configurados
                                  </span>
                                )}
                                {originFormKeyId !== k.id && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={() => {
                                      setCorsOpenByKeyId((prev) => ({ ...prev, [k.id]: true }));
                                      setOriginFormKeyId(k.id);
                                    }}
                                    className="h-7 rounded-lg bg-white text-[0.6875rem] font-semibold shrink-0"
                                  >
                                    <IoAddOutline className="w-3.5 h-3.5" />
                                    <span>Agregar origen</span>
                                  </Button>
                                )}
                              </div>

                              {originFormKeyId === k.id && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <Input
                                    type="text"
                                    data-dirty-ignore
                                    autoFocus
                                    value={originDraftByKeyId[k.id] || ''}
                                    onChange={(e) =>
                                      setOriginDraftByKeyId((prev) => ({
                                        ...prev,
                                        [k.id]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddOriginToKey(k.id, originDraftByKeyId[k.id] || '');
                                      } else if (e.key === 'Escape') {
                                        setOriginFormKeyId(null);
                                      }
                                    }}
                                    placeholder="https://mitienda.com o http://localhost:3000"
                                    className="h-8 flex-1 min-w-[12rem] rounded-lg bg-white border-slate-200 text-xs font-mono"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() =>
                                      handleAddOriginToKey(k.id, originDraftByKeyId[k.id] || '')
                                    }
                                    className="h-8 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs"
                                  >
                                    Guardar
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setOriginFormKeyId(null)}
                                    className="h-8 rounded-lg text-xs text-slate-500"
                                  >
                                    Cancelar
                                  </Button>
                                </div>
                              )}
                            </CollapsibleContent>
                          </Collapsible>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Ecosistema Headless + MCP + SKILL.md */}
              {(() => {
                const activePub = biz.apiKeys.find(
                  (k) => k.keyType === 'publishable' && k.active && (k.publicKey || sessionPlaintextKeys[k.id])
                );
                const samplePubKey =
                  (activePub && (activePub.publicKey || sessionPlaintextKeys[activePub.id])) ||
                  'pk_live_tu_llave_publica';
                const originUrl = normalizePublicIntegrationOrigin(
                  typeof window !== 'undefined' ? window.location.origin : 'https://app.lidini.com'
                );
                const mcpEndpoint = `${originUrl}/api/mcp`;
                const snippet = `fetch('${originUrl}/api/storefront/v1/products', {\n  headers: { 'x-lidini-key': '${samplePubKey}' }\n});`;

                return (
                  <Collapsible
                    open={headlessToolsOpen}
                    onOpenChange={setHeadlessToolsOpen}
                    className="rounded-2xl bg-[#ecfdf5] border border-[#bbf7d0] overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 p-3 sm:px-3.5">
                      <CollapsibleTrigger asChild>
                        <button
                          type="button"
                          className="group flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer select-none"
                        >
                          <IoSparklesOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                          <h3 className="text-sm md:text-[0.84375rem] font-bold text-[#164e43] truncate">
                            Storefront Headless, MCP y Skill (IA)
                          </h3>
                          <IoChevronDownOutline className="w-4 h-4 text-[#164e43]/80 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
                        </button>
                      </CollapsibleTrigger>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setApiDocsModalOpen(true)}
                        className="h-7 px-2.5 rounded-full bg-white border-[#bbf7d0] text-[#164e43] hover:bg-emerald-50 shrink-0"
                      >
                        <span>Contratos API</span>
                        <IoOpenOutline className="w-3.5 h-3.5" />
                      </Button>
                    </div>

                    <CollapsibleContent className="px-3 pb-3 pt-2.5 border-t border-[#bbf7d0]/80 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={skillDownloading}
                          onClick={handleCopySkillMd}
                          className="h-7 px-2.5 rounded-full bg-white border-[#bbf7d0] text-[#164e43] hover:bg-emerald-50"
                        >
                          <IoCopyOutline className="w-3.5 h-3.5" />
                          <span>Copiar SKILL.md</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={skillDownloading}
                          onClick={handleDownloadSkillMd}
                          className="h-7 px-2.5 rounded-full bg-white border-[#bbf7d0] text-[#164e43] hover:bg-emerald-50"
                        >
                          <IoDownloadOutline className="w-3.5 h-3.5" />
                          <span>Descargar SKILL.md</span>
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <div className="rounded-xl bg-white/90 border border-[#bbf7d0] p-2.5 space-y-1 min-w-0">
                          <div className="text-[0.71875rem] font-bold text-[#164e43]">
                            Endpoint MCP
                          </div>
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <code
                              title={mcpEndpoint}
                              className="text-[0.71875rem] font-mono text-slate-800 truncate flex-1 min-w-0"
                            >
                              {mcpEndpoint}
                            </code>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="shrink-0"
                              onClick={() => {
                                navigator.clipboard?.writeText(mcpEndpoint);
                                notifyAction('URL MCP copiada', 'success');
                              }}
                              title="Copiar URL MCP"
                            >
                              <IoCopyOutline className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-900 text-emerald-300 p-2.5 text-[0.6875rem] font-mono whitespace-pre-wrap break-all min-w-0">
                          {snippet}
                        </div>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                );
              })()}
            </>
          )}
        </div>
      )}

      {/* Modals */}
      <AlertDialog
        open={deleteBusinessModalOpen}
        onOpenChange={(open) => {
          setDeleteBusinessModalOpen(open);
          if (!open) setDeleteConfirmText('');
        }}
      >
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-[25rem] md:max-w-md rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar negocio</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción desactivará permanentemente tu catálogo público y suspenderá tus integraciones. Escribe <strong className="text-slate-900">ELIMINAR</strong> para confirmar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            type="text"
            value={deleteConfirmText}
            data-dirty-ignore
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="ELIMINAR"
            className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem]"
          />
          <AlertDialogFooter className="flex-col-reverse sm:flex-row gap-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:pb-0">
            <AlertDialogCancel
              onClick={() => {
                setDeleteBusinessModalOpen(false);
                setDeleteConfirmText('');
              }}
              className="w-full sm:w-auto h-12 md:h-9"
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR'}
              onClick={() => {
                setDeleteBusinessModalOpen(false);
                setDeleteConfirmText('');
                onToggleDisableModal();
              }}
              className="w-full sm:w-auto h-12 md:h-9 bg-rose-700 hover:bg-rose-800 text-white"
            >
              Continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={logoutEverywhereModalOpen}
        onOpenChange={setLogoutEverywhereModalOpen}
      >
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-[25rem] rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Cerrar sesión en todos los dispositivos</AlertDialogTitle>
            <AlertDialogDescription>
              Se revocarán todas las sesiones activas de tu cuenta en navegadores y móviles. Tendrás que volver a iniciar sesión.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col-reverse sm:flex-row gap-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:pb-0">
            <AlertDialogCancel className="w-full sm:w-auto h-12 md:h-9">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                setLogoutEverywhereModalOpen(false);
                await supabase.auth.signOut({ scope: 'global' }).catch(() => {});
                await onLogoutEverywhere?.();
              }}
              className="w-full sm:w-auto h-12 md:h-9"
            >
              Cerrar sesiones
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={roleHelpOpen} onOpenChange={setRoleHelpOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base md:text-lg">¿Qué puede hacer cada rol?</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs md:text-[0.78125rem] text-slate-600">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <p className="font-bold text-slate-900">Propietario</p>
              <p className="mt-0.5">
                Control total del negocio, incluyendo correo de acceso principal, enlace público y pausar o eliminar la tienda.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <p className="font-bold text-slate-900">Admin</p>
              <p className="mt-0.5">
                Acceso completo a productos, promociones, vendedor IA, WhatsApp, CRM, pedidos, miembros, claves API y facturación, sin alterar la identidad o baja del negocio.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <p className="font-bold text-slate-900">Usuario</p>
              <p className="mt-0.5">
                Solo tiene acceso a Inicio, Conversaciones, Pedidos (Todos los pedidos y Caja), Productos (Mis productos y Catálogo visual en solo lectura), Contactos y Danos tu opinión. El resto de módulos (Vendedor, Mi web, Promociones, Métricas, Canales, Integraciones, Configuración, Ayuda y Planes) permanece oculto.
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(moduleGuideModal)}
        onOpenChange={(open) => {
          if (!open) setModuleGuideModal(null);
        }}
      >
        <DialogContent
          className={
            moduleGuideModal === 'mayoristas'
              ? 'h-dvh w-full max-w-none rounded-none md:h-auto md:max-h-[90dvh] md:max-w-2xl md:rounded-2xl p-0 gap-0 overflow-hidden flex flex-col'
              : 'w-[calc(100%-2rem)] max-w-md rounded-2xl'
          }
        >
          {moduleGuideModal === 'mayoristas' ? (
            <>
              <DialogHeader className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-3 pb-2.5 pr-12 border-b border-slate-100 shrink-0 text-left">
                <DialogTitle className="text-[1.0625rem] sm:text-[1.1875rem] font-bold text-slate-900">
                  Mayoristas
                </DialogTitle>
                <DialogDescription className="text-[0.8125rem] md:text-[0.78125rem] text-slate-500 mt-0.5">
                  Ofrece precios por cantidad y define desde cuántas unidades vendes cada producto.
                </DialogDescription>
              </DialogHeader>

              <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:pb-3 space-y-3">
                <section className="space-y-2">
                  <div>
                    <h4 className="text-[0.9375rem] md:text-[0.90625rem] font-bold text-slate-900">
                      1. Define tu pedido mínimo
                    </h4>
                    <p className="text-[0.8125rem] md:text-[0.78125rem] text-slate-500 mt-0.5 leading-normal">
                      En Productos, abre un producto y configura su cantidad mínima y el mensaje para quien pida menos.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/90 bg-white p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900">
                        Productos · Precios al por mayor
                      </span>
                      <span className="text-slate-400">Vista de ejemplo</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <div className="text-xs md:text-[0.71875rem] text-slate-500">
                          Cantidad mínima de compra
                        </div>
                        <div className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-[0.8125rem] md:text-[0.78125rem] font-medium text-slate-900 bg-white">
                          6 unidades
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-xs md:text-[0.71875rem] text-slate-500">
                          Precio por unidad al mínimo
                        </div>
                        <div className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-[0.8125rem] md:text-[0.78125rem] font-medium text-slate-900 bg-white">
                          S/ 28
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs md:text-[0.71875rem] text-slate-500">
                        Mensaje para el cliente
                      </div>
                      <div className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-[0.8125rem] md:text-[0.78125rem] font-medium text-slate-900 bg-white">
                        Nuestro pedido mínimo es 6 unidades por modelo.
                      </div>
                    </div>
                  </div>
                </section>

                <section className="space-y-2">
                  <div>
                    <h4 className="text-[0.9375rem] md:text-[0.90625rem] font-bold text-slate-900">
                      2. Baja el precio para compras mayores
                    </h4>
                    <p className="text-[0.8125rem] md:text-[0.78125rem] text-slate-500 mt-0.5 leading-relaxed">
                      Agrega tramos: a mayor cantidad, menor precio por unidad. Puedes sumar las cantidades de las variantes del mismo producto.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/90 bg-white p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900">
                        Productos · Tramos de precio
                      </span>
                      <span className="text-slate-400">Vista de ejemplo</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <div className="text-xs md:text-[0.71875rem] text-slate-500">Desde 12 unidades</div>
                        <div className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-[0.8125rem] md:text-[0.78125rem] font-medium text-slate-900 bg-white">
                          S/ 24 por unidad
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-xs md:text-[0.71875rem] text-slate-500">Desde 24 unidades</div>
                        <div className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-[0.8125rem] md:text-[0.78125rem] font-medium text-slate-900 bg-white">
                          S/ 20 por unidad
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs md:text-[0.71875rem] text-slate-500">
                        Sumar cantidades de las variantes
                      </div>
                      <div className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-[0.8125rem] md:text-[0.78125rem] font-medium text-slate-900 bg-white">
                        Sí · las variantes del mismo producto cuentan juntas
                      </div>
                    </div>
                  </div>
                </section>

                <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3 space-y-1">
                  <h4 className="text-sm md:text-[0.8125rem] font-bold text-slate-900">
                    Qué cambia al activar
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Al activar Mayoristas, indicas que tu negocio vende al por mayor. Después configura y guarda las condiciones de cada producto. Activarlo no crea descuentos automáticamente; al desactivar, los productos conservan sus precios por volumen.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="text-base md:text-lg">Módulo Asesores</DialogTitle>
              </DialogHeader>
              <p className="text-sm md:text-[0.8125rem] text-slate-600 leading-relaxed">
                Permite asignar conversaciones entrantes a asesores específicos de tu equipo con alertas individuales.
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={addMayaModalOpen} onOpenChange={setAddMayaModalOpen}>
        <DialogContent className="h-dvh w-full max-w-none rounded-none md:h-auto md:max-w-sm md:rounded-2xl flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base md:text-lg">Añadir número para Maya</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 flex-1">
            <Input
              type="text"
              value={newMayaLabel}
              data-dirty-ignore
              onChange={(e) => setNewMayaLabel(e.target.value)}
              placeholder="Nombre o alias (Ej: Socio)"
              className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem]"
            />
            <Input
              type="text"
              value={newMayaPhone}
              data-dirty-ignore
              onChange={(e) => setNewMayaPhone(e.target.value)}
              placeholder="+51 999 888 777"
              className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem]"
            />
            <Select
              value={newMayaPerms}
              onValueChange={(v) => setNewMayaPerms(v as 'Completo' | 'Solo consultas')}
            >
              <SelectTrigger className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem] font-normal">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Completo">Acceso completo</SelectItem>
                <SelectItem value="Solo consultas">Solo consultas</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter className="mt-auto sm:mt-0 flex-col-reverse sm:flex-row gap-2 sm:gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-0">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAddMayaModalOpen(false)}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl text-sm md:text-[0.78125rem] font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleAddMayaNumber}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold"
            >
              Guardar número
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addCardModalOpen} onOpenChange={setAddCardModalOpen}>
        <DialogContent className="h-dvh w-full max-w-none rounded-none md:h-auto md:max-w-sm md:rounded-2xl flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base md:text-lg">Agregar tarjeta</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 flex-1">
            <Input
              type="text"
              value={cardHolder}
              data-dirty-ignore
              onChange={(e) => setCardHolder(e.target.value)}
              placeholder="Nombre en la tarjeta"
              className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem]"
            />
            <Input
              type="text"
              value={cardNumber}
              data-dirty-ignore
              onChange={(e) => setCardNumber(e.target.value)}
              placeholder="4532 •••• •••• 1234"
              className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem]"
            />
            <Input
              type="text"
              value={cardExpiry}
              data-dirty-ignore
              onChange={(e) => setCardExpiry(e.target.value)}
              placeholder="MM/AA"
              className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem]"
            />
          </div>
          <DialogFooter className="mt-auto sm:mt-0 flex-col-reverse sm:flex-row gap-2 sm:gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-0">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAddCardModalOpen(false)}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl text-sm md:text-[0.78125rem] font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleAddCard}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold"
            >
              Guardar tarjeta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={createKeyModalOpen} onOpenChange={setCreateKeyModalOpen}>
        <DialogContent className="h-dvh w-full max-w-none rounded-none md:h-auto md:max-w-md md:rounded-2xl flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base md:text-lg">Crear API Key</DialogTitle>
            <DialogDescription className="sr-only">
              Selecciona el tipo de clave API a generar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 flex-1">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNewKeyType('publishable')}
                className={`rounded-xl border p-2.5 text-left transition-colors ${
                  newKeyType === 'publishable'
                    ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold">Pública (pk_live_)</div>
                <div className="text-[0.6875rem] opacity-80 mt-0.5">
                  Storefront web, React, Next.js e IA
                </div>
              </button>
              <button
                type="button"
                onClick={() => setNewKeyType('secret')}
                className={`rounded-xl border p-2.5 text-left transition-colors ${
                  newKeyType === 'secret'
                    ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold">Secreta (sk_live_)</div>
                <div className="text-[0.6875rem] opacity-80 mt-0.5">
                  Solo servidor backend y MCP
                </div>
              </button>
            </div>

            <Input
              type="text"
              value={newKeyName}
              data-dirty-ignore
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder={
                newKeyType === 'publishable'
                  ? 'Nombre (Ej: Web Principal Next.js)'
                  : 'Nombre (Ej: MCP Claude / Backend ERP)'
              }
              className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem]"
            />

            {newKeyType === 'publishable' ? (
              <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200/80 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-semibold text-slate-700">
                    Orígenes permitidos (CORS)
                  </Label>
                  {!newKeyShowOriginForm && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => setNewKeyShowOriginForm(true)}
                      className="h-7 rounded-lg bg-white text-[0.6875rem] font-semibold"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Agregar origen</span>
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {newKeyOrigins.map((orig) => (
                    <span
                      key={orig}
                      className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[0.6875rem] font-mono text-slate-700"
                    >
                      {orig}
                      <button
                        type="button"
                        onClick={() =>
                          setNewKeyOrigins((prev) => prev.filter((item) => item !== orig))
                        }
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <IoCloseOutline className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
                {newKeyShowOriginForm && (
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="text"
                      autoFocus
                      value={newKeyOriginInput}
                      data-dirty-ignore
                      onChange={(e) => setNewKeyOriginInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const norm = normalizeClientOrigin(newKeyOriginInput);
                          if (!norm) {
                            notifyAction('Origen inválido (usa https://... o http://localhost:...)', 'error');
                            return;
                          }
                          setNewKeyOrigins((prev) => (prev.includes(norm) ? prev : [...prev, norm]));
                          setNewKeyOriginInput('');
                          setNewKeyShowOriginForm(false);
                        } else if (e.key === 'Escape') {
                          setNewKeyShowOriginForm(false);
                        }
                      }}
                      placeholder="https://mitienda.com"
                      className="h-8 rounded-lg bg-white border-slate-200 text-xs font-mono"
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const norm = normalizeClientOrigin(newKeyOriginInput);
                        if (!norm) {
                          notifyAction('Origen inválido (usa https://... o http://localhost:...)', 'error');
                          return;
                        }
                        setNewKeyOrigins((prev) => (prev.includes(norm) ? prev : [...prev, norm]));
                        setNewKeyOriginInput('');
                        setNewKeyShowOriginForm(false);
                      }}
                      className="h-8 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs"
                    >
                      Guardar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setNewKeyShowOriginForm(false)}
                      className="h-8 rounded-lg text-xs text-slate-500"
                    >
                      Cancelar
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <Select
                value={newKeyScope}
                onValueChange={(v) => setNewKeyScope(v as BusinessApiKeyItem['scope'])}
              >
                <SelectTrigger className="h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.8125rem] font-normal">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Lectura y escritura">Lectura y escritura</SelectItem>
                  <SelectItem value="Solo lectura">Solo lectura</SelectItem>
                  <SelectItem value="Webhooks y pedidos">Webhooks y pedidos</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
          <DialogFooter className="mt-auto sm:mt-0 flex-col-reverse sm:flex-row gap-2 sm:gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-0">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateKeyModalOpen(false)}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl text-sm md:text-[0.78125rem] font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleCreateApiKey}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold"
            >
              Crear clave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={apiDocsModalOpen} onOpenChange={setApiDocsModalOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base md:text-lg">
              Storefront API v1, OAuth PKCE &amp; MCP
            </DialogTitle>
            <DialogDescription className="sr-only">
              Lista de endpoints disponibles para Storefront API y servidor MCP.
            </DialogDescription>
          </DialogHeader>
          <div className="bg-slate-900 text-emerald-300 rounded-xl p-3 text-xs font-mono overflow-x-auto space-y-1.5">
            <div className="text-slate-400"># Catálogo y Tienda (Header x-lidini-key: pk_live_...)</div>
            <div>GET /api/storefront/v1/store</div>
            <div>GET /api/storefront/v1/products?category=&amp;brand=&amp;search=&amp;featured=</div>
            <div>GET /api/storefront/v1/products/:id</div>
            <div className="text-slate-400 pt-1"># Autenticación de Compradores (WhatsApp + Contraseña / PKCE)</div>
            <div>POST /api/storefront/v1/auth/login</div>
            <div>POST /api/storefront/v1/auth/register/send-otp</div>
            <div>POST /api/storefront/v1/auth/register/verify</div>
            <div>POST /api/storefront/v1/auth/password-reset/send-otp</div>
            <div>POST /api/storefront/v1/auth/password-reset/verify</div>
            <div>POST /api/storefront/v1/auth/refresh</div>
            <div>GET  /oauth/authorize  &amp;&amp;  POST /api/storefront/v1/oauth/token</div>
            <div className="text-slate-400 pt-1"># Perfil, Direcciones y Pedidos (Bearer customerJwt)</div>
            <div>GET/PATCH /api/storefront/v1/me</div>
            <div>CRUD /api/storefront/v1/me/addresses</div>
            <div>GET /api/storefront/v1/my-orders</div>
            <div>POST /api/storefront/v1/checkout/preview</div>
            <div>POST /api/storefront/v1/orders</div>
            <div className="text-slate-400 pt-1"># MCP Server (OAuth 2.1 o Bearer sk_live_...)</div>
            <div>POST /api/mcp</div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={skillDownloading}
              onClick={handleCopySkillMd}
              className="rounded-xl"
            >
              <IoCopyOutline className="w-3.5 h-3.5" />
              <span>Copiar SKILL.md</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={skillDownloading}
              onClick={handleDownloadSkillMd}
              className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white"
            >
              <IoDownloadOutline className="w-3.5 h-3.5" />
              <span>Descargar SKILL.md</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
