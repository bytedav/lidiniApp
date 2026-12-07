import React, { useEffect, useRef, useState } from 'react';
import mercadoPagoLogo from '../../assets/mercadopago-logo.jpg';
import { notifyAction } from '../../components/ActionToast';
import {
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoLinkOutline,
  IoPencilOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { uploadImageToR2, deleteImageFromR2 } from '../../services/r2Service';
import {
  disconnectMercadoPagoApi,
  fetchMercadoPagoStatusApi,
  startMercadoPagoOAuthApi,
} from '../../services/storeService';
import {
  DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS,
  loadWorkspaceConfig,
  saveWorkspaceConfigSection,
} from '../../services/workspaceConfigService';
import {
  ConfiguracionSubTab,
  ManualPaymentCategory,
  ManualPaymentMethod,
  PaymentPageConfig,
  StoreSettings,
} from '../../types';
import { SaveSyncStatus, SellerPageHeader } from './SellerPageHeader';
import { resolveStorePermissions } from '../../utils/rolePermissions';
import { Button } from '../../components/ui/button';
import { Field, FieldLabel } from '../../components/ui/field';
import { FileUpload } from '../../components/ui/file-upload';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import { Badge } from '../../components/ui/badge';
import { Spinner } from '../../components/ui/spinner';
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
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';

export interface MercadoPagoStatusSyncPatch {
  mercadoPagoConnected: boolean;
  mercadoPagoAccountLabel: string;
  mercadoPagoConnectedAt: string | null;
  onlinePaymentEnabled?: boolean;
}

interface MetodosDePagoViewProps {
  config: PaymentPageConfig;
  setConfig: React.Dispatch<React.SetStateAction<PaymentPageConfig>>;
  lastPublishedAt?: string;
  saveStatus: SaveSyncStatus;
  hasPendingChanges: boolean;
  onPublish: () => void | Promise<void>;
  settings: StoreSettings;
  onNavigateSubTab?: (tab: ConfiguracionSubTab) => void;
  markDirty: () => void;
  onMercadoPagoStatusSync?: (patch: MercadoPagoStatusSyncPatch) => void;
  collapseSignal?: number;
}

const PAYMENT_CATEGORIES: ManualPaymentCategory[] = [
  'Efectivo',
  'Billetera digital',
  'Transferencia bancaria',
  'Tarjeta de crédito',
  'Criptomoneda',
  'Otro',
];

const QUICK_METHOD_PRESETS: Array<{ name: string; category: ManualPaymentCategory }> = [
  { name: 'Yape', category: 'Billetera digital' },
  { name: 'Plin', category: 'Billetera digital' },
  { name: 'BCP', category: 'Transferencia bancaria' },
  { name: 'BBVA', category: 'Transferencia bancaria' },
  { name: 'Interbank', category: 'Transferencia bancaria' },
  { name: 'Scotiabank', category: 'Transferencia bancaria' },
];

const GreenSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}> = ({ checked, onChange, ariaLabel, disabled = false }) => (
  <Switch
    checked={checked}
    onCheckedChange={onChange}
    aria-label={ariaLabel}
    disabled={disabled}
  />
);

const PauseBarsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" className={className} aria-hidden="true">
    <rect x="6" y="4" width="4" height="16" rx="1" />
    <rect x="14" y="4" width="4" height="16" rx="1" />
  </svg>
);

const PlayResumeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <polygon points="7 5 19 12 7 19 7 5" />
  </svg>
);

const PlusCircleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="8" x2="12" y2="16" />
    <line x1="8" y1="12" x2="16" y2="12" />
  </svg>
);

const UnlinkChainIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71" />
    <path d="m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71" />
    <line x1="8" y1="2" x2="8" y2="5" />
    <line x1="2" y1="8" x2="5" y2="8" />
    <line x1="16" y1="19" x2="16" y2="22" />
    <line x1="19" y1="16" x2="22" y2="16" />
  </svg>
);

const MercadoPagoLogo: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <img
    src={mercadoPagoLogo}
    alt="Mercado Pago"
    className={`${className} object-contain rounded-lg select-none`}
  />
);

const renderPaymentInstructionsPreview = (rawText: string): React.ReactNode => {
  const effectiveText = rawText.trim() ? rawText : DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS;
  const parts = effectiveText.split(/(\{\{link_pago\}\})/g);
  const hasPlaceholder = /\{\{link_pago\}\}/.test(effectiveText);

  const chip = (key: string) => (
    <span
      key={key}
      className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]/70 font-mono text-xs font-medium"
    >
      {'{{link_pago}}'}
    </span>
  );

  return (
    <>
      {parts.map((part, idx) =>
        part === '{{link_pago}}' ? (
          chip(`ph-${idx}`)
        ) : (
          <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>
        )
      )}
      {!hasPlaceholder && (
        <>
          {' '}
          {chip('ph-trailing')}
        </>
      )}
    </>
  );
};

interface CategoryDropdownProps {
  value: ManualPaymentCategory;
  disabled?: boolean;
  onChange: (next: ManualPaymentCategory) => void;
}

