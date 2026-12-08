import React, { useState } from 'react';
import {
  IoAddCircleOutline,
  IoArrowBackOutline,
  IoBookOutline,
  IoChatbubbleOutline,
  IoChevronForwardOutline,
  IoHelpCircleOutline,
  IoOpenOutline,
  IoPhonePortraitOutline,
  IoSparklesOutline,
  IoTimeOutline,
} from '../../components/Icons';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Badge } from '@/src/components/ui/badge';
import { Spinner } from '@/src/components/ui/spinner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Input } from '@/src/components/ui/input';
import { Label } from '@/src/components/ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/src/components/ui/alert-dialog';
import {
  completeMetaEmbeddedSignupApi,
  fetchMetaCloudStatusApi,
  saveMetaCloudConfigApi,
  type ChatbotConfigDTO,
  type MetaCloudStatusDTO,
} from '../../services/chatbotService';
import { runMetaEmbeddedSignupFlow } from '../../utils/metaEmbeddedSignup';

interface WhatsAppChannelViewProps {
  connectionStatus: 'disconnected' | 'connecting' | 'qr' | 'connected';
  connectedPhone?: string | null;
  sellerActive: boolean;
  connectingNow: boolean;
  qrImageUrl: string;
  metaEmbeddedReady?: boolean;
  evolutionConfigured?: boolean;
  onStartCoexistence: () => void;
  onStartEvolutionQr?: () => void;
  onMetaConnected?: (config?: ChatbotConfigDTO) => void;
  onCancelQr?: () => void;
  onOpenConversations: () => void;
  onToggleSellerActive: () => void;
  onDisconnectWhatsapp: () => Promise<boolean> | void;
  onOpenDisconnectGuide: () => void;
  onOpenChatbotGuide: () => void;
  onOpenTerms?: () => void;
  canManageWhatsappChannel?: boolean;
  canConfigureSellerAgent?: boolean;
  storeSlug?: string;
  storeId?: string;
}

const ChannelReadyIllustration: React.FC = () => (
  <svg
    viewBox="0 0 180 120"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-40 h-28 sm:w-44 sm:h-28 shrink-0 select-none"
    aria-hidden="true"
  >
    {/* Aura suave verde esmeralda */}
    <ellipse cx="118" cy="60" rx="34" ry="30" fill="#ECFDF5" />
    <ellipse cx="64" cy="68" rx="28" ry="24" fill="#F0FDF4" />

    {/* Persona izquierda con smartphone */}
    <path
      d="M42 74C38 82 36 93 38 106M66 72C70 81 71 94 69 106"
      stroke="#1E293B"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <path
      d="M45 64C45 56 51 51 58 51C65 51 71 56 71 64V83H45V64Z"
      fill="#FFFFFF"
      stroke="#1E293B"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <circle cx="57" cy="40" r="8.5" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.6" />
    <path
      d="M52 38.5C52 36 55 34.5 58 34.5C61 34.5 63.5 36.2 63.5 38.5"
      stroke="#1E293B"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <circle cx="54.5" cy="40" r="0.9" fill="#1E293B" />
    <circle cx="59.5" cy="40" r="0.9" fill="#1E293B" />
    <path d="M55 43.2C56.4 44.3 58.2 44.3 59.5 43.2" stroke="#1E293B" strokeWidth="1.3" strokeLinecap="round" />

    {/* Teléfono en el centro con burbuja WhatsApp verde */}
    <rect
      x="78"
      y="43"
      width="24"
      height="39"
      rx="4.5"
      transform="rotate(-8 78 43)"
      fill="#FFFFFF"
      stroke="#1E293B"
      strokeWidth="1.6"
    />
    <circle cx="92" cy="75.5" r="1.4" fill="#1E293B" />
    <circle cx="88" cy="57" r="7.5" fill="#10B981" />
    <path
      d="M84.8 57.2C84.8 59 86.4 60.5 88.2 60.5C88.9 60.5 89.5 60.3 90 59.9L91.4 60.3L91 59C91.3 58.5 91.5 57.9 91.5 57.2C91.5 55.4 90 54 88.2 54C86.3 54 84.8 55.4 84.8 57.2Z"
      fill="#FFFFFF"
    />

    {/* Persona derecha respondiendo */}
    <path
      d="M110 66C110 56.5 117.5 50 126.5 50C135.5 50 142 56.5 142 66V87H110V66Z"
      fill="#D1FAE5"
      stroke="#1E293B"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <circle cx="126" cy="39" r="9" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.6" />
    <path d="M122 38.5C122.7 37.8 123.7 37.8 124.3 38.5M128.2 38.5C128.8 37.8 129.8 37.8 130.5 38.5" stroke="#1E293B" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M123.5 42.5C125.2 44 127.6 44 129.2 42.5" stroke="#1E293B" strokeWidth="1.4" strokeLinecap="round" />
    {/* Burbuja de mensaje saliente en verde LIDINI */}
    <rect
      x="114"
      y="56"
      width="26"
      height="17"
      rx="4.5"
      fill="#164E43"
    />
    <path d="M120 62.5H134M120 66.5H129" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />

    {/* Detalles sutiles de movimiento */}
    <path d="M32 34L35 28M39 38L44 35M148 31L152 26M153 38L158 37" stroke="#10B981" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const PercentGlyphIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <line x1="18" y1="6" x2="6" y2="18" />
    <circle cx="7.5" cy="7.5" r="2" />
    <circle cx="16.5" cy="16.5" r="2" />
  </svg>
);

const UnplugGlyphIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.85"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="m19 5 3-3" />
    <path d="m2 22 3-3" />
    <path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z" />
    <path d="M7.5 13.5 10 11" />
    <path d="M10.5 16.5 13 14" />
    <path d="m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z" />
  </svg>
);

function formatDisplayPhone(raw?: string | null): string {
  const digits = String(raw || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('51')) {
    return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return digits;
}

export const WhatsAppChannelView: React.FC<WhatsAppChannelViewProps> = ({
  connectionStatus,
  connectedPhone,
  sellerActive,
  connectingNow,
  qrImageUrl,
  metaEmbeddedReady = false,
  evolutionConfigured = false,
  onStartCoexistence,
  onStartEvolutionQr,
  onMetaConnected,
  onCancelQr,
  onOpenConversations,
  onToggleSellerActive,
  onDisconnectWhatsapp,
  onOpenDisconnectGuide,
  onOpenChatbotGuide,
  onOpenTerms,
  canManageWhatsappChannel = true,
  canConfigureSellerAgent = true,
  storeSlug,
  storeId,
}) => {
  const [isSoonModalOpen, setIsSoonModalOpen] = useState(false);
  const [isMetaApiModalOpen, setIsMetaApiModalOpen] = useState(false);
  const [metaLoading, setMetaLoading] = useState(false);
  const [metaSaving, setMetaSaving] = useState(false);
  const [metaError, setMetaError] = useState('');
  const [metaStatus, setMetaStatus] = useState<MetaCloudStatusDTO | null>(null);
  const [metaPhoneNumberId, setMetaPhoneNumberId] = useState('');
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [metaWabaId, setMetaWabaId] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [metaVerifyToken, setMetaVerifyToken] = useState('');
  const [metaCopiedWebhook, setMetaCopiedWebhook] = useState(false);
  const [isDisconnectConfirmOpen, setIsDisconnectConfirmOpen] = useState(false);
  const [disconnectingNow, setDisconnectingNow] = useState(false);

  const phoneDigits = String(connectedPhone || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  const formattedPhone = formatDisplayPhone(connectedPhone);
  const testWhatsAppHref = phoneDigits
    ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent('Hola, estoy probando mi vendedor automático')}`
    : null;

  const handleOpenMetaApiModal = async () => {
    setMetaError('');
    setIsMetaApiModalOpen(true);
    setMetaLoading(true);
    try {
      const res = await fetchMetaCloudStatusApi(storeSlug, storeId);
      if (res.success && res.status) {
        setMetaStatus(res.status);
        setMetaPhoneNumberId(res.status.phoneNumberId || '');
        setMetaWabaId(res.status.businessAcctId || '');
      }
    } finally {
      setMetaLoading(false);
    }
  };

  const handleCopyWebhookUrl = async () => {
    const url = metaStatus?.webhookUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setMetaCopiedWebhook(true);
      setTimeout(() => setMetaCopiedWebhook(false), 1800);
    } catch {
      /* ignore clipboard error */
    }
  };

  const handleSaveMetaApi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (metaSaving) return;
    setMetaError('');
    const cleanPhoneId = metaPhoneNumberId.trim();
    if (!/^\d{5,30}$/.test(cleanPhoneId)) {
      setMetaError('Ingresa un Phone Number ID numérico válido.');
      return;
    }
    if (!metaAccessToken.trim() && !metaStatus?.hasAccessToken) {
      setMetaError('Ingresa el Access Token permanente de Meta Cloud API.');
      return;
    }
    setMetaSaving(true);
    try {
      const res = await saveMetaCloudConfigApi(
        {
          phoneNumberId: cleanPhoneId,
          ...(metaAccessToken.trim() ? { accessToken: metaAccessToken.trim() } : {}),
          ...(metaWabaId.trim() ? { businessAcctId: metaWabaId.trim() } : {}),
          ...(metaAppSecret.trim() ? { appSecret: metaAppSecret.trim() } : {}),
          ...(metaVerifyToken.trim()
            ? { webhookVerificationToken: metaVerifyToken.trim() }
            : {}),
        },
        storeSlug,
        storeId
      );
      if (!res.success) {
        setMetaError(res.error || 'No se pudo conectar con Meta Cloud API.');
        return;
      }
      setMetaAccessToken('');
      setMetaAppSecret('');
      setIsMetaApiModalOpen(false);
      onMetaConnected?.(res.config);
    } catch (err: any) {
      setMetaError(err?.message || 'Error conectando WhatsApp Cloud API.');
    } finally {
      setMetaSaving(false);
    }
  };

  const handleQuickMetaCloudSignup = async () => {
    if (
      metaSaving ||
      !metaStatus?.embeddedSignupReady ||
      !metaStatus.appId ||
      !metaStatus.embeddedSignupConfigId
    ) {
      return;
    }
    setMetaError('');
    setMetaSaving(true);
    try {
      const flowRes = await runMetaEmbeddedSignupFlow({
        appId: metaStatus.appId,
        configId: metaStatus.embeddedSignupConfigId,
        apiVersion: metaStatus.apiVersion || 'v25.0',
        connectionMode: 'cloud_api',
      });
      if (!flowRes.ok || !flowRes.code) {
        if (!flowRes.cancelled) {
          setMetaError(flowRes.error || 'No se pudo completar el registro insertado con Meta.');
        }
        return;
      }
      const apiRes = await completeMetaEmbeddedSignupApi(
        {
          code: flowRes.code,
          wabaId: flowRes.wabaId,
          phoneNumberId: flowRes.phoneNumberId,
          connectionMode: 'cloud_api',
        },
        storeSlug,
        storeId
      );
      if (!apiRes.success) {
        setMetaError(apiRes.error || 'No se pudo conectar WhatsApp Cloud API con Meta.');
        return;
      }
      setIsMetaApiModalOpen(false);
      onMetaConnected?.(apiRes.config);
    } catch (err: any) {
      setMetaError(err?.message || 'Error conectando con Meta.');
    } finally {
      setMetaSaving(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!canManageWhatsappChannel || disconnectingNow) return;
    setDisconnectingNow(true);
    try {
      await onDisconnectWhatsapp();
      setIsDisconnectConfirmOpen(false);
    } finally {
      setDisconnectingNow(false);
    }
  };

  return (
    <div className="w-full flex-1 flex flex-col min-h-0 overflow-y-auto px-3 sm:px-4 pt-2 pb-16 md:pb-6">
      {connectionStatus === 'connected' ? (
        <div className="max-w-[92.5rem] w-full mx-auto space-y-3 md:space-y-3.5">
          {/* Card superior: Canal conectado */}
          <Card className="p-4 sm:p-5 flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span>Conectado</span>
                </span>
                {formattedPhone && (
                  <span className="text-slate-400 tabular-nums">· +{formattedPhone}</span>
                )}
              </div>

              <h1 className="text-[1.375rem] md:text-2xl font-bold text-slate-950 tracking-tight leading-snug mt-1">
                ¡Perfecto! Tu canal está listo
              </h1>

              <div className="mt-3">
                {testWhatsAppHref ? (
                  <Button asChild size="default" className="w-full sm:w-auto px-5 text-sm md:text-[0.8125rem]">
                    <a href={testWhatsAppHref} target="_blank" rel="noopener noreferrer">
                      Probar tu vendedor en WhatsApp
                    </a>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="default"
                    onClick={onOpenConversations}
                    className="w-full sm:w-auto px-5 text-sm md:text-[0.8125rem]"
                  >
                    Probar tu vendedor en WhatsApp
                  </Button>
                )}
              </div>
            </div>

            <div className="hidden sm:block shrink-0">
              <ChannelReadyIllustration />
            </div>
          </Card>

          {/* Card inferior: Controles del canal */}
          <Card className="divide-y divide-slate-100 overflow-hidden">
            {/* Fila 1: Conversaciones */}
            <div className="px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 md:w-9 md:h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoChatbubbleOutline className="w-5 h-5 md:w-[1.125rem] md:h-[1.125rem]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base md:text-[0.90625rem] font-bold text-slate-900 leading-snug">
                    Conversaciones
                  </h2>
                </div>
              </div>
              <div className="pl-12 sm:pl-0 shrink-0">
                <Button type="button" variant="outline" size="sm" onClick={onOpenConversations}>
                  Ver conversaciones
                </Button>
              </div>
            </div>

            {/* Fila 2: Vendedor IA */}
            <div className="px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 md:w-9 md:h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoSparklesOutline className="w-5 h-5 md:w-[1.125rem] md:h-[1.125rem]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base md:text-[0.90625rem] font-bold text-slate-900 leading-snug">
                      Vendedor IA
                    </h2>
                    <Badge
                      variant={sellerActive ? 'primary' : 'warning'}
                      appearance="light"
                      size="xs"
                    >
                      {sellerActive ? 'Activo' : 'Pausado'}
                    </Badge>
                  </div>
                  <p className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">
                    {sellerActive
                      ? 'Tu vendedor está respondiendo automáticamente a los clientes.'
                      : 'Tu vendedor está pausado. No responderá mensajes automáticamente hasta reactivarlo.'}
                  </p>
                </div>
              </div>
              {canConfigureSellerAgent ? (
                <div className="pl-12 sm:pl-0 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant={sellerActive ? 'outline' : 'soft'}
                    onClick={onToggleSellerActive}
                    className={
                      sellerActive
                        ? 'border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800'
                        : ''
                    }
                  >
                    {sellerActive ? 'Pausar vendedor' : 'Activar vendedor'}
                  </Button>
                </div>
              ) : (
                <div className="pl-12 sm:pl-0 shrink-0">
                  <Badge variant="secondary" appearance="light" size="sm">
                    Solo Admin
                  </Badge>
                </div>
              )}
            </div>

            {/* Fila 3: Horario de atención */}
            <div className="px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 md:w-9 md:h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoTimeOutline className="w-5 h-5 md:w-[1.125rem] md:h-[1.125rem]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base md:text-[0.90625rem] font-bold text-slate-900 leading-snug">
                    Horario de atención
                  </h2>
                  <p className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">
                    Define en qué horas del día tu vendedor responde automáticamente.
                  </p>
                </div>
              </div>
              {canConfigureSellerAgent && (
                <div className="pl-12 sm:pl-0 shrink-0">
                  <Button type="button" variant="outline" size="sm" onClick={() => setIsSoonModalOpen(true)}>
                    Configurar
                  </Button>
                </div>
              )}
            </div>

            {/* Fila 4: Cobertura de respuesta */}
            <div className="px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 md:w-9 md:h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <PercentGlyphIcon className="w-5 h-5 md:w-[1.125rem] md:h-[1.125rem]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base md:text-[0.90625rem] font-bold text-slate-900 leading-snug">
                    Cobertura de respuesta
                  </h2>
                  <p className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">
                    Elige qué porcentaje de chats nuevos atiende el vendedor automáticamente.
                  </p>
                </div>
              </div>
              {canConfigureSellerAgent && (
                <div className="pl-12 sm:pl-0 shrink-0">
                  <Button type="button" variant="outline" size="sm" onClick={() => setIsSoonModalOpen(true)}>
                    Configurar
                  </Button>
                </div>
              )}
            </div>

            {/* Fila 5: Desconectar WhatsApp */}
            {canManageWhatsappChannel && (
              <div className="px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 md:w-9 md:h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <UnplugGlyphIcon className="w-5 h-5 md:w-[1.125rem] md:h-[1.125rem]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base md:text-[0.90625rem] font-bold text-slate-900 leading-snug">
                      Desconectar WhatsApp
                    </h2>
                    <p className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">
                      Se eliminará la conexión con tu número de WhatsApp. Deberás volver a conectarlo para que el vendedor pueda responder mensajes.
                    </p>
                  </div>
                </div>
                <div className="pl-12 sm:pl-0 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsDisconnectConfirmOpen(true)}
                    className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                  >
                    Desconectar WhatsApp
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      ) : !canManageWhatsappChannel ? (
        <div className="flex-1 flex flex-col items-center justify-center w-full">
          <Card className="w-full max-w-[28.75rem] mx-auto p-5 text-center space-y-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <IoPhonePortraitOutline className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <Badge variant="secondary" appearance="light" size="sm">
                Solo lectura · Rol Usuario
              </Badge>
              <h2 className="text-lg md:text-xl font-bold text-slate-950 tracking-tight">
                Canal de WhatsApp pendiente de conexión
              </h2>
              <p className="text-sm md:text-[0.8125rem] text-slate-500 leading-snug">
                Solo el propietario o un administrador del negocio pueden vincular o desconectar el número de WhatsApp.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
              <Button type="button" size="sm" onClick={onOpenConversations}>
                Ver conversaciones
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onOpenChatbotGuide}>
                ¿Cómo funciona?
              </Button>
            </div>
          </Card>
        </div>
      ) : connectionStatus === 'qr' ? (
        /* Pantalla QR dentro del canal */
        <div className="flex-1 flex flex-col items-center justify-center text-center w-full max-w-md mx-auto py-2">
          {onCancelQr && (
            <div className="w-full mb-2 flex justify-start">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onCancelQr}
                className="text-slate-500 hover:text-slate-800 px-3 md:px-2"
              >
                <IoArrowBackOutline className="w-4 h-4" />
                <span>Volver</span>
              </Button>
            </div>
          )}

          <h2 className="text-lg sm:text-xl font-bold text-slate-950 tracking-tight mb-1">
            Escanea el código QR
          </h2>
          <p className="text-sm md:text-[0.8125rem] text-slate-500 max-w-sm leading-snug mb-3">
            Abre WhatsApp Business en el teléfono de tu tienda para vincularlo.
          </p>

          <Card className="p-3.5 inline-flex items-center justify-center mb-3.5">
            {qrImageUrl ? (
              <img
                src={qrImageUrl}
                alt="Código QR para vincular WhatsApp"
                className="w-44 h-44 sm:w-48 sm:h-48 object-contain select-none"
              />
            ) : (
              <div className="w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center">
                <Spinner className="size-7 text-[#164e43]" />
              </div>
            )}
          </Card>

          <ol className="text-left text-xs text-slate-700 space-y-1 mb-3 w-full max-w-sm">
            <li>1. Abre WhatsApp en el teléfono de la tienda.</li>
            <li>2. Toca Menú o Configuración → Dispositivos vinculados → Vincular un dispositivo.</li>
            <li>3. Apunta la cámara a este código.</li>
          </ol>

          <p className="text-xs text-slate-400 mb-2">
            Esperando el escaneo... el código se renueva solo.
          </p>

          <Button
            type="button"
            variant="link"
            size="sm"
            onClick={onOpenChatbotGuide}
            className="text-[#164e43]"
          >
            <IoHelpCircleOutline className="w-4 h-4" />
            <span>Ver guía del chatbot</span>
          </Button>
        </div>
      ) : (
        /* Pantalla cuando NO está conectado: "¿Qué tipo de conexión harás?" */
        <div className="flex-1 flex flex-col items-center justify-center w-full">
          <div className="w-full max-w-[32.5rem] mx-auto flex flex-col items-center">
            <h1 className="text-[1.375rem] md:text-2xl font-bold text-slate-950 tracking-tight text-center leading-tight">
              ¿Qué tipo de conexión harás?
            </h1>
            <p className="hidden md:block text-[0.8125rem] text-slate-500 text-center mt-1 leading-snug max-w-md">
              Elige cómo quieres conectar tu WhatsApp para empezar a automatizar tus ventas.
            </p>

            <div className="w-full mt-3.5 sm:mt-4 space-y-2">
              {/* Opción 1: WhatsApp Business actual (Coexistence / QR) */}
              <button
                type="button"
                disabled={connectingNow}
                onClick={onStartCoexistence}
                className={`w-full text-left rounded-xl border border-slate-200/90 bg-white px-4 py-3 md:px-3.5 md:py-2.5 flex items-center gap-3 transition-all cursor-pointer select-none disabled:cursor-wait ${
                  connectingNow
                    ? 'opacity-75'
                    : 'hover:border-[#164e43]/35 hover:bg-[#f0fdf4]/25 active:scale-[0.98]'
                }`}
              >
                <span className="w-10 h-10 md:w-9 md:h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoPhonePortraitOutline className="w-5 h-5 md:w-[1.125rem] md:h-[1.125rem]" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-slate-900 leading-snug">
                    Conectar mi WhatsApp Business actual (Coexistence)
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5 leading-snug">
                    {connectingNow
                      ? 'Abriendo conexión...'
                      : metaEmbeddedReady
                        ? 'Conecta tu número actual vía Meta oficial sin perder la app en tu celular.'
                        : 'Usa el número que ya tienes en tu app de WhatsApp Business.'}
                  </span>
                </span>
                <span className="shrink-0 ml-1 flex items-center justify-center">
                  {connectingNow ? (
                    <Spinner className="size-4 text-[#164e43]" />
                  ) : (
                    <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                  )}
                </span>
              </button>

              {/* Opción 2: Activar WhatsApp con un nuevo número (Conexión API oficial Meta) */}
              <button
                type="button"
                onClick={() => void handleOpenMetaApiModal()}
                className="w-full text-left rounded-xl border border-slate-200/90 bg-white px-4 py-3 md:px-3.5 md:py-2.5 flex items-center gap-3 hover:border-[#164e43]/35 hover:bg-[#f0fdf4]/25 active:scale-[0.98] transition-all cursor-pointer select-none"
              >
                <span className="w-10 h-10 md:w-9 md:h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoAddCircleOutline className="w-5 h-5 md:w-[1.125rem] md:h-[1.125rem]" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-slate-900 leading-snug">
                    Conectar API oficial de Meta (WhatsApp Cloud API)
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5 leading-snug">
                    Conecta tu Phone Number ID y Access Token oficial de Meta for Developers.
                  </span>
                </span>
                <span className="shrink-0 ml-1 flex items-center justify-center">
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </span>
              </button>

              {metaEmbeddedReady && evolutionConfigured && onStartEvolutionQr && (
                <div className="pt-0.5 flex justify-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={connectingNow}
                    onClick={onStartEvolutionQr}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    O vincular escaneando código QR clásico (Evolution)
                  </Button>
                </div>
              )}

              {/* Card informativa de guía de desconexión */}
              <Card className="p-3.5 text-left space-y-1.5 shadow-none">
                <p className="hidden md:block text-xs text-slate-500 leading-snug">
                  ¿Tu número ya estaba conectado a otra plataforma? Desconéctalo allá para que la conexión no falle.
                </p>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={onOpenDisconnectGuide}
                  className="px-0 md:h-auto text-[#164e43] hover:text-[#123e35]"
                >
                  <IoBookOutline className="w-4 h-4 md:w-3.5 md:h-3.5 shrink-0" />
                  <span>Guía: cómo desconectar tu WhatsApp</span>
                  <IoOpenOutline className="w-3.5 h-3.5 md:w-3 md:h-3 shrink-0 opacity-85" />
                </Button>
              </Card>
            </div>

            {onOpenTerms && (
              <div className="mt-3 flex items-center justify-center gap-2.5 text-xs text-slate-400">
                <button
                  type="button"
                  onClick={onOpenTerms}
                  className="min-h-11 md:min-h-0 inline-flex items-center hover:text-slate-600 underline underline-offset-2 cursor-pointer transition-colors"
                >
                  Términos de vinculación
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenChatbotGuide}
                  className="min-h-11 md:min-h-0 inline-flex items-center hover:text-slate-600 underline underline-offset-2 cursor-pointer transition-colors"
                >
                  ¿Cómo funciona?
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Configuración WhatsApp Cloud API (Meta) */}
      <Dialog
        open={isMetaApiModalOpen}
        onOpenChange={(open) => {
          if (!metaSaving) setIsMetaApiModalOpen(open);
        }}
      >
        <DialogContent className="md:max-w-[30rem]">
          <DialogHeader>
            <DialogTitle>WhatsApp Cloud API (Meta oficial)</DialogTitle>
            <DialogDescription className="text-xs pt-1">
              Ingresa las credenciales de tu aplicación en Meta for Developers para recibir y responder mensajes oficialmente sin código QR.
            </DialogDescription>
          </DialogHeader>

          {metaLoading ? (
            <div className="py-8 flex items-center justify-center">
              <Spinner className="size-6 text-[#164e43]" />
            </div>
          ) : (
            <form onSubmit={handleSaveMetaApi} className="space-y-3">
              {metaStatus?.embeddedSignupReady && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
                  <p className="text-xs text-slate-700 leading-snug">
                    Conecta o crea un número oficial de WhatsApp Cloud API directamente con tu cuenta de Meta en un solo paso.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={metaSaving}
                    onClick={() => void handleQuickMetaCloudSignup()}
                    className="w-full"
                  >
                    {metaSaving ? 'Conectando con Meta...' : 'Conectar con asistente oficial de Meta'}
                  </Button>
                </div>
              )}

              {metaStatus?.webhookUrl && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[0.6875rem] font-semibold text-slate-600 uppercase tracking-wide">
                      URL de Webhook para Meta
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyWebhookUrl()}
                      className="text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
                    >
                      {metaCopiedWebhook ? 'Copiado' : 'Copiar URL'}
                    </button>
                  </div>
                  <p className="text-xs font-mono text-slate-700 break-all select-all">
                    {metaStatus.webhookUrl}
                  </p>
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="meta-phone-number-id">Phone Number ID *</Label>
                <Input
                  id="meta-phone-number-id"
                  value={metaPhoneNumberId}
                  onChange={(e) => setMetaPhoneNumberId(e.target.value)}
                  placeholder="Ej. 104592837162534"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="meta-access-token">
                  Access Token permanente {metaStatus?.hasAccessToken ? '(guardado)' : '*'}
                </Label>
                <Input
                  id="meta-access-token"
                  type="password"
                  value={metaAccessToken}
                  onChange={(e) => setMetaAccessToken(e.target.value)}
                  placeholder={
                    metaStatus?.accessTokenMasked
                      ? `Actual: ${metaStatus.accessTokenMasked} (deja vacío para conservar)`
                      : 'EAAG...'
                  }
                  required={!metaStatus?.hasAccessToken}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="meta-waba-id">WABA ID (opcional)</Label>
                  <Input
                    id="meta-waba-id"
                    value={metaWabaId}
                    onChange={(e) => setMetaWabaId(e.target.value)}
                    placeholder="WhatsApp Business Account ID"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="meta-verify-token">Webhook Verify Token</Label>
                  <Input
                    id="meta-verify-token"
                    type="password"
                    value={metaVerifyToken}
                    onChange={(e) => setMetaVerifyToken(e.target.value)}
                    placeholder={
                      metaStatus?.hasWebhookVerificationToken
                        ? 'Guardado (opcional cambiar)'
                        : 'Token secreto webhook'
                    }
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="meta-app-secret">App Secret de Meta (opcional)</Label>
                <Input
                  id="meta-app-secret"
                  type="password"
                  value={metaAppSecret}
                  onChange={(e) => setMetaAppSecret(e.target.value)}
                  placeholder={
                    metaStatus?.appSecretMasked
                      ? `Actual: ${metaStatus.appSecretMasked} (opcional cambiar)`
                      : 'Para validar firma X-Hub-Signature-256'
                  }
                />
              </div>

              {metaError && (
                <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2">
                  {metaError}
                </p>
              )}

              <DialogFooter className="pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsMetaApiModalOpen(false)}
                  disabled={metaSaving}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={metaSaving}>
                  {metaSaving ? 'Verificando y conectando...' : 'Verificar y conectar'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal "¡Pronto disponible!" */}
      <Dialog open={isSoonModalOpen} onOpenChange={setIsSoonModalOpen}>
        <DialogContent className="md:max-w-[25rem]">
          <DialogHeader>
            <DialogTitle>¡Pronto disponible!</DialogTitle>
            <DialogDescription className="text-sm pt-1">
              Estamos trabajando en esta función. Gracias por tu interés, la tendremos lista muy pronto.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" onClick={() => setIsSoonModalOpen(false)}>
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de confirmación para desconectar WhatsApp */}
      <AlertDialog
        open={isDisconnectConfirmOpen}
        onOpenChange={(open) => {
          if (!disconnectingNow) setIsDisconnectConfirmOpen(open);
        }}
      >
        <AlertDialogContent className="md:max-w-[25rem]">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desconectar WhatsApp?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              Se eliminará la conexión con tu número de WhatsApp y tu vendedor dejará de responder mensajes automáticamente hasta que vuelvas a vincularlo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disconnectingNow}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={disconnectingNow}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDisconnect();
              }}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {disconnectingNow ? 'Desconectando...' : 'Sí, desconectar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
