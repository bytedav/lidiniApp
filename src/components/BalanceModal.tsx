import React, { useState, useEffect } from 'react';
import {
  IoWalletOutline, 
  IoQrCodeOutline, 
  IoArrowUpCircleOutline, 
  IoArrowDownCircleOutline, 
  IoCheckmarkCircle, 
  IoTimeOutline, 
  IoCopyOutline, 
  IoCheckmarkOutline, 
  IoTrashOutline, 
  IoShieldCheckmarkOutline, 
  IoCloseCircleOutline,
  IoCloseOutline
} from './Icons';
import { BalanceTransaction } from '../types';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { fetchSaasConfig, SaasConfig } from '../services/saasPublicService';
import { useLiveSync } from '../hooks/useLiveSync';
import { isStoreRealtimeConnected } from '../services/chatbotService';
import { isPrivateMediaUrl, usePrivateMediaStatus, usePrivateMediaUrl } from '../utils/privateMedia';
import { formatPriceNumber } from '../utils/formatMoney';
import { Skeleton } from './Skeleton';
import { Sheet, SheetContent, SheetTitle } from './ui/sheet';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Empty, EmptyHeader, EmptyTitle } from './ui/empty';
import { FileUpload } from './ui/file-upload';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { useInvalidatePlatformQueries, useSaasConfigQuery } from '../hooks/usePlatformQueries';
import { resolveStorePermissions } from '../utils/rolePermissions';

interface BalanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  balance: number;
  transactions: BalanceTransaction[];
  onAddTransaction: (
    tx: BalanceTransaction
  ) => void | Promise<{ success: boolean; error?: string } | void>;
  onAddBalance: (amount: number) => void;
}

interface RechargeTier {
  amount: number;
  bonus: number;
  total: number;
  label: string;
  isPopular?: boolean;
}

const DEFAULT_TIERS: RechargeTier[] = [
  {
    amount: 20,
    bonus: 0,
    total: 20,
    label: 'Básico',
    isPopular: false,
  },
  {
    amount: 50,
    bonus: 3,
    total: 53,
    label: 'Popular',
    isPopular: true,
  },
  {
    amount: 100,
    bonus: 10,
    total: 110,
    label: 'Mejor Bono (+10%)',
    isPopular: false,
  },
];

