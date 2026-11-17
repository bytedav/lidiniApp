import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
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

interface WhatsAppChannelViewProps {
  connectionStatus: 'disconnected' | 'connecting' | 'qr' | 'connected';
  connectedPhone?: string | null;
  sellerActive: boolean;
  connectingNow: boolean;
  qrImageUrl: string;
  onStartCoexistence: () => void;
  onCancelQr?: () => void;
  onOpenConversations: () => void;
  onToggleSellerActive: () => void;
  onDisconnectWhatsapp: () => Promise<boolean> | void;
  onOpenDisconnectGuide: () => void;
  onOpenChatbotGuide: () => void;
  onOpenTerms?: () => void;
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
  onStartCoexistence,
  onCancelQr,
  onOpenConversations,
  onToggleSellerActive,
  onDisconnectWhatsapp,
  onOpenDisconnectGuide,
  onOpenChatbotGuide,
  onOpenTerms,
}) => {
  const [isSoonModalOpen, setIsSoonModalOpen] = useState(false);
  const [isDisconnectConfirmOpen, setIsDisconnectConfirmOpen] = useState(false);
  const [disconnectingNow, setDisconnectingNow] = useState(false);

  useEffect(() => {
    if (!isSoonModalOpen && !isDisconnectConfirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSoonModalOpen(false);
        if (!disconnectingNow) setIsDisconnectConfirmOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSoonModalOpen, isDisconnectConfirmOpen, disconnectingNow]);

  const phoneDigits = String(connectedPhone || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  const formattedPhone = formatDisplayPhone(connectedPhone);
  const testWhatsAppHref = phoneDigits
    ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent('Hola, estoy probando mi vendedor automático')}`
    : null;

  const handleConfirmDisconnect = async () => {
    if (disconnectingNow) return;
    setDisconnectingNow(true);
    try {
      await onDisconnectWhatsapp();
      setIsDisconnectConfirmOpen(false);
    } finally {
      setDisconnectingNow(false);
    }
  };

  return (
    <div className="w-full flex-1 flex flex-col min-h-0 overflow-y-auto px-4 sm:px-8 lg:px-10 pt-4 sm:pt-7 pb-24 md:pb-10">
      {connectionStatus === 'connected' ? (
        <div className="max-w-[920px] w-full mx-auto space-y-4 sm:space-y-5">
          {/* Card superior: Canal conectado */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-8 flex items-center justify-between gap-6 shadow-2xs">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs sm:text-[13px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span>Conectado</span>
                </span>
                {formattedPhone && (
                  <span className="text-slate-400 tabular-nums">· +{formattedPhone}</span>
                )}
              </div>

              <h1 className="text-xl sm:text-[24px] font-bold text-slate-950 tracking-tight leading-snug mt-2">
                ¡Perfecto! Tu canal está listo
              </h1>
              <p className="text-[13px] sm:text-sm text-slate-500 mt-1.5 leading-relaxed max-w-xl">
                Ahora tu vendedor responderá automáticamente las conversaciones de tus clientes
              </p>

              <div className="mt-5">
                {testWhatsAppHref ? (
                  <a
                    href={testWhatsAppHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center w-full sm:w-auto px-6 py-2.5 sm:py-3 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Probar tu vendedor en WhatsApp
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenConversations}
                    className="inline-flex items-center justify-center w-full sm:w-auto px-6 py-2.5 sm:py-3 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Probar tu vendedor en WhatsApp
                  </button>
                )}
              </div>
            </div>

            <div className="hidden sm:block shrink-0">
              <ChannelReadyIllustration />
            </div>
          </div>

          {/* Card inferior: Controles del canal */}
          <div className="bg-white rounded-2xl border border-slate-200/90 divide-y divide-slate-100 shadow-2xs overflow-hidden">
            {/* Fila 1: Conversaciones */}
            <div className="px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoChatbubbleOutline className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-[15px] font-bold text-slate-900 leading-snug">
                    Conversaciones
                  </h2>
                  <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5 leading-relaxed">
                    Revisa los mensajes de tus clientes y gestiona sus consultas en tiempo real.
                  </p>
                </div>
              </div>
              <div className="pl-[54px] sm:pl-0 shrink-0">
                <button
                  type="button"
                  onClick={onOpenConversations}
                  className="px-4 py-2 rounded-xl border border-slate-200/90 bg-slate-50/70 sm:bg-white hover:bg-slate-50 text-slate-900 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Ver conversaciones
                </button>
              </div>
            </div>

            {/* Fila 2: Vendedor IA */}
            <div className="px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoSparklesOutline className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm sm:text-[15px] font-bold text-slate-900 leading-snug">
                      Vendedor IA
                    </h2>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        sellerActive
                          ? 'bg-[#ecfdf5] text-[#164e43]'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {sellerActive ? 'Activo' : 'Pausado'}
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5 leading-relaxed">
                    {sellerActive
                      ? 'Tu vendedor está respondiendo automáticamente a los clientes.'
                      : 'Tu vendedor está pausado. No responderá mensajes automáticamente hasta reactivarlo.'}
                  </p>
                </div>
              </div>
              <div className="pl-[54px] sm:pl-0 shrink-0">
                <button
                  type="button"
                  onClick={onToggleSellerActive}
                  className={`px-4 py-2 rounded-xl border text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    sellerActive
                      ? 'border-rose-200 bg-white hover:bg-rose-50 text-rose-700'
                      : 'border-emerald-200 bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#164e43]'
                  }`}
                >
                  {sellerActive ? 'Pausar vendedor' : 'Activar vendedor'}
                </button>
              </div>
            </div>

            {/* Fila 3: Horario de atención */}
            <div className="px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoTimeOutline className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-[15px] font-bold text-slate-900 leading-snug">
                    Horario de atención
                  </h2>
                  <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5 leading-relaxed">
                    Define en qué horas del día tu vendedor responde automáticamente.
                  </p>
                </div>
              </div>
              <div className="pl-[54px] sm:pl-0 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsSoonModalOpen(true)}
                  className="px-4 py-2 rounded-xl border border-slate-200/90 bg-slate-50/70 sm:bg-white hover:bg-slate-50 text-slate-900 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Configurar
                </button>
              </div>
            </div>

            {/* Fila 4: Cobertura de respuesta */}
            <div className="px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <PercentGlyphIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-[15px] font-bold text-slate-900 leading-snug">
                    Cobertura de respuesta
                  </h2>
                  <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5 leading-relaxed">
                    Elige qué porcentaje de chats nuevos atiende el vendedor automáticamente.
                  </p>
                </div>
              </div>
              <div className="pl-[54px] sm:pl-0 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsSoonModalOpen(true)}
                  className="px-4 py-2 rounded-xl border border-slate-200/90 bg-slate-50/70 sm:bg-white hover:bg-slate-50 text-slate-900 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Configurar
                </button>
              </div>
            </div>

            {/* Fila 5: Desconectar WhatsApp */}
            <div className="px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <UnplugGlyphIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-[15px] font-bold text-slate-900 leading-snug">
                    Desconectar WhatsApp
                  </h2>
                  <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5 leading-relaxed">
                    Se eliminará la conexión con tu número de WhatsApp. Deberás volver a conectarlo para que el vendedor pueda responder mensajes.
                  </p>
                </div>
              </div>
              <div className="pl-[54px] sm:pl-0 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsDisconnectConfirmOpen(true)}
                  className="px-4 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Desconectar WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : connectionStatus === 'qr' ? (
        /* Pantalla QR dentro del canal */
        <div className="flex-1 flex flex-col items-center justify-center text-center w-full max-w-md mx-auto py-4">
          {onCancelQr && (
            <div className="w-full mb-3 flex justify-start">
              <button
                type="button"
                onClick={onCancelQr}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer transition-colors"
              >
                <IoArrowBackOutline className="w-4 h-4" />
                <span>Volver</span>
              </button>
            </div>
          )}

          <h2 className="text-xl sm:text-2xl font-bold text-slate-950 tracking-tight mb-2">
            Escanea el código QR
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-sm leading-relaxed mb-5">
            Abre WhatsApp Business en el teléfono de tu tienda para vincularlo.
          </p>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 inline-flex items-center justify-center mb-5 shadow-2xs">
            {qrImageUrl ? (
              <img
                src={qrImageUrl}
                alt="Código QR para vincular WhatsApp"
                className="w-52 h-52 sm:w-56 sm:h-56 object-contain select-none"
              />
            ) : (
              <div className="w-52 h-52 sm:w-56 sm:h-56 flex items-center justify-center">
                <div className="w-7 h-7 border-[2.5px] border-slate-200 border-t-[#164e43] rounded-full animate-spin" />
              </div>
            )}
          </div>

          <ol className="text-left text-xs sm:text-sm text-slate-700 space-y-1.5 mb-5 w-full max-w-sm">
            <li>1. Abre WhatsApp en el teléfono de la tienda.</li>
            <li>2. Toca Menú o Configuración → Dispositivos vinculados → Vincular un dispositivo.</li>
            <li>3. Apunta la cámara a este código.</li>
          </ol>

          <p className="text-xs text-slate-400 mb-4">
            Esperando el escaneo... el código se renueva solo.
          </p>

          <button
            type="button"
            onClick={onOpenChatbotGuide}
            className="text-xs sm:text-sm font-medium text-[#164e43] hover:underline inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <IoHelpCircleOutline className="w-4 h-4" />
            <span>Ver guía del chatbot</span>
          </button>
        </div>
      ) : (
        /* Pantalla cuando NO está conectado: "¿Qué tipo de conexión harás?" */
        <div className="flex-1 flex flex-col items-center justify-center w-full">
          <div className="w-full max-w-[540px] mx-auto flex flex-col items-center">
            <h1 className="text-[22px] sm:text-[26px] font-bold text-slate-950 tracking-tight text-center leading-tight">
              ¿Qué tipo de conexión harás?
            </h1>
            <p className="text-[13px] sm:text-sm text-slate-500 text-center mt-2 leading-relaxed max-w-md">
              Elige cómo quieres conectar tu WhatsApp para empezar a automatizar tus ventas.
            </p>

            <div className="w-full mt-6 sm:mt-7 space-y-3">
              {/* Opción 1: WhatsApp Business actual (Coexistence / QR) */}
              <button
                type="button"
                disabled={connectingNow}
                onClick={onStartCoexistence}
                className={`w-full text-left rounded-2xl border border-slate-200/90 bg-white px-4 py-4 flex items-center gap-3.5 transition-all cursor-pointer disabled:cursor-wait ${
                  connectingNow
                    ? 'opacity-75'
                    : 'hover:border-[#164e43]/35 hover:bg-[#f0fdf4]/25 active:scale-[0.995]'
                }`}
              >
                <span className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoPhonePortraitOutline className="w-[19px] h-[19px]" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[13.5px] sm:text-[14.5px] font-bold text-slate-900 leading-snug">
                    Conectar mi WhatsApp Business actual (Coexistence)
                  </span>
                  <span className="block text-[12px] sm:text-[12.5px] text-slate-500 mt-0.5 leading-snug">
                    {connectingNow
                      ? 'Abriendo conexión...'
                      : 'Usa el número que ya tienes en tu app de WhatsApp Business.'}
                  </span>
                </span>
                <span className="shrink-0 ml-1 flex items-center justify-center">
                  {connectingNow ? (
                    <span
                      className="w-5 h-5 border-2 border-slate-200 border-t-[#164e43] rounded-full animate-spin block"
                      aria-hidden="true"
                    />
                  ) : (
                    <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                  )}
                </span>
              </button>

              {/* Opción 2: Activar WhatsApp con un nuevo número (Conexión API) */}
              <button
                type="button"
                onClick={() => setIsSoonModalOpen(true)}
                className="w-full text-left rounded-2xl border border-slate-200/90 bg-white px-4 py-4 flex items-center gap-3.5 hover:border-[#164e43]/35 hover:bg-[#f0fdf4]/25 active:scale-[0.995] transition-all cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoAddCircleOutline className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[13.5px] sm:text-[14.5px] font-bold text-slate-900 leading-snug">
                    Activar WhatsApp con un nuevo número (Conexión API)
                  </span>
                  <span className="block text-[12px] sm:text-[12.5px] text-slate-500 mt-0.5 leading-snug">
                    Para un número tuyo que aún no tiene WhatsApp activado.
                  </span>
                </span>
                <span className="shrink-0 ml-1 flex items-center justify-center">
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </span>
              </button>

              {/* Card informativa de guía de desconexión */}
              <div className="w-full rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 text-left space-y-2.5">
                <p className="text-[12px] sm:text-[12.5px] text-slate-500 leading-relaxed">
                  ¿Tu número ya estaba conectado a otra plataforma? Desconéctalo allá para que la conexión no falle.
                </p>
                <button
                  type="button"
                  onClick={onOpenDisconnectGuide}
                  className="inline-flex items-center gap-1.5 text-[12px] sm:text-[12.5px] font-semibold text-[#164e43] hover:text-[#123e35] hover:underline cursor-pointer transition-colors"
                >
                  <IoBookOutline className="w-4 h-4 shrink-0" />
                  <span>Guía: cómo desconectar tu WhatsApp</span>
                  <IoOpenOutline className="w-3.5 h-3.5 shrink-0 opacity-85" />
                </button>
              </div>
            </div>

            {onOpenTerms && (
              <div className="mt-5 flex items-center justify-center gap-2.5 text-[11.5px] text-slate-400">
                <button
                  type="button"
                  onClick={onOpenTerms}
                  className="hover:text-slate-600 underline underline-offset-2 cursor-pointer transition-colors"
                >
                  Términos de vinculación
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenChatbotGuide}
                  className="hover:text-slate-600 underline underline-offset-2 cursor-pointer transition-colors"
                >
                  ¿Cómo funciona?
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal "¡Pronto disponible!" (matching reference without purple) */}
      {isSoonModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="channel-soon-title"
            onClick={() => setIsSoonModalOpen(false)}
            className="fixed inset-0 z-[9999] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[460px] rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 animate-scale-in"
            >
              <h3 id="channel-soon-title" className="text-lg font-bold text-slate-950">
                ¡Pronto disponible!
              </h3>
              <p className="text-sm text-slate-500 mt-2 leading-relaxed">
                Estamos trabajando en esta función. Gracias por tu interés, la tendremos lista muy pronto.
              </p>
              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsSoonModalOpen(false)}
                  className="px-6 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal de confirmación para desconectar WhatsApp */}
      {isDisconnectConfirmOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="disconnect-wa-title"
            onClick={() => {
              if (!disconnectingNow) setIsDisconnectConfirmOpen(false);
            }}
            className="fixed inset-0 z-[9999] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[440px] rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 animate-scale-in"
            >
              <h3 id="disconnect-wa-title" className="text-lg font-bold text-slate-950">
                ¿Desconectar WhatsApp?
              </h3>
              <p className="text-sm text-slate-500 mt-2 leading-relaxed">
                Se eliminará la conexión con tu número de WhatsApp y tu vendedor dejará de responder mensajes automáticamente hasta que vuelvas a vincularlo.
              </p>
              <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  disabled={disconnectingNow}
                  onClick={() => setIsDisconnectConfirmOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={disconnectingNow}
                  onClick={() => void handleConfirmDisconnect()}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {disconnectingNow ? 'Desconectando...' : 'Sí, desconectar'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
