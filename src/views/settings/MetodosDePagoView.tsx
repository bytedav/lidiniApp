import React, { useEffect, useRef, useState } from 'react';
import mercadoPagoLogo from '../../assets/mercadopago-logo.jpg';
import { AnchoredPopover } from '../../components/AnchoredPopover';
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
  publishAgentSnapshot,
  saveWorkspaceConfigSection,
} from '../../services/workspaceConfigService';
import {
  ConfiguracionSubTab,
  ManualPaymentCategory,
  ManualPaymentMethod,
  OnlinePaymentTiming,
  PaymentPageConfig,
  StoreSettings,
} from '../../types';
import { SaveSyncStatus, SellerPageHeader } from './SellerPageHeader';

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

const PAYMENT_TIMING_OPTIONS: Array<{
  id: OnlinePaymentTiming;
  title: string;
  description: string;
}> = [
  {
    id: 'al_confirmar',
    title: 'Al confirmar el pedido',
    description: 'El asistente envía el enlace de pago ni bien el cliente confirma su carrito.',
  },
  {
    id: 'antes_enviar',
    title: 'Antes de despachar',
    description: 'Se valida el stock primero y luego se comparte el enlace de cobro.',
  },
  {
    id: 'contraentrega',
    title: 'Permitir pagar al recibir',
    description: 'El cliente elige si paga en línea por adelantado o al momento de la entrega.',
  },
];

const GreenSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}> = ({ checked, onChange, ariaLabel, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    aria-disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
      disabled
        ? 'bg-slate-200 opacity-60 cursor-not-allowed'
        : checked
          ? 'bg-[#164e43] cursor-pointer'
          : 'bg-slate-200 hover:bg-slate-300/80 cursor-pointer'
    }`}
  >
    <span
      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
        checked ? 'translate-x-[22px]' : 'translate-x-[2px]'
      }`}
    />
  </button>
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

const UploadTrayIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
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
      className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]/70 font-mono text-[12px] font-medium"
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
  onChange: (next: ManualPaymentCategory) => void;
}