const CategoryDropdown: React.FC<CategoryDropdownProps> = ({ value, disabled = false, onChange }) => (
  <Select value={value} disabled={disabled} onValueChange={(v) => onChange(v as ManualPaymentCategory)}>
    <SelectTrigger className="h-11 md:h-10 rounded-xl border-slate-200 bg-white text-base md:text-[0.84375rem] font-normal text-slate-900 disabled:opacity-65">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {PAYMENT_CATEGORIES.map((cat) => (
        <SelectItem key={cat} value={cat}>
          {cat}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

function isAllowedOAuthOrigin(origin: string): boolean {
  if (!origin) return false;
  if (typeof window !== 'undefined' && origin === window.location.origin) return true;
  try {
    const u = new URL(origin);
    const host = u.hostname.toLowerCase();
    return (
      host.endsWith('.run.app') ||
      host === 'lidini.com' ||
      host.endsWith('.lidini.com') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

export const MetodosDePagoView: React.FC<MetodosDePagoViewProps> = ({
  config,
  lastPublishedAt,
  saveStatus,
  hasPendingChanges,
  onPublish,
  settings,
  onNavigateSubTab,
  markDirty,
  setConfig,
  onMercadoPagoStatusSync,
  collapseSignal = 0,
}) => {
  const perms = resolveStorePermissions(settings);
  const canEdit = perms.canEditStoreSettings;
  const canManageMp = perms.canManageShippingPaymentsOAuth;

  const [mpCardExpanded, setMpCardExpanded] = useState(false);
  const [mpDetailsOpen, setMpDetailsOpen] = useState(false);
  const [mpPreviewOpen, setMpPreviewOpen] = useState(false);
  const [mpConnecting, setMpConnecting] = useState(false);
  const [mpDisconnecting, setMpDisconnecting] = useState(false);
  const [mpManageModalOpen, setMpManageModalOpen] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpNeedsReconnectBanner, setMpNeedsReconnectBanner] = useState<string | null>(null);
  const [blockedPopupAuthUrl, setBlockedPopupAuthUrl] = useState<string | null>(null);

  const [onlinePaymentInstructions, setOnlinePaymentInstructions] = useState<string>(() => {
    const ws = loadWorkspaceConfig(settings.username);
    return typeof ws.messages.onlinePaymentInstructions === 'string'
      ? ws.messages.onlinePaymentInstructions
      : DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS;
  });
  const hasEditedInstructionsRef = useRef(false);

  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [uploadingQrByMethod, setUploadingQrByMethod] = useState<Record<string, boolean>>({});
  const pendingUploadedQrUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!collapseSignal) return;
    setMpCardExpanded(false);
    setMpDetailsOpen(false);
    setMpPreviewOpen(false);
    setExpandedIds([]);
    setEditingNameId(null);
  }, [collapseSignal]);

  const popupRef = useRef<Window | null>(null);
  const popupPollTimerRef = useRef<number | null>(null);
  const fallbackPollTimerRef = useRef<number | null>(null);
  const mpAttemptActiveRef = useRef(false);
  const mpStatusSyncEpochRef = useRef(0);

  const applyServerMpSync = (patch: MercadoPagoStatusSyncPatch) => {
    if (onMercadoPagoStatusSync) {
      onMercadoPagoStatusSync(patch);
      return;
    }
    setConfig((prev) => ({
      ...prev,
      mercadoPagoConnected: patch.mercadoPagoConnected,
      mercadoPagoAccountLabel: patch.mercadoPagoAccountLabel,
      mercadoPagoConnectedAt: patch.mercadoPagoConnectedAt,
      onlinePaymentEnabled:
        patch.onlinePaymentEnabled !== undefined
          ? patch.onlinePaymentEnabled
          : patch.mercadoPagoConnected
            ? prev.onlinePaymentEnabled
            : false,
    }));
  };

  const cleanupOAuthWatchers = () => {
    mpAttemptActiveRef.current = false;
    if (popupPollTimerRef.current !== null) {
      window.clearInterval(popupPollTimerRef.current);
      popupPollTimerRef.current = null;
    }
    if (fallbackPollTimerRef.current !== null) {
      window.clearInterval(fallbackPollTimerRef.current);
      fallbackPollTimerRef.current = null;
    }
    if (popupRef.current && !popupRef.current.closed) {
      try {
        popupRef.current.close();
      } catch {
        // ignore cross-origin close errors
      }
    }
    popupRef.current = null;
  };

  useEffect(() => {
    let cancelled = false;
    if (!settings.username) return;
    const syncEpoch = mpStatusSyncEpochRef.current;
    void fetchMercadoPagoStatusApi(settings.username).then((res) => {
      if (cancelled || syncEpoch !== mpStatusSyncEpochRef.current || !res.success || !res.status) return;
      const st = res.status;
      if (st.needsReconnect && !st.connected) {
        setMpNeedsReconnectBanner(
          st.lastError ||
            'La sesión con Mercado Pago venció o fue revocada. Vuelve a conectar tu cuenta.'
        );
      } else {
        setMpNeedsReconnectBanner(null);
      }
      if (
        st.connected !== Boolean(config.mercadoPagoConnected) ||
        st.accountLabel !== String(config.mercadoPagoAccountLabel || '') ||
        st.onlinePaymentEnabled !== Boolean(config.onlinePaymentEnabled)
      ) {
        applyServerMpSync({
          mercadoPagoConnected: st.connected,
          mercadoPagoAccountLabel: st.accountLabel,
          mercadoPagoConnectedAt: st.connectedAt,
          onlinePaymentEnabled: st.onlinePaymentEnabled,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [settings.username]);

  useEffect(() => {
    const handleOAuthMessage = async (event: MessageEvent) => {
      if (!isAllowedOAuthOrigin(event.origin)) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type !== 'MP_OAUTH_SUCCESS' && data.type !== 'MP_OAUTH_ERROR') return;

      cleanupOAuthWatchers();
      setBlockedPopupAuthUrl(null);
      setMpConnecting(false);

      if (data.type === 'MP_OAUTH_ERROR') {
        const errMsg = String(
          data.message || 'No se pudo completar la conexión con Mercado Pago.'
        );
        setMpError(errMsg);
        notifyAction(errMsg, 'error');
        return;
      }

      setMpError(null);
      setMpNeedsReconnectBanner(null);

      const statusRes = settings.username
        ? await fetchMercadoPagoStatusApi(settings.username)
        : { success: false };

      if (statusRes.success && statusRes.status?.connected) {
        applyServerMpSync({
          mercadoPagoConnected: true,
          mercadoPagoAccountLabel: statusRes.status.accountLabel,
          mercadoPagoConnectedAt: statusRes.status.connectedAt,
          onlinePaymentEnabled: statusRes.status.onlinePaymentEnabled,
        });
      } else {
        applyServerMpSync({
          mercadoPagoConnected: true,
          mercadoPagoAccountLabel: String(data.accountLabel || 'Mercado Pago'),
          mercadoPagoConnectedAt: String(data.connectedAt || new Date().toISOString()),
          onlinePaymentEnabled: true,
        });
      }

      notifyAction('Mercado Pago conectado correctamente', 'success');
    };

    window.addEventListener('message', handleOAuthMessage);
    return () => {
      window.removeEventListener('message', handleOAuthMessage);
      cleanupOAuthWatchers();
    };
  }, [settings.username]);

  useEffect(() => {
    if (!settings.username) return;
    const syncInstructions = () => {
      if (hasEditedInstructionsRef.current) return;
      const latest = loadWorkspaceConfig(settings.username);
      const nextVal =
        typeof latest.messages.onlinePaymentInstructions === 'string'
          ? latest.messages.onlinePaymentInstructions
          : DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS;
      setOnlinePaymentInstructions(nextVal);
    };
    syncInstructions();
    window.addEventListener('lidini:workspace-cfg-changed', syncInstructions);
    return () => {
      window.removeEventListener('lidini:workspace-cfg-changed', syncInstructions);
    };
  }, [settings.username]);

  const handleOnlineInstructionsChange = (nextVal: string) => {
    if (!canEdit) return;
    hasEditedInstructionsRef.current = true;
    setOnlinePaymentInstructions(nextVal);
    if (settings.username) {
      const latest = loadWorkspaceConfig(settings.username);
      saveWorkspaceConfigSection(settings.username, 'messages', {
        ...latest.messages,
        onlinePaymentInstructions: nextVal,
      });
    }
    markDirty();
  };

  const handlePublishPaymentSection = async () => {
    if (!canEdit) return;
    const cleanSlug = settings.username;
    if (cleanSlug) {
      const latest = loadWorkspaceConfig(cleanSlug);
      saveWorkspaceConfigSection(cleanSlug, 'messages', {
        ...latest.messages,
        onlinePaymentInstructions,
      });
    }
    await onPublish();
    hasEditedInstructionsRef.current = false;
  };

  const updateConfig = (updater: (prev: PaymentPageConfig) => PaymentPageConfig) => {
    if (!canEdit) return;
    setConfig((prev) => updater(prev));
    markDirty();
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const ensureExpanded = (id: string) => {
    setExpandedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const startStatusFallbackPolling = (maxTicks = 40) => {
    if (fallbackPollTimerRef.current !== null) {
      window.clearInterval(fallbackPollTimerRef.current);
    }
    let ticks = 0;
    fallbackPollTimerRef.current = window.setInterval(async () => {
      ticks += 1;
      if (ticks > maxTicks || !settings.username) {
        cleanupOAuthWatchers();
        setMpConnecting(false);
        return;
      }
      const res = await fetchMercadoPagoStatusApi(settings.username);
      if (res.success && res.status?.connected) {
        cleanupOAuthWatchers();
        setBlockedPopupAuthUrl(null);
        setMpConnecting(false);
        setMpError(null);
        setMpNeedsReconnectBanner(null);
        applyServerMpSync({
          mercadoPagoConnected: true,
          mercadoPagoAccountLabel: res.status.accountLabel,
          mercadoPagoConnectedAt: res.status.connectedAt,
          onlinePaymentEnabled: res.status.onlinePaymentEnabled,
        });
        notifyAction('Mercado Pago conectado correctamente', 'success');
      }
    }, 1500);
  };

  const handleStartMpConnect = async () => {
    if (!canManageMp) {
      notifyAction('Solo propietarios o administradores pueden conectar Mercado Pago.', 'error');
      return;
    }
    if (mpConnecting || !settings.username) return;
    mpStatusSyncEpochRef.current += 1;
    setMpError(null);
    setBlockedPopupAuthUrl(null);
    setMpConnecting(true);

    const startRes = await startMercadoPagoOAuthApi(settings.username, window.location.origin);
    if (!startRes.success || !startRes.authUrl) {
      setMpConnecting(false);
      const errMsg = startRes.error || 'No se pudo iniciar la autorización con Mercado Pago.';
      setMpError(errMsg);
      notifyAction(errMsg, 'error');
      return;
    }

    const width = 620;
    const height = 720;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
    const features = `popup=yes,width=${width},height=${height},left=${left},top=${top},noopener=no,resizable=yes,scrollbars=yes`;

    let popup: Window | null = null;
    try {
      popup = window.open(startRes.authUrl, 'lidini_mp_oauth', features);
    } catch {
      popup = null;
    }

    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      setMpConnecting(false);
      setBlockedPopupAuthUrl(startRes.authUrl);
      notifyAction('Tu navegador bloqueó la ventana emergente. Usa el botón para abrir Mercado Pago.', 'info');
      return;
    }

    popupRef.current = popup;
    mpAttemptActiveRef.current = true;
    try {
      popup.focus();
    } catch {
      // ignore focus restriction
    }

    if (popupPollTimerRef.current !== null) {
      window.clearInterval(popupPollTimerRef.current);
    }

    popupPollTimerRef.current = window.setInterval(async () => {
      const currentPopup = popupRef.current;
      if (!currentPopup || !currentPopup.closed) return;

      if (popupPollTimerRef.current !== null) {
        window.clearInterval(popupPollTimerRef.current);
        popupPollTimerRef.current = null;
      }

      if (!mpAttemptActiveRef.current) return;
      mpAttemptActiveRef.current = false;
      popupRef.current = null;

      window.setTimeout(async () => {
        const res = await fetchMercadoPagoStatusApi(settings.username);
        setMpConnecting(false);
        if (res.success && res.status?.connected) {
          setMpError(null);
          setMpNeedsReconnectBanner(null);
          applyServerMpSync({
            mercadoPagoConnected: true,
            mercadoPagoAccountLabel: res.status.accountLabel,
            mercadoPagoConnectedAt: res.status.connectedAt,
            onlinePaymentEnabled: res.status.onlinePaymentEnabled,
          });
          notifyAction('Mercado Pago conectado correctamente', 'success');
        }
      }, 400);
    }, 500);
  };

  const handleDisconnectMp = async () => {
    if (!canManageMp) {
      notifyAction('Solo propietarios o administradores pueden desconectar Mercado Pago.', 'error');
      return;
    }
    if (mpDisconnecting || !settings.username) return;
    mpStatusSyncEpochRef.current += 1;
    setMpDisconnecting(true);
    try {
      const res = await disconnectMercadoPagoApi(settings.username);
      if (!res.success) {
        notifyAction(res.error || 'No se pudo desconectar Mercado Pago.', 'error');
        return;
      }
      applyServerMpSync({
        mercadoPagoConnected: false,
        mercadoPagoAccountLabel: '',
        mercadoPagoConnectedAt: null,
        onlinePaymentEnabled: false,
      });
      setMpNeedsReconnectBanner(null);
      setMpError(null);
      setMpCardExpanded(false);
      setMpDetailsOpen(false);
      setMpManageModalOpen(false);
      notifyAction('Se desconectó tu cuenta de Mercado Pago', 'info');
    } finally {
      setMpDisconnecting(false);
    }
  };

  const handleAddManualMethod = (preset?: { name: string; category: ManualPaymentCategory }) => {
    if (!canEdit) return;
    const newId = `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newMethod: ManualPaymentMethod = {
      id: newId,
      name: preset ? preset.name : '',
      instructions: '',
      category: preset ? preset.category : 'Otro',
      isActive: true,
      qrAttachmentEnabled: false,
      qrImages: [],
    };
    updateConfig((prev) => ({
      ...prev,
      manualMethods: [...prev.manualMethods, newMethod],
    }));
    ensureExpanded(newId);
    if (!preset) {
      setEditingNameId(newId);
    } else {
      setEditingNameId(null);
    }
  };

  const updateManualMethod = (id: string, patch: Partial<ManualPaymentMethod>) => {
    if (!canEdit) return;
    updateConfig((prev) => ({
      ...prev,
      manualMethods: prev.manualMethods.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const removeManualMethod = (id: string) => {
    if (!canEdit) return;
    updateConfig((prev) => ({
      ...prev,
      qrAttachmentEnabled: false,
      qrImages: [],
      manualMethods: prev.manualMethods.filter((m) => m.id !== id),
    }));
    setExpandedIds((prev) => prev.filter((item) => item !== id));
    if (editingNameId === id) setEditingNameId(null);
    setUploadingQrByMethod((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleMethodQrFiles = async (methodId: string, fileList: FileList | File[] | null) => {
    if (!canEdit) return;
    if (!fileList || fileList.length === 0) return;
    const targetMethod = config.manualMethods.find((m) => m.id === methodId);
    if (!targetMethod) return;
    const currentCount = Array.isArray(targetMethod.qrImages) ? targetMethod.qrImages.length : 0;
    const remainingSlots = Math.max(0, 5 - currentCount);
    if (remainingSlots <= 0) {
      notifyAction('Puedes adjuntar hasta 5 imágenes como máximo por método.', 'error');
      return;
    }

    const validFiles: File[] = [];
    for (const file of Array.from(fileList).slice(0, remainingSlots)) {
      const mimeLower = (file.type || '').toLowerCase();
      const isSupportedImage =
        ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/avif'].includes(mimeLower) ||
        (!mimeLower && /\.(png|jpe?g|webp|avif)$/i.test(file.name));
      if (!isSupportedImage) {
        notifyAction(`Formato no soportado (${file.name}). Usa PNG, JPG, WEBP o AVIF.`, 'error');
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        notifyAction(`${file.name} supera el límite de 5MB.`, 'error');
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) return;

    setUploadingQrByMethod((prev) => ({ ...prev, [methodId]: true }));
    try {
      const uploadedUrls: string[] = [];
      for (const file of validFiles) {
        const res = await uploadImageToR2(file, 'design');
        if (res.success && res.url) {
          pendingUploadedQrUrlsRef.current.add(res.url);
          uploadedUrls.push(res.url);
        } else {
          notifyAction(res.error || `No se pudo subir "${file.name}".`, 'error');
        }
      }
      if (uploadedUrls.length > 0) {
        updateConfig((prev) => ({
          ...prev,
          qrAttachmentEnabled: false,
          qrImages: [],
          manualMethods: prev.manualMethods.map((m) => {
            if (m.id !== methodId) return m;
            const existing = Array.isArray(m.qrImages) ? m.qrImages : [];
            return {
              ...m,
              qrAttachmentEnabled: true,
              qrImages: [...existing, ...uploadedUrls].slice(0, 5),
            };
          }),
        }));
      }
    } finally {
      setUploadingQrByMethod((prev) => ({ ...prev, [methodId]: false }));
    }
  };

  const handleRemoveMethodQrImage = (methodId: string, url: string) => {
    if (!canEdit) return;
    const usedElsewhere = config.manualMethods.some(
      (m) => m.id !== methodId && Array.isArray(m.qrImages) && m.qrImages.includes(url)
    );
    updateConfig((prev) => ({
      ...prev,
      qrAttachmentEnabled: false,
      qrImages: [],
      manualMethods: prev.manualMethods.map((m) =>
        m.id === methodId
          ? {
              ...m,
              qrImages: (Array.isArray(m.qrImages) ? m.qrImages : []).filter((item) => item !== url),
            }
          : m
      ),
    }));
    const isPendingUnsaved = pendingUploadedQrUrlsRef.current.has(url);
    if (isPendingUnsaved) {
      pendingUploadedQrUrlsRef.current.delete(url);
      if (url.startsWith('http') && !usedElsewhere) {
        void deleteImageFromR2(url);
      }
    }
  };

  const existingMethodNames = new Set(
    config.manualMethods.map((m) => m.name.trim().toLowerCase()).filter(Boolean)
  );
  const availablePresets = QUICK_METHOD_PRESETS.filter(
    (p) => !existingMethodNames.has(p.name.toLowerCase())
  );

  const formattedConnectedDate = (() => {
    if (!config.mercadoPagoConnectedAt) return null;
    const d = new Date(config.mercadoPagoConnectedAt);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString('es-PE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  })();

  return (
    <div className="w-full space-y-2.5 animate-fade-in">
      <SellerPageHeader
        title="Métodos de pago"
        saveStatus={saveStatus}
        lastPublishedAt={lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={handlePublishPaymentSection}
        settings={{ ...settings, paymentConfig: config }}
        onNavigateSubTab={onNavigateSubTab}
      />

      {/* ======================================================
          SECCIÓN 1: PAGOS EN LÍNEA
          ====================================================== */}
      <section className="space-y-2.5 md:space-y-2">
        <div>
          <h2 className="text-lg md:text-[0.9375rem] font-bold text-slate-900">Pagos en línea</h2>
          <p className="hidden md:block mt-0.5 text-xs text-slate-500 leading-snug">
            Tu cliente paga con un enlace y el proveedor confirma el pago.
          </p>
        </div>

        {/* Contenedor Integraciones */}
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="bg-slate-50/80 px-4 md:px-3.5 py-2.5 md:py-2 border-b border-slate-200/80">
            <h3 className="text-sm md:text-[0.78125rem] font-bold text-slate-900">Integraciones</h3>
          </div>

          <div className="p-3 sm:p-3.5 space-y-2">
            {mpNeedsReconnectBanner && !config.mercadoPagoConnected && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-sm md:text-[0.78125rem] text-amber-900 flex items-start justify-between gap-2">
                <span>{mpNeedsReconnectBanner}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setMpNeedsReconnectBanner(null)}
                  aria-label="Cerrar aviso"
                  className="h-11 w-11 md:h-7 md:w-7 text-amber-700 hover:text-amber-900 hover:bg-amber-100/60 shrink-0"
                >
                  <IoCloseOutline className="w-5 h-5 md:w-4 md:h-4" />
                </Button>
              </div>
            )}

            {mpError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2.5 text-sm md:text-[0.78125rem] text-rose-800 flex items-start justify-between gap-2">
                <span>{mpError}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setMpError(null)}
                  aria-label="Cerrar error"
                  className="h-11 w-11 md:h-7 md:w-7 text-rose-700 hover:text-rose-900 hover:bg-rose-100/60 shrink-0"
                >
                  <IoCloseOutline className="w-5 h-5 md:w-4 md:h-4" />
                </Button>
              </div>
            )}

            {blockedPopupAuthUrl && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3.5 text-sm md:text-[0.78125rem] text-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">Ventana emergente bloqueada</p>
                  <p className="text-slate-600 mt-0.5">
                    Haz clic en el botón para autorizar tu cuenta de Mercado Pago en una pestaña nueva.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={blockedPopupAuthUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      setMpConnecting(true);
                      startStatusFallbackPolling(40);
                    }}
                    className="inline-flex min-h-11 md:min-h-0 items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#009EE3] hover:bg-[#0089c7] text-white text-sm md:text-[0.78125rem] font-semibold transition-colors"
                  >
                    <IoLinkOutline className="w-5 h-5 md:w-4 md:h-4" />
                    <span>Abrir Mercado Pago</span>
                  </a>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setBlockedPopupAuthUrl(null)}
                    aria-label="Cerrar aviso"
                    className="h-11 w-11 md:size-7 rounded-lg text-slate-400 hover:text-slate-700"
                  >
                    <IoCloseOutline className="w-5 h-5 md:w-4 md:h-4" />
                  </Button>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
              {mpConnecting ? (
                <div className="min-h-[4.25rem] px-3.5 py-4 flex flex-col sm:flex-row items-center justify-center gap-2 text-sm md:text-[0.8125rem] font-medium text-slate-700">
                  <Spinner className="size-4 text-slate-600" />
                  <span>Esperando autorización en Mercado Pago...</span>
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={() => {
                      cleanupOAuthWatchers();
                      setMpConnecting(false);
                    }}
                    className="min-h-11 md:min-h-0 h-auto px-2 md:px-0 py-0 text-xs text-slate-500 underline hover:text-slate-800 sm:ml-2"
                  >
                    Cancelar
                  </Button>
                </div>
              ) : config.mercadoPagoConnected ? (
                <>
                  {/* Cabecera Mercado Pago conectado */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setMpCardExpanded((v) => !v)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setMpCardExpanded((v) => !v);
                      }
                    }}
                    className="min-h-14 md:min-h-0 px-3.5 sm:px-4 py-3 md:py-2.5 flex items-center justify-between gap-2.5 cursor-pointer select-none hover:bg-slate-50/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MercadoPagoLogo className="w-9 h-9 md:w-8 md:h-8 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm md:text-[0.8125rem] font-bold tracking-tight text-slate-900">
                          MERCADO PAGO
                        </div>
                        <p className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">
                          Tu vendedor genera links de pago para tarjeta automáticamente.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={!canEdit}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!canEdit) return;
                          updateConfig((prev) => ({
                            ...prev,
                            onlinePaymentEnabled: !prev.onlinePaymentEnabled,
                          }));
                        }}
                        title={
                          config.onlinePaymentEnabled
                            ? 'Pausar pagos en línea'
                            : 'Activar pagos en línea'
                        }
                        className={`relative before:absolute before:-inset-y-2 before:-inset-x-1 md:before:hidden h-auto px-2.5 py-0.5 rounded-lg text-xs font-medium disabled:opacity-65 ${
                          config.onlinePaymentEnabled
                            ? 'bg-[#ecfdf5] text-[#15803d] border-[#bbf7d0]/70 hover:bg-[#d1fae5] hover:text-[#15803d]'
                            : 'bg-slate-100 text-slate-500 border-slate-200/80 hover:bg-slate-200/70 hover:text-slate-600'
                        }`}
                      >
                        {config.onlinePaymentEnabled ? 'Activo' : 'Pausado'}
                      </Button>

                      <span className="p-1 text-slate-400">
                        {mpCardExpanded ? (
                          <IoChevronUpOutline className="w-5 h-5 md:w-4 md:h-4" />
                        ) : (
                          <IoChevronDownOutline className="w-5 h-5 md:w-4 md:h-4" />
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Cuerpo expandido Mercado Pago */}
                  {mpCardExpanded && (
                    <>
                      <div className="border-t border-slate-100 px-3.5 sm:px-4 py-3 space-y-2.5">
                        <Label
                          htmlFor="mp_online_instructions"
                          className="block text-sm md:text-[0.8125rem] font-semibold text-slate-900"
                        >
                          Instrucciones de pago
                        </Label>
                        <Textarea
                          id="mp_online_instructions"
                          rows={3}
                          disabled={!canEdit}
                          value={onlinePaymentInstructions}
                          onChange={(e) => handleOnlineInstructionsChange(e.target.value)}
                          placeholder={DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS}
                          className="rounded-xl border-slate-200 bg-white text-base md:text-[0.84375rem] text-slate-800 resize-y disabled:opacity-65"
                        />
                        <p className="hidden md:block text-xs text-slate-500 leading-snug">
                          Tu vendedor reemplaza{' '}
                          <code className="font-mono text-xs md:text-[0.71875rem] text-slate-600">{'{{link_pago}}'}</code>{' '}
                          por el link de pago de Mercado Pago automáticamente.
                        </p>

                        <Collapsible
                          open={mpPreviewOpen}
                          onOpenChange={setMpPreviewOpen}
                          className="rounded-xl border border-slate-200/90 bg-slate-50/40 overflow-hidden"
                        >
                          <CollapsibleTrigger asChild>
                            <button
                              type="button"
                              className="group w-full min-h-11 md:min-h-0 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-sm md:text-[0.78125rem] font-medium text-slate-600 hover:bg-slate-100/60 transition-colors cursor-pointer select-none"
                            >
                              <span>Ver vista previa del mensaje</span>
                              <IoChevronDownOutline className="w-5 h-5 md:w-4 md:h-4 text-slate-400 transition-transform group-data-[state=open]:rotate-180" />
                            </button>
                          </CollapsibleTrigger>
                          <CollapsibleContent className="px-3.5 pb-3 pt-1 border-t border-slate-200/70">
                            <div className="text-sm md:text-[0.8125rem] text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                              {renderPaymentInstructionsPreview(onlinePaymentInstructions)}
                            </div>
                          </CollapsibleContent>
                        </Collapsible>
                      </div>

                      <Collapsible
                        open={mpDetailsOpen}
                        onOpenChange={setMpDetailsOpen}
                        className="border-t border-slate-200/80"
                      >
                        <CollapsibleTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            className="w-full min-h-11 md:min-h-0 h-auto rounded-none px-3.5 py-2 flex items-center justify-between text-sm md:text-[0.78125rem] font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-50/70"
                          >
                            <span>Ver detalles</span>
                            {mpDetailsOpen ? (
                              <IoChevronUpOutline className="w-5 h-5 md:w-4 md:h-4 text-slate-400" />
                            ) : (
                              <IoChevronDownOutline className="w-5 h-5 md:w-4 md:h-4 text-slate-400" />
                            )}
                          </Button>
                        </CollapsibleTrigger>

                        <CollapsibleContent className="px-3.5 pb-3 pt-1.5 text-xs text-slate-600 space-y-1 border-t border-slate-100 bg-slate-50/40">
                          <p>
                            • Cuenta vinculada:{' '}
                            <span className="font-semibold text-slate-800">
                              {config.mercadoPagoAccountLabel || 'Mercado Pago'}
                            </span>
                            {formattedConnectedDate ? ` (conectada el ${formattedConnectedDate})` : ''}.
                          </p>
                          <p>• Genera enlaces de pago únicos por pedido con tarjetas de crédito, débito y saldo Mercado Pago (en {settings.currency || 'PEN'}).</p>
                          <p>• Confirmación automática del estado del pago sin necesidad de revisar capturas manualmente.</p>
                          <p>• Los fondos ingresan directo a tu cuenta vinculada de Mercado Pago {settings.country || 'Perú'} según sus comisiones vigentes.</p>
                        </CollapsibleContent>
                      </Collapsible>

                      {canManageMp && (
                        <div className="border-t border-slate-200/80 px-3.5 py-2 flex items-center justify-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setMpManageModalOpen(true)}
                            className="min-h-11 md:min-h-0 px-3 md:px-2 py-1 h-auto rounded-lg text-rose-600 hover:bg-rose-50 hover:text-rose-700 text-sm md:text-[0.78125rem] font-medium"
                          >
                            <UnlinkChainIcon className="w-5 h-5 md:w-4 md:h-4 shrink-0" />
                            <span>Desconectar</span>
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="p-3.5 md:p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                      <MercadoPagoLogo className="w-9 h-9 md:w-8 md:h-8 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm md:text-[0.8125rem] font-bold tracking-tight text-slate-900">
                            MERCADO PAGO
                          </span>
                        </div>
                        <p className="hidden md:block text-[0.78125rem] text-slate-500 mt-0.5 leading-snug">
                          Conecta tu cuenta de Mercado Pago {settings.country || 'Perú'} con un clic para generar links de pago.
                        </p>
                      </div>
                    </div>

                    {canManageMp ? (
                      <Button
                        type="button"
                        disabled={mpConnecting}
                        onClick={() => void handleStartMpConnect()}
                        className="w-full sm:w-auto h-11 md:h-9 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold shrink-0 shadow-2xs"
                      >
                        <IoLinkOutline className="w-5 h-5 md:w-4 md:h-4 shrink-0" />
                        <span>Conectar</span>
                      </Button>
                    ) : (
                      <Badge variant="secondary" className="rounded-full shrink-0">
                        Solo Admin / Propietario
                      </Badge>
                    )}
                  </div>

                  <Collapsible
                    open={mpDetailsOpen}
                    onOpenChange={setMpDetailsOpen}
                    className="border-t border-slate-200/80"
                  >
                    <CollapsibleTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        className="w-full min-h-11 md:min-h-0 h-auto rounded-none px-3.5 py-2 flex items-center justify-between text-sm md:text-[0.78125rem] font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-50/70"
                      >
                        <span>Ver detalles</span>
                        {mpDetailsOpen ? (
                          <IoChevronUpOutline className="w-5 h-5 md:w-4 md:h-4 text-slate-400" />
                        ) : (
                          <IoChevronDownOutline className="w-5 h-5 md:w-4 md:h-4 text-slate-400" />
                        )}
                      </Button>
                    </CollapsibleTrigger>

                    <CollapsibleContent className="px-3.5 pb-3 pt-1.5 text-xs text-slate-600 space-y-1 border-t border-slate-100 bg-slate-50/40">
                      <p>• Genera enlaces de pago únicos por pedido con tarjetas de crédito, débito y saldo Mercado Pago (en {settings.currency || 'PEN'}).</p>
                      <p>• Confirmación automática del estado del pago sin necesidad de revisar capturas manualmente.</p>
                      <p>• Los fondos ingresan directo a tu cuenta vinculada de Mercado Pago {settings.country || 'Perú'} según sus comisiones vigentes.</p>
                    </CollapsibleContent>
                  </Collapsible>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================
          SECCIÓN 2: PAGOS CON REVISIÓN MANUAL
          ====================================================== */}
      <section className="space-y-2.5 md:space-y-2">
        <div>
          <h2 className="text-lg md:text-[0.9375rem] font-bold text-slate-900">Pagos con revisión manual</h2>
          <p className="hidden md:block mt-0.5 text-xs text-slate-500">
            Yape, Plin, transferencias y efectivo. Tú revisas cada comprobante.
          </p>
        </div>

        {/* Lista de métodos manuales */}
        <div className="space-y-2 md:space-y-1.5">
          {config.manualMethods.map((method) => {
            const isExpanded = expandedIds.includes(method.id);
            const isEditingName = editingNameId === method.id;
            const hasName = method.name.trim().length > 0;

            return (
              <div
                key={method.id}
                className="rounded-2xl border border-slate-200/90 bg-white transition-colors"
              >
                {/* Header */}
                <div
                  onClick={() => {
                    if (!isEditingName) toggleExpand(method.id);
                  }}
                  className="min-h-14 md:min-h-0 px-3.5 py-2.5 md:py-2 flex items-center justify-between gap-2 cursor-pointer select-none"
                >
                  {isEditingName ? (
                    <Input
                      type="text"
                      autoFocus
                      value={method.name}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => updateManualMethod(method.id, { name: e.target.value })}
                      onBlur={() => setEditingNameId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') {
                          e.preventDefault();
                          setEditingNameId(null);
                        }
                      }}
                      placeholder="Ej: Yape, BCP, Efectivo"
                      className="flex-1 min-w-0 h-11 md:h-8.5 rounded-xl border-2 border-[#164e43] bg-white text-base md:text-[0.84375rem] font-medium text-slate-900"
                    />
                  ) : (
                    <div className="min-w-0 flex-1">
                      {hasName ? (
                        <span
                          className={`text-sm md:text-[0.84375rem] truncate block ${
                            method.isActive
                              ? 'font-semibold text-slate-900'
                              : 'font-medium text-slate-500'
                          }`}
                        >
                          {method.name}
                        </span>
                      ) : (
                        <span className="text-sm md:text-[0.84375rem] italic text-slate-500 truncate block">
                          Ej: Yape, BCP, Efectivo
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-2 shrink-0">
                    {canEdit && !isEditingName && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          ensureExpanded(method.id);
                          setEditingNameId(method.id);
                        }}
                        aria-label={`Renombrar ${method.name || 'forma de pago'}`}
                        className="h-11 w-11 md:size-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      >
                        <IoPencilOutline className="w-5 h-5 md:w-4 md:h-4" />
                      </Button>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={!canEdit}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!canEdit) return;
                        updateManualMethod(method.id, { isActive: !method.isActive });
                      }}
                      title={method.isActive ? 'Pausar forma de pago' : 'Activar forma de pago'}
                      className={`relative before:absolute before:-inset-y-2 before:-inset-x-1 md:before:hidden h-auto px-2.5 py-0.5 rounded-lg text-xs md:text-[0.71875rem] font-medium disabled:opacity-65 ${
                        method.isActive
                          ? 'bg-[#ecfdf5] text-[#15803d] border-[#bbf7d0]/70 hover:bg-[#d1fae5] hover:text-[#15803d]'
                          : 'bg-slate-100 text-slate-500 border-slate-200/80 hover:bg-slate-200/70 hover:text-slate-600'
                      }`}
                    >
                      {method.isActive ? 'Activo' : 'Pausado'}
                    </Button>

                    <span className="p-0.5 text-slate-400">
                      {isExpanded ? (
                        <IoChevronUpOutline className="w-5 h-5 md:w-4 md:h-4" />
                      ) : (
                        <IoChevronDownOutline className="w-5 h-5 md:w-4 md:h-4" />
                      )}
                    </span>
                  </div>
                </div>

                {/* Body */}
                {isExpanded && (
                  <div className="border-t border-slate-100 px-3.5 py-3 md:py-2.5 space-y-3 md:space-y-2.5">
                    <Field className="gap-1.5">
                      <FieldLabel className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                        Instrucciones
                      </FieldLabel>
                      <Textarea
                        value={method.instructions}
                        disabled={!canEdit}
                        onChange={(e) => updateManualMethod(method.id, { instructions: e.target.value })}
                        placeholder="Ej: Yape al número 987-654-321 a nombre de Mi Tienda."
                        rows={3}
                        className="mt-1 rounded-xl border-slate-200 bg-white text-base md:text-[0.84375rem] text-slate-800 resize-y disabled:opacity-65"
                      />
                    </Field>

                    <Field className="gap-1.5">
                      <FieldLabel className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                        Categoría
                      </FieldLabel>
                      <CategoryDropdown
                        value={method.category}
                        disabled={!canEdit}
                        onChange={(nextCat) => updateManualMethod(method.id, { category: nextCat })}
                      />
                    </Field>

                    {/* Adjuntar QR o imagen (opcional) por forma de pago */}
                    {(() => {
                      const methodQrEnabled = Boolean(method.qrAttachmentEnabled);
                      const methodQrImages = Array.isArray(method.qrImages) ? method.qrImages : [];
                      const isMethodUploadingQr = Boolean(uploadingQrByMethod[method.id]);
                      const methodDisplayName = method.name.trim();

                      return (
                        <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 px-3 py-2.5 space-y-2.5">
                          <div className="flex items-center gap-3 min-h-11 md:min-h-0">
                            <GreenSwitch
                              checked={methodQrEnabled}
                              disabled={!canEdit}
                              onChange={(next) =>
                                updateConfig((prev) => ({
                                  ...prev,
                                  qrAttachmentEnabled: false,
                                  qrImages: [],
                                  manualMethods: prev.manualMethods.map((m) =>
                                    m.id === method.id ? { ...m, qrAttachmentEnabled: next } : m
                                  ),
                                }))
                              }
                              ariaLabel={`Adjuntar QR o imagen para ${methodDisplayName || 'forma de pago'}`}
                            />
                            <span className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                              Adjuntar QR o imagen{' '}
                              <span className="font-normal text-slate-400">(opcional)</span>
                            </span>
                          </div>

                          {methodQrEnabled && (
                            <div className="space-y-3 pt-0.5">
                              <p className="hidden md:block text-[0.78125rem] text-slate-500">
                                Sube fotos de tu QR, número de cuenta o cualquier dato útil para{' '}
                                <span className="font-medium text-slate-700">
                                  {methodDisplayName || 'esta forma de pago'}
                                </span>
                                . El vendedor enviará estas imágenes solo cuando el cliente elija este método.
                              </p>

                              {methodQrImages.length > 0 && (
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                                  {methodQrImages.map((imgUrl, idx) => (
                                    <div
                                      key={`${method.id}-${imgUrl.slice(0, 32)}-${idx}`}
                                      className="relative group aspect-square rounded-xl border border-slate-200 bg-white overflow-hidden"
                                    >
                                      <img
                                        src={imgUrl}
                                        alt={`QR o referencia ${methodDisplayName || 'pago'} ${idx + 1}`}
                                        className="w-full h-full object-cover"
                                      />
                                      {canEdit && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          onClick={() => handleRemoveMethodQrImage(method.id, imgUrl)}
                                          aria-label="Eliminar imagen"
                                          className="absolute top-1.5 right-1.5 size-6 rounded-full bg-slate-900/75 text-white hover:bg-rose-600 hover:text-white opacity-95 before:absolute before:-inset-2.5 md:before:hidden"
                                        >
                                          <IoCloseOutline className="w-3.5 h-3.5" />
                                        </Button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {canEdit && methodQrImages.length < 5 && (
                                <FileUpload
                                  accept="image/png,image/jpeg,image/webp,image/avif,.avif"
                                  multiple
                                  maxFiles={Math.max(1, 5 - methodQrImages.length)}
                                  maxSize={5 * 1024 * 1024}
                                  disabled={isMethodUploadingQr}
                                  value={[]}
                                  title={
                                    isMethodUploadingQr
                                      ? 'Subiendo imágenes...'
                                      : 'Sube tus imágenes de referencia'
                                  }
                                  description="PNG, JPG, WEBP o AVIF · hasta 5 archivos de 5 MB"
                                  browseLabel={
                                    isMethodUploadingQr ? 'Subiendo...' : 'Seleccionar imágenes'
                                  }
                                  onFilesAccepted={(files) => {
                                    void handleMethodQrFiles(method.id, files);
                                  }}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {canEdit && (
                      <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-4">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => updateManualMethod(method.id, { isActive: !method.isActive })}
                          className="min-h-11 md:min-h-0 h-auto px-3 md:px-2 py-1 text-sm md:text-[0.8125rem] font-medium text-slate-500 hover:text-slate-800"
                        >
                          {method.isActive ? (
                            <>
                              <PauseBarsIcon className="w-5 h-5 md:w-4 md:h-4" />
                              <span>Pausar</span>
                            </>
                          ) : (
                            <>
                              <PlayResumeIcon className="w-5 h-5 md:w-4 md:h-4 text-[#164e43]" />
                              <span className="text-[#164e43]">Activar</span>
                            </>
                          )}
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeManualMethod(method.id)}
                          aria-label={`Eliminar ${method.name || 'forma de pago'}`}
                          className="h-11 w-11 md:size-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <IoTrashOutline className="w-5 h-5 md:w-4 md:h-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Fila Agregar forma de pago + Presets rápidos */}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 md:gap-1.5 pt-0.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleAddManualMethod()}
              className="min-h-11 md:min-h-0 h-11 md:h-9 px-3.5 md:px-3 py-1.5 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-sm md:text-[0.78125rem] font-semibold text-slate-800"
            >
              <PlusCircleIcon className="w-5 h-5 md:w-4 md:h-4 text-slate-600 shrink-0" />
              <span>Agregar forma de pago</span>
            </Button>

            {availablePresets.map((preset) => (
              <Button
                key={preset.name}
                type="button"
                variant="outline"
                onClick={() => handleAddManualMethod(preset)}
                className="min-h-11 md:min-h-0 h-11 md:h-9 px-3.5 md:px-3 py-1.5 rounded-xl border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-[#bbf7d0] hover:text-[#164e43] text-sm md:text-[0.78125rem] font-medium text-slate-800"
              >
                {preset.name}
              </Button>
            ))}
          </div>
        )}

        {/* Card Validación de comprobantes */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 space-y-2.5 md:space-y-2">
          <div className="flex items-center gap-2">
            <h3 className="text-base md:text-[0.84375rem] font-bold text-slate-900">
              Validación de comprobantes
            </h3>
            <Badge className="bg-[#ecfdf5] text-[#164e43] border-transparent text-xs md:text-[0.65625rem] font-semibold">
              Nuevo
            </Badge>
          </div>

          <div className="min-h-12 md:min-h-0 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                Avisarme de comprobantes
              </p>
              <p className="hidden md:block text-[0.71875rem] text-slate-500 mt-0.5">
                En la app y en Pagos por validar.
              </p>
            </div>
            <GreenSwitch
              checked={config.notifyNewReceipts}
              disabled={!canEdit}
              onChange={(next) =>
                updateConfig((prev) => ({ ...prev, notifyNewReceipts: next }))
              }
              ariaLabel="Avisarme de comprobantes"
            />
          </div>

          <div className="border-t border-slate-100" />

          <div className="min-h-12 md:min-h-0 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                Avisar rechazo al comprador
              </p>
              <p className="hidden md:block text-[0.71875rem] text-slate-500 mt-0.5">
                Recibe el motivo por WhatsApp.
              </p>
            </div>
            <GreenSwitch
              checked={config.notifyBuyerRejection}
              disabled={!canEdit}
              onChange={(next) =>
                updateConfig((prev) => ({ ...prev, notifyBuyerRejection: next }))
              }
              ariaLabel="Avisar rechazo al comprador"
            />
          </div>
        </div>
      </section>

      {/* ======================================================
          MODAL: ADMINISTRAR CUENTA MERCADO PAGO (SOLO LECTURA + DESCONECTAR)
          ====================================================== */}
      <Dialog
        open={mpManageModalOpen && config.mercadoPagoConnected}
        onOpenChange={(open) => {
          if (!mpDisconnecting) setMpManageModalOpen(open);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)] max-w-[25rem] rounded-2xl p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))]" showCloseButton={!mpDisconnecting}>
          <DialogHeader>
            <div className="flex items-center gap-2.5 pr-6">
              <MercadoPagoLogo className="w-9 h-9 shrink-0" />
              <div>
                <DialogTitle className="text-base">Cuenta de Mercado Pago</DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  Conexión verificada mediante OAuth de Mercado Pago {settings.country || 'Perú'}.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5 text-sm md:text-[0.78125rem]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Cuenta vinculada</span>
              <span className="font-semibold text-slate-900 truncate">
                {config.mercadoPagoAccountLabel || 'Mercado Pago'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">País / Moneda</span>
              <span className="font-medium text-slate-800">{settings.country || 'Perú'} ({settings.currency || 'PEN'})</span>
            </div>
            {formattedConnectedDate && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Conectada el</span>
                <span className="font-medium text-slate-800">{formattedConnectedDate}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={mpDisconnecting}
              onClick={() => void handleDisconnectMp()}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 text-sm md:text-[0.8125rem] font-semibold"
            >
              {mpDisconnecting && (
                <Spinner className="size-3.5 text-rose-600" />
              )}
              <span>{mpDisconnecting ? 'Desconectando...' : 'Desconectar'}</span>
            </Button>

            <Button
              type="button"
              disabled={mpDisconnecting}
              onClick={() => setMpManageModalOpen(false)}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm md:text-[0.8125rem] font-semibold"
            >
              Cerrar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