export const BalanceModal: React.FC<BalanceModalProps> = ({
  isOpen,
  onClose,
  balance,
  transactions,
  onAddTransaction,
}) => {
  const perms = resolveStorePermissions();
  const canManageBilling = perms.canManageBilling;
  const [activeTab, setActiveTab] = useState<'resumen' | 'recargar'>('resumen');
  const [rechargeMethod, setRechargeMethod] = useState<'yape' | 'transferencia'>('yape');
  const { data: queriedSaasConfig, isLoading: isQueryLoadingConfig } = useSaasConfigQuery(isOpen);
  const { invalidateSaasConfig } = useInvalidatePlatformQueries();
  const [saasConfig, setSaasConfig] = useState<SaasConfig | null>(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);
  const [sseConnected, setSseConnected] = useState(() => isStoreRealtimeConnected());

  // Selection: '20' | '50' | '100' | 'otro'
  const [selectedTierAmount, setSelectedTierAmount] = useState<number | 'otro'>(50);
  const [customAmount, setCustomAmount] = useState<string>('50');
  const [operationCode, setOperationCode] = useState<string>('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<{ url: string; name: string } | null>(null);
  const resolvedReceiptPreview = usePrivateMediaUrl(receiptPreview);
  const { url: resolvedViewingReceiptUrl, status: viewingReceiptStatus } = usePrivateMediaStatus(
    viewingReceipt?.url
  );

  const applyModalConfigSelection = (cfg: SaasConfig, isInitial: boolean) => {
    setSaasConfig(cfg);
    if (isInitial) {
      if (cfg.yapeEnabled === false && cfg.transferEnabled !== false) {
        setRechargeMethod('transferencia');
      } else if (cfg.transferEnabled === false && cfg.yapeEnabled !== false) {
        setRechargeMethod('yape');
      }
      if (Array.isArray(cfg.rechargeTiers) && cfg.rechargeTiers.length > 0) {
        const popular = cfg.rechargeTiers.find((t) => t.isPopular) || cfg.rechargeTiers[0];
        setSelectedTierAmount(popular.amount);
        setCustomAmount(String(popular.amount));
      }
    } else {
      setRechargeMethod((prev) => {
        if (prev === 'yape' && cfg.yapeEnabled === false && cfg.transferEnabled !== false) {
          return 'transferencia';
        }
        if (prev === 'transferencia' && cfg.transferEnabled === false && cfg.yapeEnabled !== false) {
          return 'yape';
        }
        return prev;
      });
    }
  };

  useEffect(() => {
    if (queriedSaasConfig) {
      applyModalConfigSelection(queriedSaasConfig, !saasConfig);
      setIsLoadingConfig(false);
    } else if (isOpen && isQueryLoadingConfig && !saasConfig) {
      setIsLoadingConfig(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queriedSaasConfig, isOpen, isQueryLoadingConfig]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setSseConnected(isStoreRealtimeConnected());
    const onSseStatus = (ev: Event) => {
      const detail = (ev as CustomEvent<{ connected?: boolean }>)?.detail;
      if (typeof detail?.connected === 'boolean') {
        setSseConnected(detail.connected);
      }
    };
    window.addEventListener('lidini:sse-status', onSseStatus);
    return () => window.removeEventListener('lidini:sse-status', onSseStatus);
  }, []);

  const syncModalConfig = async (initial = false, forceFresh = false) => {
    if (initial && !saasConfig && !queriedSaasConfig && isQueryLoadingConfig) setIsLoadingConfig(true);
    try {
      const cfg = await fetchSaasConfig(forceFresh);
      if (!cfg) return;
      applyModalConfigSelection(cfg, initial);
      if (forceFresh) void invalidateSaasConfig();
    } finally {
      if (initial) setIsLoadingConfig(false);
    }
  };

  useLiveSync({
    enabled: isOpen,
    channelName: 'balance-modal-saas-config',
    tables: [],
    onSync: () => syncModalConfig(false, true),
    syncOnMount: false,
    paused: sseConnected,
    pollMs: 30000,
    safetyPollMs: 120000,
  });

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const onPlatformInvalidate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string }>)?.detail;
      if (detail?.scope === 'saas_config') {
        void syncModalConfig(false, true);
      }
    };
    window.addEventListener('lidini:platform-invalidate', onPlatformInvalidate);
    return () => window.removeEventListener('lidini:platform-invalidate', onPlatformInvalidate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const activeTiers: RechargeTier[] =
    saasConfig?.rechargeTiers && saasConfig.rechargeTiers.length > 0
      ? saasConfig.rechargeTiers.map((t) => ({
          amount: Number(t.amount) || 0,
          bonus: Number(t.bonus) || 0,
          total: +(Number(t.amount || 0) + Number(t.bonus || 0)).toFixed(2),
          label: t.label || `S/ ${formatPriceNumber(t.amount, { trimZeroDecimals: true })}`,
          isPopular: Boolean(t.isPopular),
        }))
      : DEFAULT_TIERS;

  const yapePhone = String(saasConfig?.yapePhone || '').trim();
  const yapeHolderName = String(saasConfig?.yapeHolderName || '').trim();
  const bankAccountNumber = String(saasConfig?.bankAccountNumber || '').trim();
  const bankAccountTitle = String(saasConfig?.bankAccountTitle || saasConfig?.bankName || '').trim();
  const bankCurrencyLabel = saasConfig?.bankCurrencyLabel || 'Soles';
  const bankCci = String(saasConfig?.bankCci || '').trim();
  const yapeEnabled = Boolean(saasConfig?.yapeEnabled && yapePhone);
  const transferEnabled = Boolean(saasConfig?.transferEnabled && bankAccountNumber);
  const customTier50Bonus = saasConfig?.customTier50Bonus ?? 3;
  const customTier100Pct = saasConfig?.customTier100Pct ?? 10;

  // Compute amounts based on selection
  let baseAmount = 0;
  let bonusAmount = 0;

  if (selectedTierAmount === 'otro') {
    baseAmount = Math.max(0, parseFloat(customAmount) || 0);
    if (baseAmount >= 100) {
      bonusAmount = +(baseAmount * (customTier100Pct / 100)).toFixed(2);
    } else if (baseAmount >= 50) {
      bonusAmount = Number(customTier50Bonus) || 0;
    } else {
      bonusAmount = 0;
    }
  } else {
    const tier = activeTiers.find((t) => t.amount === selectedTierAmount) || activeTiers[0];
    baseAmount = tier.amount;
    bonusAmount = tier.bonus;
  }

  const totalCredit = +(baseAmount + bonusAmount).toFixed(2);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedText(label);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const uploadReceiptFile = async (file: File) => {
    setReceiptFile(file);
    setIsUploadingReceipt(true);
    try {
      const res = await uploadImageToR2(file, 'receipts', receiptPreview || undefined);
      if (res?.url) {
        setReceiptPreview(res.url);
      }
    } catch (err) {
      console.error('Error subiendo comprobante a R2:', err);
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const handleRemoveFile = () => {
    if (receiptPreview) {
      deleteImageFromR2(receiptPreview);
    }
    setReceiptFile(null);
    setReceiptPreview(null);
  };

  const handleSelectTier = (amount: number | 'otro') => {
    setSelectedTierAmount(amount);
    if (amount !== 'otro') {
      setCustomAmount(amount.toString());
    }
  };

  const handleSubmitRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageBilling) {
      setErrorMessage('Solo administradores o propietarios pueden registrar recargas.');
      return;
    }
    setErrorMessage(null);

    if (!yapeEnabled && !transferEnabled) {
      setErrorMessage('No hay medios de pago activos en este momento.');
      return;
    }

    if (baseAmount <= 0) {
      setErrorMessage('Por favor ingresa un monto válido a recargar.');
      return;
    }

    if (!operationCode.trim()) {
      setErrorMessage('Debes indicar el número o código de operación de tu pago.');
      return;
    }

    setIsSubmitting(true);

    const now = new Date();
    const dateFormatted = now.toLocaleDateString('es-PE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }) + `, ${now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`;

    const newTx: BalanceTransaction = {
      id: `tx-${Date.now()}`,
      type: rechargeMethod === 'yape' ? 'recarga_yape' : 'recarga_transferencia',
      title: rechargeMethod === 'yape' ? 'Recarga por Yape / Plin' : 'Recarga por Transferencia Bancaria',
      amount: baseAmount,
      bonusAmount: bonusAmount > 0 ? bonusAmount : undefined,
      totalCredit: totalCredit,
      date: dateFormatted,
      status: 'pendiente_verificacion', // Queda en estado pendiente de evaluación
      operationCode: operationCode.trim(),
      receiptName: receiptFile ? receiptFile.name : (rechargeMethod === 'yape' ? 'voucher_yape.jpg' : 'comprobante_bcp.pdf'),
      receiptUrl: receiptPreview || undefined,
    };

    try {
      const txRes = await Promise.resolve(onAddTransaction(newTx));
      if (txRes && typeof txRes === 'object' && 'success' in txRes && txRes.success === false) {
        setErrorMessage(txRes.error || 'No se pudo registrar tu solicitud de recarga.');
        return;
      }

      setSuccessMessage(
        `¡Solicitud de recarga registrada! Tu pago está pendiente de evaluación (N° Op: ${operationCode.trim()}). Nuestro equipo lo validará a la brevedad y tu saldo de S/ ${formatPriceNumber(totalCredit)} se acreditará automáticamente.`
      );
      setOperationCode('');
      setReceiptFile(null);
      setReceiptPreview(null);
      setActiveTab('resumen');
    } catch (err: any) {
      setErrorMessage(err?.message || 'No se pudo registrar tu solicitud de recarga.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCloseModal = () => {
    if (receiptPreview) {
      deleteImageFromR2(receiptPreview);
      setReceiptFile(null);
      setReceiptPreview(null);
    }
    onClose();
  };

  return (
    <>
      <Sheet
        open={isOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) handleCloseModal();
        }}
      >
        <SheetContent
          side="right"
          className="w-full sm:w-[31.25rem] sm:max-w-[33.75rem] md:w-[33.75rem] p-0 flex flex-col z-[141]"
        >
          {/* Header */}
          <div className="p-4 pb-3 pr-14 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100 shadow-2xs">
                <IoWalletOutline className="w-4.5 h-4.5" />
              </div>
              <div>
                <SheetTitle className="text-base font-bold text-slate-900 leading-tight">
                  Mi Saldo y Recargas
                </SheetTitle>
              </div>
            </div>
          </div>

          {/* Radix Tab switch */}
          {canManageBilling && (
            <div className="px-4 pt-2.5 pb-1.5 shrink-0 bg-white">
              <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'resumen' | 'recargar')}>
                <TabsList className="w-full grid grid-cols-2 h-auto p-1">
                  <TabsTrigger value="resumen" className="min-h-10 md:min-h-8 py-2 md:py-1.5 text-sm md:text-xs font-bold">
                    Mi Saldo
                  </TabsTrigger>
                  <TabsTrigger
                    value="recargar"
                    className="min-h-10 md:min-h-8 py-2 md:py-1.5 text-sm md:text-xs font-bold data-[state=active]:bg-[#1b4d3e] data-[state=active]:text-white"
                  >
                    + Recargar
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          )}

        {/* Success Alert */}
        {successMessage && (
          <Alert className="mx-4 my-1.5 w-auto p-2.5 bg-emerald-50 border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-start gap-2 animate-fade-in shrink-0 shadow-2xs">
            <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <AlertDescription className="flex-1 text-xs font-semibold text-emerald-900">
              {successMessage}
            </AlertDescription>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setSuccessMessage(null)}
              aria-label="Cerrar aviso"
              className="relative text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100/70 shrink-0 after:content-[''] after:absolute after:-inset-2 md:after:hidden"
            >
              <IoCloseOutline className="w-4 h-4" />
            </Button>
          </Alert>
        )}

        {/* Error Alert */}
        {errorMessage && (
          <Alert variant="destructive" className="mx-4 my-1.5 w-auto p-2.5 bg-rose-50 border-rose-200 text-rose-900 rounded-xl text-xs font-semibold flex items-center gap-2 shrink-0">
            <IoCloseCircleOutline className="w-4 h-4 text-rose-600 shrink-0" />
            <AlertDescription className="flex-1 text-xs font-semibold text-rose-900">
              {errorMessage}
            </AlertDescription>
          </Alert>
        )}

        {/* Body content scrollable */}
        <div className="flex-1 overflow-y-auto px-4 py-2.5 space-y-3">
          {!canManageBilling ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-center space-y-1.5 mt-2">
              <div className="text-sm font-bold text-slate-900">
                Acceso restringido · Rol Usuario
              </div>
              <p className="text-xs text-slate-600 leading-snug">
                Solo el propietario o un administrador del negocio puede consultar el saldo, historial de pagos o realizar recargas.
              </p>
            </div>
          ) : activeTab === 'resumen' ? (
            <>
              {/* Balance Card */}
              <Card className="p-3.5 sm:p-4 rounded-2xl border-0 bg-gradient-to-br from-[#1b4d3e] via-[#164134] to-[#0f2e25] text-white space-y-2 shadow-md relative overflow-hidden">
                <div className="absolute top-0 right-0 -mr-6 -mt-6 w-28 h-28 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between text-xs text-emerald-200 font-medium">
                  <span>Saldo disponible en tu cuenta</span>
                  <Badge variant="outline" className="bg-emerald-500/20 text-emerald-200 border-emerald-400/20 px-2 py-0.5 text-xs font-semibold flex items-center gap-1">
                    <IoShieldCheckmarkOutline className="w-3.5 h-3.5" />
                    Activo
                  </Badge>
                </div>
                <div className="text-2xl sm:text-3xl font-bold tabular-nums tracking-tight">
                  S/ {formatPriceNumber(balance)}
                </div>
              </Card>

              {/* Transactions History */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Historial de Movimientos
                  </h4>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {transactions.length} registros
                  </span>
                </div>

                {transactions.length === 0 ? (
                  <Empty className="py-8 p-4 border border-dashed border-slate-200 rounded-xl gap-2">
                    <EmptyHeader>
                      <EmptyTitle className="text-xs font-medium text-slate-400">
                        No tienes movimientos anteriores registrados.
                      </EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <div className="space-y-1.5">
                    {transactions.map((tx) => {
                      const isPositive = tx.amount > 0;
                      const isApproved = tx.status === 'completado';
                      const isRejected = tx.status === 'rechazado';
                      const isPending = tx.status === 'pendiente_verificacion';

                      return (
                        <Card
                          key={tx.id}
                          className="flex items-center justify-between p-2.5 bg-white border-slate-200/90 rounded-xl hover:border-slate-300 transition-colors text-xs shadow-none"
                        >
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isRejected 
                                  ? 'bg-rose-50 text-rose-600'
                                  : isPending
                                    ? 'bg-amber-50 text-amber-600'
                                    : isPositive
                                      ? 'bg-emerald-50 text-emerald-600'
                                      : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {isRejected ? (
                                <IoCloseCircleOutline className="w-4 h-4" />
                              ) : isPending ? (
                                <IoTimeOutline className="w-4 h-4" />
                              ) : isPositive ? (
                                <IoArrowUpCircleOutline className="w-4 h-4" />
                              ) : (
                                <IoArrowDownCircleOutline className="w-4 h-4" />
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                                <span>{tx.title}</span>
                                {isApproved && (
                                  <Badge variant="outline" className="text-xs text-emerald-700 bg-emerald-50 border-emerald-200/60 px-1.5 py-0 font-semibold">
                                    Acreditado
                                  </Badge>
                                )}
                                {isPending && (
                                  <Badge variant="outline" className="text-xs text-amber-800 bg-amber-100 border-amber-200/80 px-1.5 py-0 font-semibold">
                                    En evaluación
                                  </Badge>
                                )}
                                {isRejected && (
                                  <Badge variant="outline" className="text-xs text-rose-700 bg-rose-50 border-rose-200/60 px-1.5 py-0 font-semibold">
                                    No procesado
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right space-y-0.5 tabular-nums">
                            <div
                              className={`font-bold text-sm ${
                                isRejected
                                  ? 'text-slate-400 line-through'
                                  : isPositive
                                    ? 'text-emerald-700'
                                    : 'text-slate-800'
                              }`}
                            >
                              {isPositive 
                                ? `+ S/ ${formatPriceNumber(tx.totalCredit ?? tx.amount)}` 
                                : `- S/ ${formatPriceNumber(Math.abs(tx.amount))}`}
                            </div>
                            {tx.bonusAmount && tx.bonusAmount > 0 && !isRejected && (
                              <div className="text-xs text-emerald-600 font-semibold">
                                Bono +S/ {formatPriceNumber(tx.bonusAmount)}
                              </div>
                            )}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : isLoadingConfig ? (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Skeleton className="w-36 h-3.5 rounded" />
                <div className="grid grid-cols-2 gap-2">
                  <Skeleton className="h-14 rounded-xl" />
                  <Skeleton className="h-14 rounded-xl" />
                </div>
              </div>
              <div className="space-y-2">
                <Skeleton className="w-40 h-3.5 rounded" />
                <div className="grid grid-cols-3 gap-2">
                  <Skeleton className="h-12 rounded-xl" />
                  <Skeleton className="h-12 rounded-xl" />
                  <Skeleton className="h-12 rounded-xl" />
                </div>
              </div>
              <Skeleton className="w-full h-24 rounded-xl" />
            </div>
          ) : !yapeEnabled && !transferEnabled ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-1.5">
              <div className="text-sm font-bold text-slate-800">
                No hay medios de pago habilitados por el momento
              </div>
              <p className="text-xs text-slate-500">
                El administrador aún no ha activado métodos de pago para recargas. Intenta nuevamente más tarde o comunícate con soporte.
              </p>
            </div>
          ) : (
            /* RECHARGE FORM */
            <form onSubmit={handleSubmitRecharge} className="space-y-3">
              {/* Payment Method Selector */}
              <div>
                <Label className="block text-xs font-bold text-slate-800 mb-1.5">
                  1. Elige el medio de pago
                </Label>
                <div className={`grid gap-2 ${yapeEnabled && transferEnabled ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {yapeEnabled && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setRechargeMethod('yape')}
                      className={`h-auto p-2.5 rounded-xl justify-start text-left flex items-center gap-2 ${
                        rechargeMethod === 'yape'
                          ? 'border-[#1b4d3e] bg-purple-50/50 hover:bg-purple-50/70 text-[#1b4d3e] ring-2 ring-[#1b4d3e]'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                      }`}
                    >
                      <div className="w-7 h-7 rounded-lg bg-purple-100 flex items-center justify-center shrink-0">
                        <IoQrCodeOutline className="w-4 h-4 text-purple-700" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900">YAPE</div>
                      </div>
                    </Button>
                  )}

                  {transferEnabled && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setRechargeMethod('transferencia')}
                      className={`h-auto p-2.5 rounded-xl justify-start text-left flex items-center gap-2 ${
                        rechargeMethod === 'transferencia'
                          ? 'border-[#1b4d3e] bg-blue-50/50 hover:bg-blue-50/70 text-[#1b4d3e] ring-2 ring-[#1b4d3e]'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                      }`}
                    >
                      <div className="w-7 h-7 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                        <IoWalletOutline className="w-4 h-4 text-blue-700" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900">TRANSFERENCIA</div>
                      </div>
                    </Button>
                  )}
                </div>
              </div>

              {/* Bank Account / Yape info box */}
              {rechargeMethod === 'yape' && yapeEnabled ? (
                <div className="p-3 bg-purple-50/80 border border-purple-200 rounded-xl space-y-1.5">
                  <div className="flex items-center gap-3">
                    <div className="hidden sm:flex w-14 h-14 bg-white border border-purple-200 rounded-lg p-1 flex-col items-center justify-center shrink-0 shadow-2xs">
                      <IoQrCodeOutline className="w-9 h-9 text-purple-800" />
                    </div>

                    <div className="space-y-0.5 flex-1">
                      <div className="text-xs text-purple-800">
                        <strong className="text-purple-950">{yapeHolderName}</strong>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm sm:text-base text-purple-950 font-mono tracking-wide">
                          {yapePhone}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => handleCopy(yapePhone.replace(/\s+/g, ''), 'tel')}
                          className="relative size-9 md:size-7 hover:bg-purple-200/60 text-purple-800 after:content-[''] after:absolute after:-inset-1 md:after:hidden"
                          title="Copiar número de teléfono"
                        >
                          {copiedText === 'tel' ? (
                            <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <IoCopyOutline className="w-4 h-4" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : transferEnabled ? (
                <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl space-y-1.5 text-xs text-blue-950">
                  <div className="font-bold text-blue-900 flex items-center justify-between">
                    <span>{bankAccountTitle}</span>
                    <Badge variant="outline" className="text-xs text-blue-700 bg-blue-100 border-blue-200 px-1.5 py-0.5 font-semibold">
                      {bankCurrencyLabel}
                    </Badge>
                  </div>
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-blue-800">Cta Cte:</span>
                      <div className="flex items-center gap-1 font-mono font-bold">
                        <span>{bankAccountNumber}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => handleCopy(bankAccountNumber.replace(/-/g, ''), 'cta')}
                          className="relative size-8 md:size-6 hover:text-blue-700 hover:bg-blue-100/60 after:content-[''] after:absolute after:-inset-1.5 md:after:hidden"
                          title="Copiar cuenta"
                        >
                          {copiedText === 'cta' ? (
                            <IoCheckmarkOutline className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <IoCopyOutline className="w-3.5 h-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>
                    {bankCci && (
                      <div className="flex items-center justify-between">
                        <span className="text-blue-800">CCI Interbancario:</span>
                        <div className="flex items-center gap-1 font-mono font-bold">
                          <span>{bankCci}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => handleCopy(bankCci.replace(/-/g, ''), 'cci')}
                            className="relative size-8 md:size-6 hover:text-blue-700 hover:bg-blue-100/60 after:content-[''] after:absolute after:-inset-1.5 md:after:hidden"
                            title="Copiar CCI"
                          >
                            {copiedText === 'cci' ? (
                              <IoCheckmarkOutline className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <IoCopyOutline className="w-3.5 h-3.5" />
                            )}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              {/* MONTOS FIJOS */}
              <div className="space-y-1.5">
                <div>
                  <Label className="block text-xs font-bold text-slate-800">
                    2. Selecciona el monto a recargar
                  </Label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {activeTiers.map((tier) => {
                    const isSelected = selectedTierAmount === tier.amount;
                    return (
                      <Button
                        key={tier.amount}
                        type="button"
                        variant="outline"
                        onClick={() => handleSelectTier(tier.amount)}
                        className={`h-auto min-h-14 p-2.5 rounded-xl text-center flex flex-col items-center justify-center ${
                          isSelected
                            ? 'border-[#1b4d3e] bg-emerald-50/80 hover:bg-emerald-50 ring-2 ring-[#1b4d3e] shadow-xs'
                            : 'border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/50'
                        }`}
                      >
                        <div className="w-full text-center">
                          <span className="text-xs md:text-[0.6875rem] font-bold text-slate-400 uppercase tracking-wider block truncate">
                            {tier.label}
                          </span>
                          <div className="text-base font-bold tabular-nums text-slate-900 mt-0.5">
                            S/ {formatPriceNumber(tier.amount, { trimZeroDecimals: true })}
                          </div>
                          {tier.bonus > 0 && (
                            <span className="text-xs md:text-[0.6875rem] font-bold tabular-nums text-emerald-700 block mt-0.5">
                              +S/ {formatPriceNumber(tier.bonus)} bono
                            </span>
                          )}
                        </div>
                      </Button>
                    );
                  })}
                </div>

                {/* Option for custom amount */}
                <div className="pt-1">
                  <Button
                    type="button"
                    variant="link"
                    onClick={() => handleSelectTier('otro')}
                    className={`h-auto min-h-10 md:min-h-0 py-1.5 md:py-0 px-0 text-xs underline ${
                      selectedTierAmount === 'otro'
                        ? 'text-[#1b4d3e] font-bold'
                        : 'text-slate-500 hover:text-slate-800 font-semibold'
                    }`}
                  >
                    ¿Deseas recargar otro monto personalizado?
                  </Button>

                  {selectedTierAmount === 'otro' && (
                    <div className="mt-2 relative">
                      <span className="absolute left-3 top-3 md:top-2.5 text-xs font-bold text-slate-500 z-10">S/</span>
                      <Input
                        type="number"
                        step="1"
                        min="5"
                        placeholder="Ingresa el monto (Ej: 150)"
                        value={customAmount}
                        onChange={(e) => setCustomAmount(e.target.value)}
                        className="pl-8 pr-3 h-11 md:h-10 bg-white rounded-xl border-slate-300 focus-visible:border-[#1b4d3e] font-bold text-slate-900"
                        autoFocus
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* NÚMERO DE OPERACIÓN (OBLIGATORIO) */}
              <div>
                <Label className="block text-xs font-bold text-slate-800 mb-1">
                  3. Código de Operación <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    type="text"
                    required
                    placeholder=""
                    value={operationCode}
                    onChange={(e) => setOperationCode(e.target.value)}
                    className="px-3 h-11 md:h-10 bg-white rounded-xl border-slate-300 focus-visible:border-[#1b4d3e] font-mono font-bold text-slate-900"
                  />
                </div>
                <p className="hidden md:block mt-1 text-xs text-slate-500">
                  Indica el número de operación que aparece en tu voucher de Yape o banca móvil.
                </p>
              </div>

              {/* SUBIR COMPROBANTE (OPCIONAL/RECOMENDADO) */}
              <div>
                <Label className="block text-xs font-bold text-slate-800 mb-1">
                  4. Adjuntar comprobante (Opcional)
                </Label>

                {!receiptPreview ? (
                  <FileUpload
                    accept="image/*,.pdf"
                    multiple={false}
                    maxFiles={1}
                    disabled={isUploadingReceipt}
                    title={isUploadingReceipt ? 'Subiendo comprobante...' : 'Arrastra o elige tu comprobante'}
                    browseLabel={isUploadingReceipt ? 'Subiendo...' : 'Seleccionar archivo'}
                    dropLabel="Suelta el comprobante aquí"
                    description="PNG, JPG o PDF · Hasta 10 MB"
                    onFilesAccepted={(files) => {
                      const file = files[0];
                      if (file) void uploadReceiptFile(file);
                    }}
                    className="[&_[data-slot=file-upload-dropzone]]:min-h-40 [&_[data-slot=file-upload-dropzone]]:py-5"
                  />
                ) : (
                  <div className="flex items-center justify-between p-3 bg-emerald-50/50 border border-emerald-200 rounded-xl">
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <img
                        src={
                          resolvedReceiptPreview ||
                          (!isPrivateMediaUrl(receiptPreview) ? receiptPreview : undefined)
                        }
                        alt="Comprobante preview"
                        className="w-10 h-10 object-cover rounded-lg border border-emerald-200 shrink-0 bg-slate-100"
                      />
                      <div className="overflow-hidden">
                        <div className="text-xs font-bold text-slate-800 truncate">
                          {receiptFile?.name || 'comprobante.png'}
                        </div>
                        <div className="text-xs text-emerald-700 font-medium">
                          Comprobante adjuntado correctamente
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={handleRemoveFile}
                      className="relative size-9 md:size-7 text-slate-400 hover:text-red-500 after:content-[''] after:absolute after:-inset-1 md:after:hidden"
                      title="Quitar archivo"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </Button>
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <Button
                  type="submit"
                  disabled={isSubmitting || baseAmount <= 0}
                  className="w-full h-12 md:h-11 bg-[#1b4d3e] hover:bg-[#153e32] text-white font-bold text-sm rounded-xl shadow-md"
                >
                  {isSubmitting ? (
                    <span>Registrando solicitud...</span>
                  ) : (
                    <span>
                      Recargar
                    </span>
                  )}
                </Button>
              </div>
            </form>
          )}
          </div>
        </SheetContent>
      </Sheet>

      {/* RECEIPT LIGHTBOX DIALOG (Radix) */}
      <Dialog open={Boolean(viewingReceipt)} onOpenChange={(next) => !next && setViewingReceipt(null)}>
        <DialogContent className="max-w-lg max-h-[90dvh] flex flex-col p-4 z-[160]">
          <DialogHeader className="pb-2 border-b border-slate-100 pr-8">
            <DialogTitle className="text-sm font-bold text-slate-800 truncate">
              {viewingReceipt?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-[65dvh] overflow-auto flex items-center justify-center bg-slate-100 rounded-xl p-2 flex-1 min-h-0">
            {viewingReceipt && (resolvedViewingReceiptUrl || !isPrivateMediaUrl(viewingReceipt.url)) ? (
              <img
                src={resolvedViewingReceiptUrl || viewingReceipt.url}
                alt="Comprobante completo"
                className="max-h-[60dvh] object-contain rounded-lg"
              />
            ) : viewingReceiptStatus === 'expired' || viewingReceiptStatus === 'error' ? (
              <div className="py-12 text-xs text-slate-500">
                Comprobante no disponible
              </div>
            ) : (
              <Skeleton className="w-56 h-72 rounded-xl my-4" />
            )}
          </div>
          <div className="text-right shrink-0">
            <Button
              type="button"
              onClick={() => setViewingReceipt(null)}
              className="h-11 md:h-9 px-4 bg-slate-800 text-white rounded-xl text-sm md:text-xs font-bold hover:bg-slate-900"
            >
              Cerrar vista
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