const CategoryDropdown: React.FC<CategoryDropdownProps> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="relative w-full">
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border bg-white text-[13.5px] text-slate-900 transition-colors cursor-pointer ${
          open ? 'border-[#164e43] ring-2 ring-[#164e43]/15' : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <span>{value}</span>
        {open ? (
          <IoChevronUpOutline className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <IoChevronDownOutline className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      <AnchoredPopover
        open={open}
        anchorRef={anchorRef}
        onClose={() => setOpen(false)}
        placement="bottom-start"
        matchAnchorWidth
        zIndex={150}
        className="bg-white border border-slate-200/90 rounded-2xl shadow-xl p-1.5 text-[13.5px]"
      >
        {PAYMENT_CATEGORIES.map((cat) => {
          const isSelected = cat === value;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => {
                onChange(cat);
                setOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#ecfdf5] text-[#164e43] font-medium'
                  : 'text-slate-800 hover:bg-slate-50 font-normal'
              }`}
            >
              <span>{cat}</span>
              {isSelected && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43] shrink-0" />}
            </button>
          );
        })}
      </AnchoredPopover>
    </div>
  );
};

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
}) => {
  const [mpCardExpanded, setMpCardExpanded] = useState(false);
  const [mpDetailsOpen, setMpDetailsOpen] = useState(false);
  const [mpConnecting, setMpConnecting] = useState(false);
  const [mpDisconnecting, setMpDisconnecting] = useState(false);
  const [mpManageModalOpen, setMpManageModalOpen] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpNeedsReconnectBanner, setMpNeedsReconnectBanner] = useState<string | null>(null);
  const [blockedPopupAuthUrl, setBlockedPopupAuthUrl] = useState<string | null>(null);
  const [timingModalOpen, setTimingModalOpen] = useState(false);

  const [onlinePaymentInstructions, setOnlinePaymentInstructions] = useState<string>(() => {
    const ws = loadWorkspaceConfig(settings.username);
    return typeof ws.messages.onlinePaymentInstructions === 'string'
      ? ws.messages.onlinePaymentInstructions
      : DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS;
  });
  const hasEditedInstructionsRef = useRef(false);

  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [draggingQrMethodId, setDraggingQrMethodId] = useState<string | null>(null);
  const [uploadingQrByMethod, setUploadingQrByMethod] = useState<Record<string, boolean>>({});
  const qrInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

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
    const cleanSlug = settings.username;
    if (cleanSlug) {
      const latest = loadWorkspaceConfig(cleanSlug);
      saveWorkspaceConfigSection(cleanSlug, 'messages', {
        ...latest.messages,
        onlinePaymentInstructions,
      });
    }
    await onPublish();
    if (cleanSlug) {
      await publishAgentSnapshot(cleanSlug, new Date().toISOString(), settings.id);
    }
    hasEditedInstructionsRef.current = false;
  };

  const updateConfig = (updater: (prev: PaymentPageConfig) => PaymentPageConfig) => {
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
    updateConfig((prev) => ({
      ...prev,
      manualMethods: prev.manualMethods.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const removeManualMethod = (id: string) => {
    updateConfig((prev) => ({
      ...prev,
      qrAttachmentEnabled: false,
      qrImages: [],
      manualMethods: prev.manualMethods.filter((m) => m.id !== id),
    }));
    setExpandedIds((prev) => prev.filter((item) => item !== id));
    if (editingNameId === id) setEditingNameId(null);
    if (draggingQrMethodId === id) setDraggingQrMethodId(null);
    setUploadingQrByMethod((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    delete qrInputRefs.current[id];
  };

  const handleMethodQrFiles = async (methodId: string, fileList: FileList | null) => {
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
      if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type.toLowerCase())) {
        notifyAction(`Formato no soportado (${file.name}). Usa PNG o JPG.`, 'error');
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
    if (url.startsWith('http') && !usedElsewhere) {
      void deleteImageFromR2(url);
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
    <div className="max-w-[920px] space-y-7 animate-fade-in">
      <SellerPageHeader
        title="Métodos de pago"
        subtitle="Configura cómo cobra tu vendedor y qué instrucciones comparte con el cliente."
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
      <section className="space-y-3.5">
        <div>
          <h2 className="text-[16px] font-bold text-slate-900">Pagos en línea</h2>
          <p className="mt-0.5 text-[13px] text-slate-500 leading-relaxed">
            Tu cliente paga con un enlace y el proveedor confirma el pago. Define cuándo se cobra en{' '}
            <button
              type="button"
              onClick={() => setTimingModalOpen(true)}
              className="underline decoration-[#164e43]/60 text-[#164e43] hover:text-[#123e35] font-medium cursor-pointer"
            >
              Carrito y pago
            </button>
            .
          </p>
        </div>

        {/* Contenedor Integraciones */}
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="bg-slate-50/80 px-4 sm:px-5 py-3.5 border-b border-slate-200/80">
            <h3 className="text-[13.5px] font-bold text-slate-900">Integraciones</h3>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              Métodos de pago que se gestionan a través de integraciones externas.
            </p>
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            {mpNeedsReconnectBanner && !config.mercadoPagoConnected && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[12.5px] text-amber-900 flex items-start justify-between gap-2">
                <span>{mpNeedsReconnectBanner}</span>
                <button
                  type="button"
                  onClick={() => setMpNeedsReconnectBanner(null)}
                  className="text-amber-700 hover:text-amber-900 p-0.5 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>
            )}

            {mpError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2.5 text-[12.5px] text-rose-800 flex items-start justify-between gap-2">
                <span>{mpError}</span>
                <button
                  type="button"
                  onClick={() => setMpError(null)}
                  className="text-rose-700 hover:text-rose-900 p-0.5 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>
            )}

            {blockedPopupAuthUrl && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3.5 text-[12.5px] text-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#009EE3] hover:bg-[#0089c7] text-white text-[12.5px] font-semibold transition-colors"
                  >
                    <IoLinkOutline className="w-4 h-4" />
                    <span>Abrir Mercado Pago</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setBlockedPopupAuthUrl(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
              {mpConnecting ? (
                <div className="min-h-[82px] px-4 py-6 flex flex-col sm:flex-row items-center justify-center gap-2.5 text-[13.5px] font-medium text-slate-700">
                  <span className="w-4 h-4 border-2 border-slate-200 border-t-slate-600 rounded-full animate-spin" />
                  <span>Esperando autorización en Mercado Pago...</span>
                  <button
                    type="button"
                    onClick={() => {
                      cleanupOAuthWatchers();
                      setMpConnecting(false);
                    }}
                    className="text-[12px] text-slate-500 underline hover:text-slate-800 cursor-pointer sm:ml-2"
                  >
                    Cancelar
                  </button>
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
                    className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer select-none hover:bg-slate-50/40 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <MercadoPagoLogo className="w-9 h-9 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-bold tracking-tight text-slate-900">
                          MERCADO PAGO
                        </div>
                        <p className="text-[12.5px] sm:text-[13px] text-slate-500 mt-0.5 leading-snug">
                          Tu vendedor genera links de pago para tarjeta automáticamente.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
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
                        className={`px-2.5 py-0.5 rounded-lg text-[12px] font-medium border transition-colors cursor-pointer ${
                          config.onlinePaymentEnabled
                            ? 'bg-[#ecfdf5] text-[#15803d] border-[#bbf7d0]/70 hover:bg-[#d1fae5]'
                            : 'bg-slate-100 text-slate-500 border-slate-200/80 hover:bg-slate-200/70'
                        }`}
                      >
                        {config.onlinePaymentEnabled ? 'Activo' : 'Pausado'}
                      </button>

                      <span className="p-1 text-slate-400">
                        {mpCardExpanded ? (
                          <IoChevronUpOutline className="w-4 h-4" />
                        ) : (
                          <IoChevronDownOutline className="w-4 h-4" />
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Cuerpo expandido Mercado Pago */}
                  {mpCardExpanded && (
                    <>
                      <div className="border-t border-slate-100 px-4 sm:px-5 py-4 space-y-3">
                        <label
                          htmlFor="mp_online_instructions"
                          className="block text-[13px] font-semibold text-slate-900"
                        >
                          Instrucciones de pago
                        </label>
                        <textarea
                          id="mp_online_instructions"
                          rows={3}
                          value={onlinePaymentInstructions}
                          onChange={(e) => handleOnlineInstructionsChange(e.target.value)}
                          placeholder={DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 resize-y"
                        />
                        <p className="text-[12px] text-slate-500 leading-snug">
                          Tu vendedor reemplaza{' '}
                          <code className="font-mono text-[11.5px] text-slate-600">{'{{link_pago}}'}</code>{' '}
                          por el link de pago de Mercado Pago automáticamente.
                        </p>

                        <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 px-3.5 py-3">
                          <p className="text-[12px] font-medium text-slate-400 mb-1">Vista previa</p>
                          <div className="text-[13px] text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                            {renderPaymentInstructionsPreview(onlinePaymentInstructions)}
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-slate-200/80">
                        <button
                          type="button"
                          onClick={() => setMpDetailsOpen((v) => !v)}
                          className="w-full px-4 sm:px-5 py-2.5 flex items-center justify-between text-[13px] font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-50/70 transition-colors cursor-pointer"
                        >
                          <span>Ver detalles</span>
                          {mpDetailsOpen ? (
                            <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
                          ) : (
                            <IoChevronDownOutline className="w-4 h-4 text-slate-400" />
                          )}
                        </button>

                        {mpDetailsOpen && (
                          <div className="px-4 sm:px-5 pb-4 pt-2 text-[12.5px] text-slate-600 space-y-1.5 border-t border-slate-100 bg-slate-50/40">
                            <p>
                              • Cuenta vinculada:{' '}
                              <span className="font-semibold text-slate-800">
                                {config.mercadoPagoAccountLabel || 'Mercado Pago'}
                              </span>
                              {formattedConnectedDate ? ` (conectada el ${formattedConnectedDate})` : ''}.
                            </p>
                            <p>• Genera enlaces de pago únicos por pedido con tarjetas de crédito, débito y saldo Mercado Pago (en soles PEN).</p>
                            <p>• Confirmación automática del estado del pago sin necesidad de revisar capturas manualmente.</p>
                            <p>• Los fondos ingresan directo a tu cuenta vinculada de Mercado Pago Perú según sus comisiones vigentes.</p>
                          </div>
                        )}
                      </div>

                      <div className="border-t border-slate-200/80 px-4 sm:px-5 py-2.5 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => setMpManageModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-[13px] font-medium transition-colors cursor-pointer"
                        >
                          <UnlinkChainIcon className="w-4 h-4 shrink-0" />
                          <span>Desconectar</span>
                        </button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <MercadoPagoLogo className="w-11 h-11 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-bold tracking-tight text-slate-900">
                            MERCADO PAGO
                          </span>
                        </div>
                        <p className="text-[13px] text-slate-500 mt-0.5 leading-snug">
                          Conecta tu cuenta de Mercado Pago Perú con un clic para generar links de pago.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={mpConnecting}
                      onClick={() => void handleStartMpConnect()}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white text-[13px] font-semibold transition-colors cursor-pointer shrink-0 shadow-2xs"
                    >
                      <IoLinkOutline className="w-4 h-4 shrink-0" />
                      <span>Conectar</span>
                    </button>
                  </div>

                  <div className="border-t border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => setMpDetailsOpen((v) => !v)}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-[13px] font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-50/70 transition-colors cursor-pointer"
                    >
                      <span>Ver detalles</span>
                      {mpDetailsOpen ? (
                        <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
                      ) : (
                        <IoChevronDownOutline className="w-4 h-4 text-slate-400" />
                      )}
                    </button>

                    {mpDetailsOpen && (
                      <div className="px-4 pb-4 pt-1 text-[12.5px] text-slate-600 space-y-1.5 border-t border-slate-100 bg-slate-50/40">
                        <p>• Genera enlaces de pago únicos por pedido con tarjetas de crédito, débito y saldo Mercado Pago (en soles PEN).</p>
                        <p>• Confirmación automática del estado del pago sin necesidad de revisar capturas manualmente.</p>
                        <p>• Los fondos ingresan directo a tu cuenta vinculada de Mercado Pago Perú según sus comisiones vigentes.</p>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================
          SECCIÓN 2: PAGOS CON REVISIÓN MANUAL
          ====================================================== */}
      <section className="space-y-3.5">
        <div>
          <h2 className="text-[16px] font-bold text-slate-900">Pagos con revisión manual</h2>
          <p className="mt-0.5 text-[13px] text-slate-500">
            Yape, Plin, transferencias y efectivo. Tú revisas cada comprobante.
          </p>
        </div>

        {/* Lista de métodos manuales */}
        <div className="space-y-3">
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
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer select-none"
                >
                  {isEditingName ? (
                    <input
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
                      className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border-2 border-[#164e43] bg-white text-[14px] font-medium text-slate-900 placeholder:text-slate-400 outline-none"
                    />
                  ) : (
                    <div className="min-w-0 flex-1">
                      {hasName ? (
                        <span
                          className={`text-[14px] truncate block ${
                            method.isActive
                              ? 'font-semibold text-slate-900'
                              : 'font-medium text-slate-500'
                          }`}
                        >
                          {method.name}
                        </span>
                      ) : (
                        <span className="text-[14px] italic text-slate-500 truncate block">
                          Ej: Yape, BCP, Efectivo
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-2.5 shrink-0">
                    {!isEditingName && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          ensureExpanded(method.id);
                          setEditingNameId(method.id);
                        }}
                        aria-label={`Renombrar ${method.name || 'forma de pago'}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <IoPencilOutline className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateManualMethod(method.id, { isActive: !method.isActive });
                      }}
                      title={method.isActive ? 'Pausar forma de pago' : 'Activar forma de pago'}
                      className={`px-2.5 py-0.5 rounded-lg text-[12px] font-medium border transition-colors cursor-pointer ${
                        method.isActive
                          ? 'bg-[#ecfdf5] text-[#15803d] border-[#bbf7d0]/70 hover:bg-[#d1fae5]'
                          : 'bg-slate-100 text-slate-500 border-slate-200/80 hover:bg-slate-200/70'
                      }`}
                    >
                      {method.isActive ? 'Activo' : 'Pausado'}
                    </button>

                    <span className="p-1 text-slate-400">
                      {isExpanded ? (
                        <IoChevronUpOutline className="w-4 h-4" />
                      ) : (
                        <IoChevronDownOutline className="w-4 h-4" />
                      )}
                    </span>
                  </div>
                </div>

                {/* Body */}
                {isExpanded && (
                  <div className="border-t border-slate-100 px-4 sm:px-5 py-4 space-y-4">
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-900">
                        Instrucciones
                      </label>
                      <p className="text-[12.5px] text-slate-500 mt-0.5">
                        Instrucciones que el asistente dará al cliente para completar el pago.
                      </p>
                      <textarea
                        value={method.instructions}
                        onChange={(e) => updateManualMethod(method.id, { instructions: e.target.value })}
                        placeholder="Ej: Yape al número 987-654-321 a nombre de Mi Tienda."
                        rows={3}
                        className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 resize-y"
                      />
                    </div>

                    <div>
                      <label className="block text-[13px] font-semibold text-slate-900 mb-1.5">
                        Categoría
                      </label>
                      <CategoryDropdown
                        value={method.category}
                        onChange={(nextCat) => updateManualMethod(method.id, { category: nextCat })}
                      />
                    </div>

                    {/* Adjuntar QR o imagen (opcional) por forma de pago */}
                    {(() => {
                      const methodQrEnabled = Boolean(method.qrAttachmentEnabled);
                      const methodQrImages = Array.isArray(method.qrImages) ? method.qrImages : [];
                      const isMethodUploadingQr = Boolean(uploadingQrByMethod[method.id]);
                      const isMethodDraggingQr = draggingQrMethodId === method.id;
                      const methodDisplayName = method.name.trim();

                      return (
                        <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 px-3.5 py-3 space-y-3">
                          <div className="flex items-center gap-3">
                            <GreenSwitch
                              checked={methodQrEnabled}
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
                            <span className="text-[13px] font-semibold text-slate-900">
                              Adjuntar QR o imagen{' '}
                              <span className="font-normal text-slate-400">(opcional)</span>
                            </span>
                          </div>

                          {methodQrEnabled && (
                            <div className="space-y-3 pt-0.5">
                              <p className="text-[12.5px] text-slate-500">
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
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveMethodQrImage(method.id, imgUrl)}
                                        aria-label="Eliminar imagen"
                                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/75 text-white flex items-center justify-center opacity-95 hover:bg-rose-600 transition-colors cursor-pointer"
                                      >
                                        <IoCloseOutline className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {methodQrImages.length < 5 && (
                                <div
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => qrInputRefs.current[method.id]?.click()}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      qrInputRefs.current[method.id]?.click();
                                    }
                                  }}
                                  onDragOver={(e) => {
                                    e.preventDefault();
                                    setDraggingQrMethodId(method.id);
                                  }}
                                  onDragLeave={() => {
                                    if (draggingQrMethodId === method.id) {
                                      setDraggingQrMethodId(null);
                                    }
                                  }}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    setDraggingQrMethodId(null);
                                    void handleMethodQrFiles(method.id, e.dataTransfer.files);
                                  }}
                                  className={`rounded-xl border border-dashed px-4 py-5 flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${
                                    isMethodDraggingQr
                                      ? 'border-[#164e43] bg-[#ecfdf5]/50'
                                      : 'border-slate-300 hover:border-[#164e43]/60 bg-white hover:bg-slate-50/70'
                                  }`}
                                >
                                  {isMethodUploadingQr ? (
                                    <span className="w-6 h-6 border-2 border-slate-200 border-t-[#164e43] rounded-full animate-spin" />
                                  ) : (
                                    <UploadTrayIcon className="w-6 h-6 text-slate-400" />
                                  )}
                                  <p className="mt-2 text-[13px] font-medium text-slate-600">
                                    {isMethodUploadingQr
                                      ? 'Subiendo imágenes...'
                                      : 'Sube tus imágenes de referencia'}
                                  </p>
                                  <p className="mt-0.5 text-[12px] text-slate-400">
                                    PNG o JPG, hasta 5 archivos de 5MB
                                  </p>
                                  <input
                                    ref={(el) => {
                                      qrInputRefs.current[method.id] = el;
                                    }}
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    multiple
                                    className="hidden"
                                    onChange={(e) => {
                                      void handleMethodQrFiles(method.id, e.target.files);
                                      e.target.value = '';
                                    }}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-4">
                      <button
                        type="button"
                        onClick={() => updateManualMethod(method.id, { isActive: !method.isActive })}
                        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                      >
                        {method.isActive ? (
                          <>
                            <PauseBarsIcon className="w-4 h-4" />
                            <span>Pausar</span>
                          </>
                        ) : (
                          <>
                            <PlayResumeIcon className="w-4 h-4 text-[#164e43]" />
                            <span className="text-[#164e43]">Activar</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => removeManualMethod(method.id)}
                        aria-label={`Eliminar ${method.name || 'forma de pago'}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Fila Agregar forma de pago + Presets rápidos */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => handleAddManualMethod()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer"
          >
            <PlusCircleIcon className="w-4 h-4 text-slate-600 shrink-0" />
            <span>Agregar forma de pago</span>
          </button>

          {availablePresets.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => handleAddManualMethod(preset)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-[#bbf7d0] hover:text-[#164e43] text-[13px] font-medium text-slate-800 transition-colors cursor-pointer"
            >
              {preset.name}
            </button>
          ))}
        </div>

        {/* Card Validación de comprobantes */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <h3 className="text-[14.5px] font-bold text-slate-900">
              Validación de comprobantes
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-semibold">
              Nuevo
            </span>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-slate-900">
                Avisarme de comprobantes
              </p>
              <p className="text-[12.5px] text-slate-500 mt-0.5">
                En la app y en Pagos por validar.
              </p>
            </div>
            <GreenSwitch
              checked={config.notifyNewReceipts}
              onChange={(next) =>
                updateConfig((prev) => ({ ...prev, notifyNewReceipts: next }))
              }
              ariaLabel="Avisarme de comprobantes"
            />
          </div>

          <div className="border-t border-slate-100" />

          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-slate-900">
                Avisar rechazo al comprador
              </p>
              <p className="text-[12.5px] text-slate-500 mt-0.5">
                Recibe el motivo por WhatsApp.
              </p>
            </div>
            <GreenSwitch
              checked={config.notifyBuyerRejection}
              onChange={(next) =>
                updateConfig((prev) => ({ ...prev, notifyBuyerRejection: next }))
              }
              ariaLabel="Avisar rechazo al comprador"
            />
          </div>
        </div>
      </section>

      {/* ======================================================
          MODAL: CARRITO Y PAGO (Cuándo se cobra)
          ====================================================== */}
      {timingModalOpen && (
        <div
          className="fixed inset-0 z-[160] bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setTimingModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[17px] font-bold text-slate-900">Carrito y pago</h3>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  Elige en qué momento se solicita el pago al comprador.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTimingModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {PAYMENT_TIMING_OPTIONS.map((opt) => {
                const selected = (config.paymentTiming || 'al_confirmar') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      updateConfig((prev) => ({ ...prev, paymentTiming: opt.id }));
                      setTimingModalOpen(false);
                    }}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                      selected
                        ? 'border-[#164e43] bg-[#f0fdf4]/70'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        selected ? 'border-[#164e43]' : 'border-slate-300'
                      }`}
                    >
                      {selected && <span className="w-2 h-2 rounded-full bg-[#164e43]" />}
                    </span>
                    <div>
                      <p className="text-[13.5px] font-semibold text-slate-900">{opt.title}</p>
                      <p className="text-[12px] text-slate-500 mt-0.5 leading-snug">{opt.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================
          MODAL: ADMINISTRAR CUENTA MERCADO PAGO (SOLO LECTURA + DESCONECTAR)
          ====================================================== */}
      {mpManageModalOpen && config.mercadoPagoConnected && (
        <div
          className="fixed inset-0 z-[160] bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => {
            if (!mpDisconnecting) setMpManageModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <MercadoPagoLogo className="w-10 h-10 shrink-0" />
                <div>
                  <h3 className="text-[17px] font-bold text-slate-900">
                    Cuenta de Mercado Pago
                  </h3>
                  <p className="text-[12.5px] text-slate-500 mt-0.5">
                    Conexión verificada mediante OAuth de Mercado Pago Perú.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={mpDisconnecting}
                onClick={() => setMpManageModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Cuenta vinculada</span>
                <span className="font-semibold text-slate-900 truncate">
                  {config.mercadoPagoAccountLabel || 'Mercado Pago'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">País / Moneda</span>
                <span className="font-medium text-slate-800">Perú (PEN)</span>
              </div>
              {formattedConnectedDate && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Conectada el</span>
                  <span className="font-medium text-slate-800">{formattedConnectedDate}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={mpDisconnecting}
                onClick={() => void handleDisconnectMp()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-60 text-[13px] font-semibold cursor-pointer"
              >
                {mpDisconnecting && (
                  <span className="w-3.5 h-3.5 border-2 border-rose-200 border-t-rose-600 rounded-full animate-spin" />
                )}
                <span>{mpDisconnecting ? 'Desconectando...' : 'Desconectar'}</span>
              </button>

              <button
                type="button"
                disabled={mpDisconnecting}
                onClick={() => setMpManageModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[13px] font-semibold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
