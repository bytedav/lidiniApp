import React, { useRef, useState } from 'react';
import { AnchoredPopover } from '../../components/AnchoredPopover';
import { notifyAction } from '../../components/ActionToast';
import {
  IoCheckmarkCircleOutline,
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
  ConfiguracionSubTab,
  ManualPaymentCategory,
  ManualPaymentMethod,
  OnlinePaymentTiming,
  PaymentPageConfig,
  StoreSettings,
} from '../../types';
import { SaveSyncStatus, SellerPageHeader } from './SellerPageHeader';

interface MetodosDePagoViewProps {
  config: PaymentPageConfig;
  setConfig: React.Dispatch<React.SetStateAction<PaymentPageConfig>>;
  lastPublishedAt?: string;
  saveStatus: SaveSyncStatus;
  hasPendingChanges: boolean;
  onPublish: () => void | Promise<void>;
  settings: StoreSettings;
  productsCount?: number;
  onNavigateSubTab?: (tab: ConfiguracionSubTab) => void;
  markDirty: () => void;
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
}> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
      checked ? 'bg-[#164e43]' : 'bg-slate-200 hover:bg-slate-300/80'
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

const MercadoPagoLogo: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
    <circle cx="20" cy="20" r="19" fill="#009EE3" />
    <ellipse cx="20" cy="20" rx="13.5" ry="9" fill="#FFFFFF" />
    <path
      d="M11.2 19.6c1.5-2.1 4-2.4 5.9-.9l1.8 1.4c.6.5 1.6.5 2.2 0l1.8-1.4c1.9-1.5 4.4-1.2 5.9.9.7 1 .4 2.3-.7 2.9l-2.6 1.5c-1.1.6-2.4.5-3.4-.3l-1.3-1c-.5-.4-1.1-.4-1.6 0l-1.3 1c-1 .8-2.3.9-3.4.3l-2.6-1.5c-1.1-.6-1.4-1.9-.7-2.9Z"
      fill="#009EE3"
    />
  </svg>
);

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

const readFileAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });

export const MetodosDePagoView: React.FC<MetodosDePagoViewProps> = ({
  config,
  setConfig,
  lastPublishedAt,
  saveStatus,
  hasPendingChanges,
  onPublish,
  settings,
  productsCount = 0,
  onNavigateSubTab,
  markDirty,
}) => {
  const [mpDetailsOpen, setMpDetailsOpen] = useState(false);
  const [mpConnecting, setMpConnecting] = useState(false);
  const [mpModalOpen, setMpModalOpen] = useState(false);
  const [mpAccountInput, setMpAccountInput] = useState(config.mercadoPagoAccountLabel || '');
  const [timingModalOpen, setTimingModalOpen] = useState(false);

  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isUploadingQr, setIsUploadingQr] = useState(false);
  const qrInputRef = useRef<HTMLInputElement>(null);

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

  const handleStartMpConnect = () => {
    setMpConnecting(true);
    window.setTimeout(() => {
      setMpConnecting(false);
      setMpAccountInput(config.mercadoPagoAccountLabel || settings.email || settings.businessName || '');
      setMpModalOpen(true);
    }, 650);
  };

  const handleConfirmMpConnect = (e: React.FormEvent) => {
    e.preventDefault();
    const label = mpAccountInput.trim() || settings.businessName || 'Cuenta Mercado Pago';
    updateConfig((prev) => ({
      ...prev,
      mercadoPagoConnected: true,
      mercadoPagoAccountLabel: label,
      mercadoPagoConnectedAt: new Date().toISOString(),
      onlinePaymentEnabled: true,
    }));
    setMpModalOpen(false);
    notifyAction('Mercado Pago conectado correctamente', 'success');
  };

  const handleDisconnectMp = () => {
    updateConfig((prev) => ({
      ...prev,
      mercadoPagoConnected: false,
      mercadoPagoAccountLabel: '',
      mercadoPagoConnectedAt: null,
      onlinePaymentEnabled: false,
    }));
    setMpModalOpen(false);
    notifyAction('Se desconectó tu cuenta de Mercado Pago', 'info');
  };

  const handleAddManualMethod = (preset?: { name: string; category: ManualPaymentCategory }) => {
    const newId = `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newMethod: ManualPaymentMethod = {
      id: newId,
      name: preset ? preset.name : '',
      instructions: '',
      category: preset ? preset.category : 'Otro',
      isActive: true,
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
      manualMethods: prev.manualMethods.filter((m) => m.id !== id),
    }));
    setExpandedIds((prev) => prev.filter((item) => item !== id));
    if (editingNameId === id) setEditingNameId(null);
  };

  const handleQrFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const currentCount = config.qrImages.length;
    const remainingSlots = Math.max(0, 5 - currentCount);
    if (remainingSlots <= 0) {
      notifyAction('Puedes adjuntar hasta 5 imágenes como máximo.', 'error');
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

    setIsUploadingQr(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of validFiles) {
        const res = await uploadImageToR2(file, 'design');
        if (res.success && res.url) {
          uploadedUrls.push(res.url);
        } else {
          const dataUrl = await readFileAsDataUrl(file);
          if (dataUrl) uploadedUrls.push(dataUrl);
        }
      }
      if (uploadedUrls.length > 0) {
        updateConfig((prev) => ({
          ...prev,
          qrImages: [...prev.qrImages, ...uploadedUrls].slice(0, 5),
        }));
      }
    } finally {
      setIsUploadingQr(false);
    }
  };

  const handleRemoveQrImage = (url: string) => {
    updateConfig((prev) => ({
      ...prev,
      qrImages: prev.qrImages.filter((item) => item !== url),
    }));
    if (url.startsWith('http')) {
      void deleteImageFromR2(url);
    }
  };

  const existingMethodNames = new Set(
    config.manualMethods.map((m) => m.name.trim().toLowerCase()).filter(Boolean)
  );
  const availablePresets = QUICK_METHOD_PRESETS.filter(
    (p) => !existingMethodNames.has(p.name.toLowerCase())
  );

  return (
    <div className="max-w-[920px] space-y-7 animate-fade-in">
      <SellerPageHeader
        title="Métodos de pago"
        subtitle="Configura cómo cobra tu vendedor y qué instrucciones comparte con el cliente."
        saveStatus={saveStatus}
        lastPublishedAt={lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={onPublish}
        settings={{ ...settings, paymentConfig: config }}
        productsCount={productsCount}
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

          <div className="p-4 sm:p-5">
            <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
              {mpConnecting ? (
                <div className="min-h-[82px] px-4 py-6 flex items-center justify-center gap-2.5 text-[13.5px] font-medium text-slate-700">
                  <span className="w-4 h-4 border-2 border-slate-200 border-t-slate-600 rounded-full animate-spin" />
                  <span>Procesando conexión...</span>
                </div>
              ) : (
                <>
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <MercadoPagoLogo className="w-10 h-10 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-bold tracking-tight text-slate-900">
                            MERCADO PAGO
                          </span>
                          {config.mercadoPagoConnected && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#15803d] border border-[#bbf7d0]/70 text-[11px] font-semibold">
                              <IoCheckmarkCircleOutline className="w-3 h-3" />
                              Conectado
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] text-slate-500 mt-0.5 leading-snug">
                          {config.mercadoPagoConnected
                            ? `Cuenta vinculada: ${config.mercadoPagoAccountLabel || 'Mercado Pago'}. Los links de pago se generan automáticamente.`
                            : 'Tu vendedor genera links de pago para tarjeta automáticamente.'}
                        </p>
                      </div>
                    </div>

                    {config.mercadoPagoConnected ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMpAccountInput(config.mercadoPagoAccountLabel || '');
                          setMpModalOpen(true);
                        }}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-700 transition-colors cursor-pointer shrink-0"
                      >
                        <span>Administrar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartMpConnect}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold transition-colors cursor-pointer shrink-0 shadow-2xs"
                      >
                        <IoLinkOutline className="w-4 h-4 shrink-0" />
                        <span>Conectar</span>
                      </button>
                    )}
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
                        <p>• Genera enlaces de pago únicos por pedido con tarjetas de crédito, débito y saldo Mercado Pago.</p>
                        <p>• Confirmación automática del estado del pago sin necesidad de revisar capturas manualmente.</p>
                        <p>• Los fondos ingresan directo a tu cuenta vinculada de Mercado Pago según sus comisiones vigentes.</p>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Toggle Pago en línea */}
        <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 flex items-center gap-3.5">
          <GreenSwitch
            checked={config.onlinePaymentEnabled}
            onChange={(next) => {
              updateConfig((prev) => ({ ...prev, onlinePaymentEnabled: next }));
            }}
            ariaLabel="Activar Pago en línea"
          />
          <div className="min-w-0">
            <p className="text-[13.5px] font-semibold text-slate-900">Pago en línea</p>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              {config.mercadoPagoConnected ? (
                <>
                  Conectado con {config.mercadoPagoAccountLabel || 'Mercado Pago'} ·{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMpAccountInput(config.mercadoPagoAccountLabel || '');
                      setMpModalOpen(true);
                    }}
                    className="underline decoration-[#164e43]/60 text-[#164e43] hover:text-[#123e35] font-medium cursor-pointer"
                  >
                    Configurar cuenta
                  </button>
                </>
              ) : (
                <>
                  Cuenta sin conexión ·{' '}
                  <button
                    type="button"
                    onClick={handleStartMpConnect}
                    className="underline decoration-[#164e43]/60 text-[#164e43] hover:text-[#123e35] font-medium cursor-pointer"
                  >
                    Conectar cuenta
                  </button>
                </>
              )}
            </p>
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

        {/* Card Adjuntar QR o imagen (opcional) */}
        <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 space-y-3">
          <div className="flex items-center gap-3">
            <GreenSwitch
              checked={config.qrAttachmentEnabled}
              onChange={(next) =>
                updateConfig((prev) => ({ ...prev, qrAttachmentEnabled: next }))
              }
              ariaLabel="Adjuntar QR o imagen"
            />
            <span className="text-[13.5px] font-semibold text-slate-900">
              Adjuntar QR o imagen{' '}
              <span className="font-normal text-slate-400">(opcional)</span>
            </span>
          </div>

          {config.qrAttachmentEnabled && (
            <div className="space-y-3 pt-0.5">
              <p className="text-[12.5px] text-slate-500">
                Sube fotos de tu QR, número de cuenta o cualquier dato útil para tu vendedor.
              </p>

              {config.qrImages.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {config.qrImages.map((imgUrl, idx) => (
                    <div
                      key={`${imgUrl.slice(0, 32)}-${idx}`}
                      className="relative group aspect-square rounded-xl border border-slate-200 bg-slate-50 overflow-hidden"
                    >
                      <img
                        src={imgUrl}
                        alt={`QR o referencia ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveQrImage(imgUrl)}
                        aria-label="Eliminar imagen"
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/75 text-white flex items-center justify-center opacity-95 hover:bg-rose-600 transition-colors cursor-pointer"
                      >
                        <IoCloseOutline className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {config.qrImages.length < 5 && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => qrInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      qrInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFiles(true);
                  }}
                  onDragLeave={() => setIsDraggingFiles(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFiles(false);
                    void handleQrFiles(e.dataTransfer.files);
                  }}
                  className={`rounded-xl border border-dashed px-4 py-6 flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${
                    isDraggingFiles
                      ? 'border-[#164e43] bg-[#ecfdf5]/50'
                      : 'border-slate-300 hover:border-[#164e43]/60 bg-slate-50/30 hover:bg-slate-50/70'
                  }`}
                >
                  {isUploadingQr ? (
                    <span className="w-6 h-6 border-2 border-slate-200 border-t-[#164e43] rounded-full animate-spin" />
                  ) : (
                    <UploadTrayIcon className="w-6 h-6 text-slate-400" />
                  )}
                  <p className="mt-2 text-[13.5px] font-medium text-slate-600">
                    {isUploadingQr ? 'Subiendo imágenes...' : 'Sube tus imágenes de referencia'}
                  </p>
                  <p className="mt-0.5 text-[12px] text-slate-400">
                    PNG o JPG, hasta 5 archivos de 5MB
                  </p>
                  <input
                    ref={qrInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handleQrFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>
              )}
            </div>
          )}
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
          MODAL: CONECTAR MERCADO PAGO
          ====================================================== */}
      {mpModalOpen && (
        <div
          className="fixed inset-0 z-[160] bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setMpModalOpen(false)}
        >
          <form
            onSubmit={handleConfirmMpConnect}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <MercadoPagoLogo className="w-9 h-9 shrink-0" />
                <div>
                  <h3 className="text-[17px] font-bold text-slate-900">
                    {config.mercadoPagoConnected ? 'Cuenta de Mercado Pago' : 'Conectar Mercado Pago'}
                  </h3>
                  <p className="text-[12.5px] text-slate-500 mt-0.5">
                    Genera links de pago con tarjeta automáticamente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMpModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
                Correo o alias de tu cuenta Mercado Pago
              </label>
              <input
                type="text"
                value={mpAccountInput}
                onChange={(e) => setMpAccountInput(e.target.value)}
                placeholder="Ej: pagos@mitienda.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {config.mercadoPagoConnected ? (
                <button
                  type="button"
                  onClick={handleDisconnectMp}
                  className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-[13px] font-semibold cursor-pointer"
                >
                  Desconectar
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMpModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-[13px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
                >
                  {config.mercadoPagoConnected ? 'Guardar cuenta' : 'Confirmar conexión'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
