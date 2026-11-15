import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  IoLogoWhatsapp,
  IoHelpCircleOutline,
  IoCheckmarkOutline,
  IoCheckmarkDoneOutline,
  IoArrowBackOutline,
  IoSearchOutline,
  IoSendOutline,
  IoSparklesOutline,
  IoCloseOutline,
  IoCloudUploadOutline,
  IoAlertCircleOutline,
  IoFlaskOutline,
  IoRefreshOutline,
  IoTimeOutline,
} from 'react-icons/io5';
import { StoreSettings } from '../types';
import { useLiveSync } from '../hooks/useLiveSync';
import { uploadImageToR2 } from '../services/r2Service';
import { fetchSaasConfig, SaasConfig } from '../services/saasPublicService';
import {
  ChatbotConfigDTO,
  ChatbotConversationDTO,
  ChatbotPaymentRequestDTO,
  activateChatbotTrial,
  changeConversationMode,
  completeConversation,
  connectChatbotWhatsapp,
  disconnectChatbotWhatsapp,
  fetchChatbotStatus,
  markConversationRead,
  pollChatbotQr,
  reopenConversation,
  sendStoreReply,
  simulateChatbotMessage,
  submitChatbotPaymentRequest,
} from '../services/chatbotService';

interface ChatbotViewProps {
  settings: StoreSettings;
  onOrderCreated?: () => void;
}

type InboxFilter = 'all' | 'IA' | 'PERSONAL' | 'COMPLETADO';

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

function formatListDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getDaysRemaining(iso: string | null): number | null {
  if (!iso) return null;
  const diff = new Date(iso).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

export const ChatbotView: React.FC<ChatbotViewProps> = ({ settings, onOrderCreated }) => {
  const storeName = settings.businessName?.trim() || settings.username?.trim() || 'tu tienda';
  const storeSlug = settings.username?.trim() || '';
  const storeId = settings.id || '';

  const [loading, setLoading] = useState(true);
  const [evolutionConfigured, setEvolutionConfigured] = useState(false);
  const [serviceActive, setServiceActive] = useState(false);
  const [config, setConfig] = useState<ChatbotConfigDTO | null>(null);
  const [conversations, setConversations] = useState<ChatbotConversationDTO[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<ChatbotPaymentRequestDTO[]>([]);

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const [qrImageUrl, setQrImageUrl] = useState<string>('');
  const [actionBusy, setActionBusy] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Modals
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);
  const [simPhone, setSimPhone] = useState('51999000111');
  const [simInput, setSimInput] = useState('');
  const [simBusy, setSimBusy] = useState(false);

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [saasConfig, setSaasConfig] = useState<SaasConfig | null>(null);
  const [payAmount, setPayAmount] = useState('49');
  const [payOpCode, setPayOpCode] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payReceiptUrl, setPayReceiptUrl] = useState('');
  const [payReceiptName, setPayReceiptName] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ text, type });
    window.setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  };

  const loadStatus = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      const res = await fetchChatbotStatus(storeSlug, storeId);
      if (res && res.success) {
        setEvolutionConfigured(Boolean(res.evolutionConfigured));
        setServiceActive(Boolean(res.serviceActive));
        setConfig(res.config);
        setConversations(res.conversations || []);
        setPaymentRequests(res.paymentRequests || []);
      }
      if (!silent) setLoading(false);
    },
    [storeSlug, storeId]
  );

  useEffect(() => {
    void loadStatus(false);
  }, [loadStatus]);

  // Live sync with Supabase Realtime + polling fallback
  useLiveSync({
    enabled: Boolean(storeId),
    channelName: `chatbot-sync-${storeId || storeSlug || 'default'}`,
    tables: storeId
      ? [
          { table: 'chatbot_configs', filter: `storeId=eq.${storeId}` },
          { table: 'chatbot_conversations', filter: `storeId=eq.${storeId}` },
          { table: 'chatbot_messages' },
        ]
      : [],
    onSync: () => loadStatus(true),
    syncOnMount: false,
    pollMs: 5000,
    safetyPollMs: 20000,
    debounceMs: 300,
  });

  // Render QR from base64 or QR string whenever config.lastQrCode updates
  useEffect(() => {
    const raw = config?.lastQrCode;
    if (!raw) {
      setQrImageUrl('');
      return;
    }
    if (raw.startsWith('data:image')) {
      setQrImageUrl(raw);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(raw, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrImageUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [config?.lastQrCode]);

  // Poll Evolution API for QR refresh & scan detection while status === 'qr'
  useEffect(() => {
    if (config?.connectionStatus !== 'qr' || !evolutionConfigured) return;
    const timer = window.setInterval(async () => {
      const res = await pollChatbotQr(storeSlug, storeId);
      if (!res?.success) return;
      if (res.connected || res.config?.connectionStatus === 'connected') {
        showToast('WhatsApp vinculado correctamente');
        void loadStatus(true);
      } else if (res.qrBase64 || res.qrCode) {
        const nextQr = res.qrBase64 || res.qrCode || null;
        setConfig((prev) => (prev ? { ...prev, lastQrCode: nextQr } : prev));
      }
    }, 4500);
    return () => window.clearInterval(timer);
  }, [config?.connectionStatus, evolutionConfigured, storeSlug, storeId, loadStatus]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || null,
    [conversations, selectedConvId]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedConversation?.id, selectedConversation?.messages.length]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter === 'IA' && (c.completed || c.mode !== 'IA')) return false;
      if (filter === 'PERSONAL' && (c.completed || c.mode !== 'PERSONAL')) return false;
      if (filter === 'COMPLETADO' && !c.completed) return false;
      if (q) {
        const hay = `${c.customerPhone} ${c.customerName || ''} ${c.lastMessagePreview}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [conversations, filter, searchQuery]);

  const upsertConversationInState = (updated: ChatbotConversationDTO) => {
    setConversations((prev) => {
      const others = prev.filter((c) => c.id !== updated.id);
      return [updated, ...others].sort(
        (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
      );
    });
  };

  const handleActivateTrial = async () => {
    setActionBusy(true);
    const res = await activateChatbotTrial(storeSlug, storeId);
    setActionBusy(false);
    if (res.success && res.config) {
      setConfig(res.config);
      setServiceActive(true);
      showToast('Prueba gratuita de 15 días activada');
    } else {
      showToast(res.error || 'No se pudo activar la prueba gratuita', 'error');
    }
  };

  const handleConnectWhatsapp = async () => {
    setActionBusy(true);
    const res = await connectChatbotWhatsapp(storeSlug, storeId);
    setActionBusy(false);
    if (res.success && res.config) {
      setConfig(res.config);
      if (res.config.connectionStatus === 'connected') {
        showToast('WhatsApp conectado');
      }
    } else {
      showToast(res.error || 'No se pudo iniciar la vinculación con Evolution API', 'error');
    }
  };

  const handleDisconnectWhatsapp = async () => {
    setActionBusy(true);
    const res = await disconnectChatbotWhatsapp(storeSlug, storeId);
    setActionBusy(false);
    if (res.success && res.config) {
      setConfig(res.config);
      showToast('WhatsApp desvinculado');
    } else {
      showToast(res.error || 'No se pudo desvincular', 'error');
    }
  };

  const handleSelectConversation = async (conv: ChatbotConversationDTO) => {
    setSelectedConvId(conv.id);
    if (conv.unreadCount > 0) {
      setConversations((prev) =>
        prev.map((c) => (c.id === conv.id ? { ...c, unreadCount: 0 } : c))
      );
      await markConversationRead(conv.id, storeSlug, storeId);
    }
  };

  const handleSwitchMode = async (conv: ChatbotConversationDTO, nextMode: 'IA' | 'PERSONAL') => {
    const res = await changeConversationMode(conv.id, nextMode, storeSlug, storeId);
    if (res.success && res.conversation) {
      upsertConversationInState(res.conversation);
      showToast(
        nextMode === 'PERSONAL'
          ? 'Conversación tomada por la tienda'
          : 'Conversación devuelta a la IA'
      );
    } else {
      showToast(res.error || 'No se pudo cambiar el estado', 'error');
    }
  };

  const handleComplete = async (conv: ChatbotConversationDTO) => {
    const res = await completeConversation(conv.id, storeSlug, storeId);
    if (res.success && res.conversation) {
      upsertConversationInState(res.conversation);
      showToast('Conversación marcada como completada');
    } else {
      showToast(res.error || 'No se pudo completar la conversación', 'error');
    }
  };

  const handleReopen = async (conv: ChatbotConversationDTO) => {
    const res = await reopenConversation(conv.id, storeSlug, storeId);
    if (res.success && res.conversation) {
      upsertConversationInState(res.conversation);
      showToast('Conversación reabierta en modo Personal');
    } else {
      showToast(res.error || 'No se pudo reabrir la conversación', 'error');
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConversation || selectedConversation.completed || !replyDraft.trim() || sendingReply) {
      return;
    }
    const text = replyDraft.trim();
    setSendingReply(true);
    const res = await sendStoreReply(selectedConversation.id, text, storeSlug, storeId);
    setSendingReply(false);
    if (res.success && res.conversation) {
      setReplyDraft('');
      upsertConversationInState(res.conversation);
    } else {
      showToast(res.error || 'No se pudo enviar el mensaje', 'error');
    }
  };

  const handleOpenPaymentModal = async () => {
    setIsPaymentModalOpen(true);
    if (!saasConfig) {
      const cfg = await fetchSaasConfig();
      if (cfg) setSaasConfig(cfg);
    }
  };

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingReceipt(true);
    try {
      const uploaded = await uploadImageToR2(file, 'receipts');
      if (uploaded?.url) {
        setPayReceiptUrl(uploaded.url);
        setPayReceiptName(file.name);
        showToast('Comprobante subido');
      } else {
        showToast('No se pudo subir el comprobante', 'error');
      }
    } catch {
      showToast('Error subiendo el comprobante', 'error');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payReceiptUrl && !payOpCode.trim()) {
      showToast('Adjunta el comprobante o ingresa el código de operación', 'error');
      return;
    }
    setSubmittingPayment(true);
    const res = await submitChatbotPaymentRequest({
      storeSlug,
      storeId,
      amount: Number(payAmount) || 49,
      days: 30,
      receiptUrl: payReceiptUrl || undefined,
      receiptName: payReceiptName || undefined,
      operationCode: payOpCode.trim() || undefined,
      notes: payNotes.trim() || undefined,
    });
    setSubmittingPayment(false);
    if (res.success) {
      setIsPaymentModalOpen(false);
      setPayOpCode('');
      setPayNotes('');
      setPayReceiptUrl('');
      setPayReceiptName('');
      showToast('Comprobante enviado. El equipo de LIDINI activará tu chatbot al verificarlo.');
      void loadStatus(true);
    } else {
      showToast(res.error || 'No se pudo enviar el comprobante', 'error');
    }
  };

  const handleSimulateSend = async (customText?: string) => {
    const text = (customText ?? simInput).trim();
    if (!text || simBusy) return;
    setSimBusy(true);
    const res = await simulateChatbotMessage({
      text,
      phone: simPhone,
      storeSlug,
      storeId,
    });
    setSimBusy(false);
    if (res.success && res.conversation) {
      if (!customText) setSimInput('');
      upsertConversationInState(res.conversation);
      setSelectedConvId(res.conversation.id);
      if (res.createdOrderId) {
        showToast(`Pedido ${res.createdOrderId} creado desde el chatbot`);
        onOrderCreated?.();
      }
    } else {
      showToast(res.error || 'No se pudo simular el mensaje', 'error');
    }
  };

  const renderDeliveryTick = (status: string) => {
    if (status === 'read') {
      return <IoCheckmarkDoneOutline className="w-3.5 h-3.5 text-[#38bdf8]" title="Leído" />;
    }
    if (status === 'delivered') {
      return <IoCheckmarkDoneOutline className="w-3.5 h-3.5 text-slate-400" title="Entregado" />;
    }
    if (status === 'failed') {
      return <IoAlertCircleOutline className="w-3.5 h-3.5 text-rose-500" title="Error de envío" />;
    }
    return <IoCheckmarkOutline className="w-3.5 h-3.5 text-slate-400" title="Enviado" />;
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12">
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
          <div className="h-6 w-56 bg-slate-200 rounded" />
          <div className="h-4 w-80 bg-slate-100 rounded" />
          <div className="h-64 bg-slate-100 rounded-lg" />
        </div>
      </div>
    );
  }

  const daysLeft = getDaysRemaining(config?.serviceExpiresAt || null);
  const isNeverActivated = !config?.trialUsed && !config?.isEnabled && config?.planStatus === 'inactive';
  const isExpiredOrPending =
    !serviceActive && (config?.trialUsed || config?.planStatus === 'expired' || config?.planStatus === 'pending_payment');
  const pendingPayment = paymentRequests.find((r) => r.status === 'pendiente_verificacion');
  const showInbox = config?.connectionStatus === 'connected' || conversations.length > 0;

  return (
    <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-8 animate-fade-in space-y-4">
      {toastMsg && (
        <div
          className={`fixed bottom-5 right-5 z-50 text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg animate-fade-in ${
            toastMsg.type === 'error' ? 'bg-rose-700' : 'bg-[#1e5144]'
          }`}
        >
          {toastMsg.text}
        </div>
      )}

      {/* =================================================================
          ESTADO 0: PRUEBA GRATUITA DE 15 DÍAS SIN ACTIVAR
         ================================================================= */}
      {isNeverActivated && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10 max-w-3xl mx-auto mt-4">
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-[#1e5144] flex items-center justify-center">
              <IoLogoWhatsapp className="w-6 h-6" />
            </div>
            <div className="space-y-2 max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1e5144]">
                Asistente de WhatsApp con IA · Prueba de 15 días
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Atiende tu WhatsApp las 24 horas y toma pedidos automático
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                El bot responde consultas usando tu catálogo real, arma pedidos con variantes y precios de LIDINI, y deriva al equipo cuando un cliente pide hablar con una persona.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full text-left pt-2">
              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
                <p className="text-sm font-semibold text-slate-900">Consultas al instante</p>
                <p className="text-xs text-slate-600 mt-1">
                  Horarios, dirección, medios de pago, stock y precios reales de tu tienda.
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
                <p className="text-sm font-semibold text-slate-900">Pedidos a tu panel</p>
                <p className="text-xs text-slate-600 mt-1">
                  Recoge opciones, entrega y dirección; crea el pedido con número de orden.
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
                <p className="text-sm font-semibold text-slate-900">Control total</p>
                <p className="text-xs text-slate-600 mt-1">
                  Toma cualquier chat en Personal con un clic o devuélvelo a la IA cuando quieras.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleActivateTrial}
                className="bg-[#1e5144] hover:bg-[#163d33] disabled:opacity-60 text-white font-semibold text-sm px-6 py-2.5 rounded-lg inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
              >
                <IoSparklesOutline className="w-4 h-4" />
                <span>{actionBusy ? 'Activando...' : 'Activar prueba gratuita (15 días)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                className="border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm px-4 py-2.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <IoHelpCircleOutline className="w-4 h-4" />
                <span>Ver guía del chatbot</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          AVISO DE PRUEBA / SERVICIO VENCIDO O PAGO EN VERIFICACIÓN
         ================================================================= */}
      {isExpiredOrPending && (
        <div className="bg-white border border-amber-300 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <IoTimeOutline className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {pendingPayment
                  ? 'Comprobante enviado — en verificación'
                  : 'Tu prueba o servicio del chatbot venció'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              {pendingPayment
                ? 'El equipo de LIDINI está verificando tu pago. Apenas se apruebe, el bot volverá a responder automáticamente.'
                : 'El bot dejó de responder automáticamente y no envía avisos de pedido, pero los mensajes de tus clientes siguen llegando a la bandeja para responderlos manualmente.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenPaymentModal}
              className="bg-[#1e5144] hover:bg-[#163d33] text-white text-xs sm:text-sm font-semibold px-4 py-2 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
            >
              {pendingPayment ? 'Enviar otro comprobante' : 'Abonar servicio y enviar comprobante'}
            </button>
          </div>
        </div>
      )}

      {/* =================================================================
          CONEXIÓN EVOLUTION API (DESCONECTADO / CONECTANDO / QR)
         ================================================================= */}
      {!isNeverActivated && serviceActive && config?.connectionStatus !== 'connected' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col items-center text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            {config?.hasConnectedBefore ? 'WhatsApp desconectado' : 'Conecta tu bot · Evolution API'}
            {daysLeft !== null && ` · ${daysLeft} días restantes`}
          </p>

          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight mb-2">
            Vincula el WhatsApp de {storeName}
          </h2>

          <p className="text-sm text-slate-600 max-w-lg leading-relaxed mb-5">
            Escanea el código QR desde WhatsApp en el teléfono dedicado de la tienda. Mientras esté vinculado, el bot responderá en vivo y enviará avisos de estado de pedido.
          </p>

          {!evolutionConfigured && (
            <div className="max-w-lg w-full mb-5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-left text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-800">Servidor Evolution API pendiente de credenciales</p>
              <p>
                Configura <span className="font-mono">EVOLUTION_API_URL</span> y <span className="font-mono">EVOLUTION_API_KEY</span> en las variables de entorno del servidor para generar códigos QR reales. Mientras tanto, podés probar todo el motor de IA y pedidos con el simulador integrado.
              </p>
            </div>
          )}

          {config?.connectionStatus === 'disconnected' && (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConnectWhatsapp}
                className="bg-[#1e5144] hover:bg-[#163d33] disabled:opacity-60 text-white font-semibold text-sm px-5 py-2.5 rounded-lg inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
              >
                <IoLogoWhatsapp className="w-4 h-4" />
                <span>
                  {actionBusy
                    ? 'Conectando...'
                    : config?.hasConnectedBefore
                      ? 'Volver a vincular'
                      : 'Vincular WhatsApp'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsSimulatorOpen(true)}
                className="border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm px-4 py-2.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <IoFlaskOutline className="w-4 h-4" />
                <span>Probar bot en simulador</span>
              </button>

              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                className="text-sm font-medium text-[#1e5144] hover:underline inline-flex items-center gap-1.5 px-2 py-2 cursor-pointer whitespace-nowrap"
              >
                <IoHelpCircleOutline className="w-4 h-4" />
                <span>Ver guía</span>
              </button>
            </div>
          )}

          {config?.connectionStatus === 'connecting' && (
            <div className="flex flex-col items-center gap-2.5 py-4">
              <div className="w-7 h-7 border-[2.5px] border-[#1e5144]/20 border-t-[#1e5144] rounded-full animate-spin" />
              <span className="text-xs text-slate-500 font-medium">
                Creando sesión en Evolution API...
              </span>
            </div>
          )}

          {config?.connectionStatus === 'qr' && (
            <div className="flex flex-col items-center space-y-5 w-full max-w-md pt-2">
              <div className="bg-white border border-slate-200 rounded-xl p-4 inline-flex items-center justify-center">
                {qrImageUrl ? (
                  <img
                    src={qrImageUrl}
                    alt="Código QR para vincular WhatsApp con Evolution API"
                    className="w-56 h-56 object-contain select-none"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center">
                    <div className="w-7 h-7 border-[2.5px] border-[#1e5144]/20 border-t-[#1e5144] rounded-full animate-spin" />
                  </div>
                )}
              </div>

              <ol className="text-left text-sm text-slate-700 space-y-1.5">
                <li>1. Abre WhatsApp en el teléfono de la tienda.</li>
                <li>2. Toca Menú o Configuración → Dispositivos vinculados → Vincular un dispositivo.</li>
                <li>3. Apunta la cámara a este código (se renueva automáticamente).</li>
              </ol>

              <div className="flex flex-wrap items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={handleConnectWhatsapp}
                  className="text-xs font-semibold text-[#1e5144] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <IoRefreshOutline className="w-3.5 h-3.5" />
                  <span>Actualizar QR</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectWhatsapp}
                  className="text-xs text-slate-500 hover:text-rose-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => setIsSimulatorOpen(true)}
                  className="text-xs font-semibold text-slate-700 hover:text-[#1e5144] inline-flex items-center gap-1 cursor-pointer"
                >
                  <IoFlaskOutline className="w-3.5 h-3.5" />
                  <span>Probar en simulador</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          BANDEJA DE CONVERSACIONES (CONECTADO O CON HISTORIAL)
         ================================================================= */}
      {!isNeverActivated && showInbox && (
        <div className="space-y-2.5">
          {/* Barra de acciones superior */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
            <div className="flex items-center gap-2 text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-slate-900">
                {config?.connectionStatus === 'connected'
                  ? `WhatsApp conectado${config.connectedPhone ? ` (+${config.connectedPhone})` : ''}`
                  : 'Bandeja de chats'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {serviceActive
                  ? `${config?.planStatus === 'trial' ? 'Prueba gratuita' : 'Servicio activo'}${
                      daysLeft !== null ? ` (${daysLeft} días restantes)` : ''
                    }`
                  : 'Servicio vencido (solo lectura/respuesta manual)'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsSimulatorOpen(true)}
                className="text-xs font-semibold text-slate-700 hover:text-[#1e5144] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <IoFlaskOutline className="w-4 h-4" />
                <span>Probar bot</span>
              </button>
              {config?.connectionStatus === 'connected' && (
                <button
                  type="button"
                  onClick={handleDisconnectWhatsapp}
                  className="text-xs text-slate-500 hover:text-rose-600 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Desvincular
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                className="text-xs font-medium text-[#1e5144] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <IoHelpCircleOutline className="w-4 h-4" />
                <span>Ver guía del chatbot</span>
              </button>
            </div>
          </div>

          {/* Contenedor dividido en 2 columnas */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col md:flex-row min-h-[480px] h-[calc(100dvh-195px)] md:h-[calc(100vh-225px)] max-h-[720px]">
            {/* Columna izquierda: Lista de conversaciones */}
            <aside
              className={`w-full md:w-[300px] lg:w-[320px] border-b md:border-b-0 md:border-r border-slate-200 flex-col bg-white shrink-0 ${
                selectedConversation ? 'hidden md:flex' : 'flex flex-1 md:flex-none'
              }`}
            >
              {/* Buscador y filtros */}
              <div className="p-2.5 border-b border-slate-200 space-y-2 shrink-0">
                <div className="relative">
                  <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar teléfono o mensaje..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800 outline-none focus:border-[#1e5144]"
                  />
                </div>
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'IA', label: 'IA' },
                      { id: 'PERSONAL', label: 'Personal' },
                      { id: 'COMPLETADO', label: 'Completado' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`flex-1 py-1 px-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        filter === item.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {filteredConversations.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
                    <p className="text-xs text-slate-400">
                      {conversations.length === 0
                        ? 'Aún no hay conversaciones. Cuando un cliente escriba a tu WhatsApp aparecerá aquí.'
                        : 'Ninguna conversación coincide con este filtro.'}
                    </p>
                    {conversations.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setIsSimulatorOpen(true)}
                        className="text-xs font-semibold text-[#1e5144] hover:underline cursor-pointer"
                      >
                        Probar conversación de ejemplo
                      </button>
                    )}
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const isSelected = selectedConversation?.id === conv.id;
                    const unreadCount = !conv.completed ? conv.unreadCount || 0 : 0;
                    const stateLabel = conv.completed
                      ? 'Completado'
                      : conv.mode === 'IA'
                        ? 'IA'
                        : 'Personal';
                    const stateColor = conv.completed
                      ? 'text-emerald-700'
                      : conv.mode === 'IA'
                        ? 'text-blue-700'
                        : 'text-amber-700';

                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => handleSelectConversation(conv)}
                        className={`w-full text-left px-3.5 py-3 border-b border-slate-100 transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#edf7f1]' : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-sm font-semibold text-slate-900 tabular-nums truncate">
                            {conv.customerName ? `${conv.customerName} · ${conv.customerPhone}` : conv.customerPhone}
                          </span>
                          <span className="text-xs text-slate-400 tabular-nums shrink-0">
                            {formatListDate(conv.lastMessageAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500 truncate flex-1">
                            {conv.lastMessagePreview || 'Sin mensajes'}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`text-xs font-semibold ${stateColor}`}>
                              {stateLabel}
                            </span>
                            {unreadCount > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#dc2626] text-white text-xs font-bold inline-flex items-center justify-center tabular-nums">
                                {unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Columna derecha: Hilo de conversación */}
            <section
              className={`flex-1 flex flex-col bg-white min-w-0 ${
                !selectedConversation ? 'hidden md:flex' : 'flex'
              }`}
            >
              {!selectedConversation ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <p className="text-sm text-slate-500">
                    Selecciona una conversación para leer el historial o responder
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsSimulatorOpen(true)}
                    className="text-xs font-semibold text-[#1e5144] hover:underline cursor-pointer"
                  >
                    Abrir simulador de prueba del chatbot
                  </button>
                </div>
              ) : (
                <>
                  {/* Cabecera */}
                  <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 sm:gap-3 shrink-0">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setSelectedConvId(null)}
                        className="md:hidden p-1.5 -ml-1 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                        title="Volver a conversaciones"
                      >
                        <IoArrowBackOutline className="w-4 h-4" />
                      </button>
                      <div className="min-w-0">
                        <div className="text-sm sm:text-base font-bold text-slate-900 leading-tight tabular-nums truncate">
                          {selectedConversation.customerName || `+${selectedConversation.customerPhone}`}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 tabular-nums">
                          <span>+{selectedConversation.customerPhone}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              selectedConversation.completed
                                ? 'text-emerald-700'
                                : selectedConversation.mode === 'IA'
                                  ? 'text-blue-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {selectedConversation.completed
                              ? 'Completado (nadie responde)'
                              : selectedConversation.mode === 'IA'
                                ? 'IA (responde el bot)'
                                : 'Personal (responde la tienda)'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      {selectedConversation.completed ? (
                        <button
                          type="button"
                          onClick={() => handleReopen(selectedConversation)}
                          className="bg-[#d96218] hover:bg-[#c25412] text-white text-xs font-semibold px-3 py-1.5 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                        >
                          Reabrir (Personal)
                        </button>
                      ) : (
                        <>
                          {selectedConversation.mode === 'IA' ? (
                            <button
                              type="button"
                              onClick={() => handleSwitchMode(selectedConversation, 'PERSONAL')}
                              className="bg-[#d96218] hover:bg-[#c25412] text-white text-xs font-semibold px-3 py-1.5 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                            >
                              Atender yo
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSwitchMode(selectedConversation, 'IA')}
                              className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold px-3 py-1.5 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                            >
                              Devolver a la IA
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleComplete(selectedConversation)}
                            className="border border-slate-300 text-slate-700 hover:bg-slate-50 bg-white text-xs font-semibold px-3 py-1.5 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                          >
                            Completar
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Mensajes */}
                  <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-3 bg-[#f8fafc]">
                    {selectedConversation.messages.map((msg) => {
                      if (msg.sender === 'client') {
                        return (
                          <div key={msg.id} className="flex justify-start">
                            <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 max-w-[85%] sm:max-w-[78%]">
                              <p className="text-sm text-slate-800 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                {msg.text}
                              </p>
                              <div className="text-xs text-slate-400 text-right mt-1 tabular-nums">
                                {formatShortDate(msg.createdAt)}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      if (msg.sender === 'bot') {
                        return (
                          <div key={msg.id} className="flex justify-end">
                            <div className="bg-[#e9edf2] text-slate-800 rounded-xl px-3.5 py-2.5 max-w-[85%] sm:max-w-[78%]">
                              <div className="text-xs font-semibold text-slate-600 flex items-center gap-1 mb-1">
                                <span aria-hidden="true">🤖</span>
                                <span>Bot</span>
                              </div>
                              <p className="text-sm text-slate-800 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                {msg.text}
                              </p>
                              <div className="text-xs text-slate-500 text-right mt-1 flex items-center justify-end gap-1 tabular-nums">
                                <span>{formatShortDate(msg.createdAt)}</span>
                                {renderDeliveryTick(msg.deliveryStatus)}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={msg.id} className="flex justify-end">
                          <div className="bg-[#1e5144] text-white rounded-xl px-3.5 py-2.5 max-w-[85%] sm:max-w-[78%]">
                            <div className="text-xs font-semibold text-emerald-100/90 mb-0.5">
                              Tienda
                            </div>
                            <p className="text-sm text-white whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                              {msg.text}
                            </p>
                            <div className="text-xs text-emerald-100/80 text-right mt-1 flex items-center justify-end gap-1 tabular-nums">
                              <span>{formatShortDate(msg.createdAt)}</span>
                              {renderDeliveryTick(msg.deliveryStatus)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Barra inferior */}
                  {selectedConversation.completed ? (
                    <div className="px-4 py-3.5 border-t border-slate-200 bg-white text-xs sm:text-sm text-slate-500 shrink-0">
                      Este chat está completado. Reábrelo en Personal o espera a que el cliente vuelva a escribir.
                    </div>
                  ) : (
                    <form
                      onSubmit={handleSendReply}
                      className="p-2.5 sm:p-3 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0"
                    >
                      <input
                        type="text"
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder="Escribí una respuesta como la tienda..."
                        className="flex-1 min-w-0 border border-slate-200 rounded-md px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 outline-none focus:border-[#1e5144] transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!replyDraft.trim() || sendingReply}
                        className={`px-4 py-2 rounded-md font-semibold text-xs sm:text-sm text-white inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap ${
                          replyDraft.trim() && !sendingReply
                            ? 'bg-[#1e5144] hover:bg-[#163d33] cursor-pointer'
                            : 'bg-[#9db2ac] cursor-not-allowed'
                        }`}
                      >
                        <IoSendOutline className="w-3.5 h-3.5" />
                        <span>{sendingReply ? 'Enviando...' : 'Enviar'}</span>
                      </button>
                    </form>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      )}

      {/* =================================================================
          MODAL SIMULADOR DE PRUEBA DEL BOT
         ================================================================= */}
      {isSimulatorOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl max-w-lg w-full p-5 sm:p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Probar chatbot con tu catálogo real</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Envía mensajes como un cliente y verifica respuestas, opciones, horarios y creación de pedidos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSimulatorOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Teléfono simulado del cliente
              </label>
              <input
                type="text"
                value={simPhone}
                onChange={(e) => setSimPhone(e.target.value)}
                className="w-full border border-slate-200 rounded-md px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#1e5144] tabular-nums"
                placeholder="51999000111"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Mensajes rápidos</p>
              <div className="flex flex-wrap gap-1.5">
                {['Hola', '1', '3', '2', 'Quiero finalizar mi pedido', 'Sí, confirmo'].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={simBusy}
                    onClick={() => handleSimulateSend(sample)}
                    className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer transition-colors"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSimulateSend();
              }}
              className="flex items-center gap-2 pt-1"
            >
              <input
                type="text"
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                placeholder="Ej: Quiero una hamburguesa clásica..."
                className="flex-1 border border-slate-200 rounded-md px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#1e5144]"
              />
              <button
                type="submit"
                disabled={!simInput.trim() || simBusy}
                className="px-4 py-2 bg-[#1e5144] hover:bg-[#163d33] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-md cursor-pointer whitespace-nowrap"
              >
                {simBusy ? 'Procesando...' : 'Enviar prueba'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================
          MODAL ENVIAR COMPROBANTE DE PAGO (CUANDO VENCE LA PRUEBA/SERVICIO)
         ================================================================= */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <form
            onSubmit={handleSubmitPayment}
            className="bg-white rounded-xl max-w-md w-full p-5 sm:p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Abonar servicio del Chatbot</h3>
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            {saasConfig && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-slate-900">Datos de pago LIDINI (30 días de servicio):</p>
                {saasConfig.yapeEnabled && (
                  <p>
                    Yape: <span className="font-semibold">{saasConfig.yapePhone}</span> ({saasConfig.yapeHolderName})
                  </p>
                )}
                {saasConfig.transferEnabled && (
                  <p>
                    {saasConfig.bankName}: <span className="font-semibold">{saasConfig.bankAccountNumber}</span> · CCI {saasConfig.bankCci}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Monto abonado</label>
                <input
                  type="number"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full border border-slate-200 rounded-md px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#1e5144] tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Código de operación</label>
                <input
                  type="text"
                  value={payOpCode}
                  onChange={(e) => setPayOpCode(e.target.value)}
                  placeholder="Ej: 123456"
                  className="w-full border border-slate-200 rounded-md px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#1e5144]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Comprobante (imagen)</label>
              <label className="flex items-center justify-center gap-2 border border-dashed border-slate-300 rounded-lg p-3 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer">
                <IoCloudUploadOutline className="w-4 h-4 text-[#1e5144]" />
                <span>
                  {uploadingReceipt
                    ? 'Subiendo comprobante...'
                    : payReceiptName
                      ? `Adjunto: ${payReceiptName}`
                      : 'Seleccionar imagen del comprobante'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleReceiptFileChange}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notas (opcional)</label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Detalle adicional del pago"
                className="w-full border border-slate-200 rounded-md px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#1e5144]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingPayment || uploadingReceipt}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1e5144] hover:bg-[#163d33] disabled:opacity-60 rounded-md cursor-pointer"
              >
                {submittingPayment ? 'Enviando...' : 'Enviar comprobante'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================
          MODAL GUÍA DEL CHATBOT
         ================================================================= */}
      {isGuideOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-5 sm:p-6 shadow-xl border border-slate-200 space-y-4 text-sm text-slate-700">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Guía rápida del Chatbot de WhatsApp</h3>
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-slate-900">1. Qué tiene que estar cargado en tu tienda</h4>
              <p className="text-xs leading-relaxed text-slate-600">
                El bot nunca inventa precios ni stock: todo sale de tu panel. Carga productos con precio y categoría, descripciones claras, opciones obligatorias/opcionales con sus límites, horarios de atención, dirección, medios de pago y campos de checkout.
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-slate-900">2. Estados de cada conversación</h4>
              <ul className="text-xs space-y-1.5 text-slate-600 list-disc pl-4">
                <li>
                  <strong className="text-slate-800">IA:</strong> El bot atiende, arma el carrito (vigente por 24 horas) y crea pedidos tras un «sí» explícito.
                </li>
                <li>
                  <strong className="text-slate-800">Personal:</strong> La tienda responde desde el panel. Al escribir o presionar «Atender yo» pasa a Personal.
                </li>
                <li>
                  <strong className="text-slate-800">Completado:</strong> Conversación terminada. Se vuelve a IA automáticamente si el cliente vuelve a escribir.
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-slate-900">3. Avisos automáticos y protecciones</h4>
              <ul className="text-xs space-y-1.5 text-slate-600 list-disc pl-4">
                <li>Al cambiar el estado del pedido a Confirmado, Enviado, Entregado, Rechazado o Cancelado, el cliente recibe un aviso automático por WhatsApp.</li>
                <li>El bot no confirma pedidos con la tienda cerrada ni por debajo del pedido mínimo.</li>
                <li>Si un cliente envía más de 20 mensajes por minuto o un mensaje llega con más de 10 minutos de atraso, queda guardado pero el bot no responde automáticamente.</li>
              </ul>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="px-4 py-2 bg-[#1e5144] hover:bg-[#163d33] text-white text-xs font-semibold rounded-md cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
