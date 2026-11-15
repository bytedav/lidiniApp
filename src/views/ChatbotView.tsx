import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  IoLogoWhatsapp,
  IoHelpCircleOutline,
  IoCheckmarkOutline,
  IoCheckmarkDoneOutline,
  IoArrowBackOutline,
  IoCloseOutline,
  IoAlertCircleOutline,
} from 'react-icons/io5';
import { StoreSettings } from '../types';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  ChatbotConfigDTO,
  ChatbotConversationDTO,
  ChatbotMessageDTO,
  ChatbotRealtimeEvent,
  changeConversationMode,
  completeConversation,
  connectChatbotWhatsapp,
  fetchChatbotStatus,
  markConversationRead,
  pollChatbotQr,
  reopenConversation,
  sendStoreReply,
  subscribeChatbotEvents,
} from '../services/chatbotService';

interface ChatbotViewProps {
  settings: StoreSettings;
  onOrderCreated?: () => void;
}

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

function StatusTag({ mode, completed }: { mode: 'IA' | 'PERSONAL'; completed: boolean }) {
  if (completed) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#bbf7d0] text-[#15803d] text-[10px] font-bold uppercase tracking-wide shrink-0">
        COMPLETADO
      </span>
    );
  }
  if (mode === 'IA') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#e0f2fe] text-[#0369a1] text-[10px] font-bold uppercase tracking-wide shrink-0">
        IA
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#fef3c7] text-[#b45309] text-[10px] font-bold uppercase tracking-wide shrink-0">
      PERSONAL
    </span>
  );
}

export const ChatbotView: React.FC<ChatbotViewProps> = ({ settings }) => {
  const storeSlug = settings.username?.trim() || '';
  const storeId = settings.id || '';

  const [loading, setLoading] = useState(true);
  const [evolutionConfigured, setEvolutionConfigured] = useState(false);
  const [config, setConfig] = useState<ChatbotConfigDTO | null>(null);
  const [conversations, setConversations] = useState<ChatbotConversationDTO[]>([]);

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sseConnected, setSseConnected] = useState(false);

  const [qrImageUrl, setQrImageUrl] = useState<string>('');
  const [connectingNow, setConnectingNow] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Modals
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const selectedConvIdRef = useRef<string | null>(null);
  selectedConvIdRef.current = selectedConvId;

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ text, type });
    window.setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  }, []);

  const sortConversationsByRecent = useCallback((list: ChatbotConversationDTO[]) => {
    return [...list].sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );
  }, []);

  const applyConversationPatch = useCallback(
    (convId: string, patch: Partial<ChatbotConversationDTO>) => {
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.id === convId);
        if (idx === -1) return prev;
        const next = [...prev];
        next[idx] = { ...next[idx], ...patch };
        return patch.lastMessageAt ? sortConversationsByRecent(next) : next;
      });
    },
    [sortConversationsByRecent]
  );

  const appendOrReconcileMessage = useCallback(
    (
      convId: string,
      incomingMsg: ChatbotMessageDTO,
      patch?: Partial<ChatbotConversationDTO>,
      replaceTempId?: string
    ) => {
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.id === convId);
        if (idx === -1) {
          const newConv: ChatbotConversationDTO = {
            id: convId,
            storeId: storeId,
            customerPhone: patch?.customerPhone || '',
            customerName: patch?.customerName ?? null,
            mode: patch?.mode || 'IA',
            completed: Boolean(patch?.completed),
            unreadCount: patch?.unreadCount ?? (incomingMsg.sender === 'client' ? 1 : 0),
            lastMessageAt: patch?.lastMessageAt || incomingMsg.createdAt,
            lastMessagePreview: patch?.lastMessagePreview || incomingMsg.text.replace(/\n+/g, ' ').slice(0, 140),
            messages: [incomingMsg],
          };
          return sortConversationsByRecent([newConv, ...prev]);
        }

        const existing = prev[idx];
        let nextMessages = [...existing.messages];

        if (replaceTempId) {
          const tempIdx = nextMessages.findIndex((m) => m.id === replaceTempId);
          const alreadyHasReal = nextMessages.some((m) => m.id === incomingMsg.id);
          if (tempIdx !== -1 && alreadyHasReal) {
            // SSE already delivered the persisted message; remove the temp duplicate
            nextMessages = nextMessages.filter((m) => m.id !== replaceTempId);
          } else if (tempIdx !== -1) {
            nextMessages[tempIdx] = incomingMsg;
          } else if (!alreadyHasReal) {
            nextMessages.push(incomingMsg);
          }
        } else {
          const exactIdx = nextMessages.findIndex((m) => m.id === incomingMsg.id);
          if (exactIdx !== -1) {
            nextMessages[exactIdx] = incomingMsg;
          } else {
            // If SSE delivers a store message right before our HTTP /reply resolves, match & upgrade matching temp-* bubble
            const incomingTs = new Date(incomingMsg.createdAt).getTime() || Date.now();
            const optimisticIdx =
              incomingMsg.sender === 'store'
                ? nextMessages.findIndex(
                    (m) =>
                      m.id.startsWith('temp-') &&
                      m.sender === 'store' &&
                      m.text === incomingMsg.text &&
                      Math.abs(incomingTs - (new Date(m.createdAt).getTime() || incomingTs)) < 15000
                  )
                : -1;
            if (optimisticIdx !== -1) {
              nextMessages[optimisticIdx] = incomingMsg;
            } else {
              nextMessages.push(incomingMsg);
            }
          }
        }

        const updatedConv: ChatbotConversationDTO = {
          ...existing,
          ...(patch || {}),
          messages: nextMessages,
        };
        const rest = prev.filter((c) => c.id !== convId);
        return sortConversationsByRecent([updatedConv, ...rest]);
      });
    },
    [sortConversationsByRecent, storeId]
  );

  const loadStatus = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      const res = await fetchChatbotStatus(storeSlug, storeId);
      if (res && res.success) {
        setEvolutionConfigured(Boolean(res.evolutionConfigured));
        setConfig(res.config);
        setConversations(res.conversations || []);
      }
      if (!silent) setLoading(false);
    },
    [storeSlug, storeId]
  );

  useEffect(() => {
    void loadStatus(false);
  }, [loadStatus]);

  // Real-time Server-Sent Events stream for instant incoming/outgoing messages (<10ms)
  useEffect(() => {
    if (!storeId && !storeSlug) return;
    return subscribeChatbotEvents({
      storeSlug,
      storeId,
      onConnectionChange: setSseConnected,
      onEvent: (event: ChatbotRealtimeEvent) => {
        if (event.type === 'message:created') {
          const isCurrentlyViewing = selectedConvIdRef.current === event.conversationId;
          const patch: Partial<ChatbotConversationDTO> = {
            ...(event.conversationPatch || {}),
            ...(isCurrentlyViewing && event.message.sender === 'client' ? { unreadCount: 0 } : {}),
          };
          appendOrReconcileMessage(event.conversationId, event.message, patch);
          if (isCurrentlyViewing && event.message.sender === 'client') {
            void markConversationRead(event.conversationId, storeSlug, storeId);
          }
        } else if (event.type === 'message:status') {
          setConversations((prev) =>
            prev.map((conv) => {
              if (event.conversationId && conv.id !== event.conversationId) return conv;
              let changed = false;
              const nextMsgs = conv.messages.map((m) => {
                const matchById = event.messageId && m.id === event.messageId;
                const matchByExt =
                  event.externalMessageId && m.externalMessageId === event.externalMessageId;
                if (matchById || matchByExt) {
                  changed = true;
                  return { ...m, deliveryStatus: event.deliveryStatus };
                }
                return m;
              });
              return changed ? { ...conv, messages: nextMsgs } : conv;
            })
          );
        } else if (event.type === 'conversation:updated') {
          applyConversationPatch(event.conversationId, event.patch);
        } else if (event.type === 'config:updated') {
          setConfig((prev) => (prev ? { ...prev, ...event.config } : event.config));
        }
      },
    });
  }, [storeId, storeSlug, appendOrReconcileMessage, applyConversationPatch]);

  // Safety background sync fallback (slow when SSE is healthy, quick 4s fallback if SSE drops)
  useLiveSync({
    enabled: Boolean(storeId),
    channelName: `chatbot-sync-${storeId || storeSlug || 'default'}`,
    tables: storeId
      ? [
          { table: 'chatbot_configs', filter: `storeId=eq.${storeId}` },
          { table: 'chatbot_conversations', filter: `storeId=eq.${storeId}` },
        ]
      : [],
    onSync: () => loadStatus(true),
    syncOnMount: false,
    pollMs: sseConnected ? 25000 : 4000,
    safetyPollMs: 30000,
    debounceMs: 300,
  });

  useEffect(() => {
    if (!isGuideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsGuideOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isGuideOpen]);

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

  const upsertConversationInState = (updated: ChatbotConversationDTO) => {
    setConversations((prev) => {
      const others = prev.filter((c) => c.id !== updated.id);
      return [updated, ...others].sort(
        (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
      );
    });
  };

  const handleConnectWhatsapp = async () => {
    setConnectingNow(true);
    const res = await connectChatbotWhatsapp(storeSlug, storeId);
    setConnectingNow(false);
    if (res.success && res.config) {
      setConfig(res.config);
      if (res.config.connectionStatus === 'connected') {
        showToast('WhatsApp conectado');
      }
    } else {
      showToast(res.error || 'No se pudo iniciar la vinculación con WhatsApp', 'error');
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
    const prevMode = conv.mode;
    applyConversationPatch(conv.id, { mode: nextMode, unreadCount: 0 });
    const res = await changeConversationMode(conv.id, nextMode, storeSlug, storeId);
    if (res.success) {
      if (res.conversation) {
        upsertConversationInState(res.conversation);
      } else if (res.conversationPatch) {
        applyConversationPatch(conv.id, res.conversationPatch);
      }
      showToast(
        nextMode === 'PERSONAL'
          ? 'Conversación tomada por la tienda'
          : 'Conversación devuelta a la IA'
      );
    } else {
      applyConversationPatch(conv.id, { mode: prevMode });
      showToast(res.error || 'No se pudo cambiar el estado', 'error');
    }
  };

  const handleComplete = async (conv: ChatbotConversationDTO) => {
    applyConversationPatch(conv.id, { completed: true, unreadCount: 0 });
    const res = await completeConversation(conv.id, storeSlug, storeId);
    if (res.success) {
      if (res.conversation) {
        upsertConversationInState(res.conversation);
      } else if (res.conversationPatch) {
        applyConversationPatch(conv.id, res.conversationPatch);
      }
      showToast('Conversación marcada como completada');
    } else {
      applyConversationPatch(conv.id, { completed: false });
      showToast(res.error || 'No se pudo completar la conversación', 'error');
    }
  };

  const handleReopen = async (conv: ChatbotConversationDTO) => {
    applyConversationPatch(conv.id, { completed: false, mode: 'PERSONAL', unreadCount: 0 });
    const res = await reopenConversation(conv.id, storeSlug, storeId);
    if (res.success) {
      if (res.conversation) {
        upsertConversationInState(res.conversation);
      } else if (res.conversationPatch) {
        applyConversationPatch(conv.id, res.conversationPatch);
      }
      showToast('Conversación reabierta en modo Personal');
    } else {
      applyConversationPatch(conv.id, { completed: true, mode: conv.mode });
      showToast(res.error || 'No se pudo reabrir la conversación', 'error');
    }
  };

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConversation || selectedConversation.completed || !replyDraft.trim()) {
      return;
    }

    const convId = selectedConversation.id;
    const text = replyDraft.trim();
    const nowIso = new Date().toISOString();
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const optimisticMessage: ChatbotMessageDTO = {
      id: tempId,
      conversationId: convId,
      sender: 'store',
      text,
      externalMessageId: null,
      deliveryStatus: 'sent',
      createdAt: nowIso,
    };

    // 0ms optimistic render & immediately unlock input for rapid consecutive replies
    setReplyDraft('');
    appendOrReconcileMessage(convId, optimisticMessage, {
      mode: 'PERSONAL',
      unreadCount: 0,
      lastMessageAt: nowIso,
      lastMessagePreview: text.replace(/\n+/g, ' ').slice(0, 140),
    });

    void sendStoreReply(convId, text, storeSlug, storeId)
      .then((res) => {
        if (res.success && res.message) {
          appendOrReconcileMessage(convId, res.message, res.conversationPatch, tempId);
        } else if (res.success && res.conversation) {
          upsertConversationInState(res.conversation);
        } else {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === tempId ? { ...m, deliveryStatus: 'failed' } : m
                    ),
                  }
                : c
            )
          );
          showToast(res.error || 'No se pudo enviar el mensaje', 'error');
        }
      })
      .catch(() => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === tempId ? { ...m, deliveryStatus: 'failed' } : m
                  ),
                }
              : c
          )
        );
        showToast('No se pudo enviar el mensaje', 'error');
      });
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

  const effectiveConnectionStatus = connectingNow
    ? 'connecting'
    : config?.connectionStatus || 'disconnected';

  const isLinkingScreen = effectiveConnectionStatus !== 'connected';
  const showInbox = effectiveConnectionStatus === 'connected';

  return (
    <div
      className={`w-full max-w-7xl mx-auto animate-fade-in ${
        showInbox
          ? 'px-0 md:px-6 lg:px-8 pt-0 md:pt-3 pb-0 md:pb-5 flex-1 flex flex-col min-h-0 overflow-hidden'
          : 'px-2.5 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-8 space-y-4 overflow-y-auto'
      }`}
    >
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
          CONEXIÓN WHATSAPP (DESCONECTADO / CONECTANDO / QR)
         ================================================================= */}
      {isLinkingScreen && (
        <div className="pt-8 pb-12 px-4 flex flex-col items-center text-center">
          <span
            className={`inline-block rounded-full px-3.5 py-1 text-[11px] font-bold tracking-wider uppercase mb-3 ${
              effectiveConnectionStatus === 'disconnected'
                ? 'bg-[#fde2e2] text-[#b91c1c]'
                : 'bg-[#fef3c7] text-[#92400e]'
            }`}
          >
            WHATSAPP DESCONECTADO
          </span>

          <h2 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight mb-2.5">
            Vincula el WhatsApp de tu tienda
          </h2>

          <p className="text-sm sm:text-[15px] text-slate-500 max-w-lg leading-relaxed mb-7">
            Escanea el código QR con el teléfono de la tienda para que el bot empiece (o vuelva) a responder los mensajes.
          </p>

          {effectiveConnectionStatus === 'disconnected' && (
            <button
              type="button"
              disabled={connectingNow}
              onClick={handleConnectWhatsapp}
              className="bg-[#1d4e3e] hover:bg-[#163d33] disabled:opacity-60 text-white font-semibold text-sm sm:text-[15px] px-7 py-3 rounded-full inline-flex items-center gap-2.5 cursor-pointer transition-colors shadow-xs whitespace-nowrap"
            >
              <IoLogoWhatsapp className="w-5 h-5" />
              <span>
                {config?.hasConnectedBefore ? 'Volver a vincular' : 'Vincular WhatsApp'}
              </span>
            </button>
          )}

          {effectiveConnectionStatus === 'connecting' && (
            <div className="flex flex-col items-center gap-3 py-2">
              <div className="w-7 h-7 border-[2.5px] border-slate-200 border-t-[#1d4e3e] rounded-full animate-spin" />
              <span className="text-sm text-slate-500">
                Preparando la conexión...
              </span>
            </div>
          )}

          {effectiveConnectionStatus === 'qr' && (
            <div className="flex flex-col items-center w-full max-w-md">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 inline-flex items-center justify-center mb-6">
                {qrImageUrl ? (
                  <img
                    src={qrImageUrl}
                    alt="Código QR para vincular WhatsApp"
                    className="w-56 h-56 object-contain select-none"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center">
                    <div className="w-7 h-7 border-[2.5px] border-slate-200 border-t-[#1d4e3e] rounded-full animate-spin" />
                  </div>
                )}
              </div>

              <ol className="text-left text-sm text-slate-700 space-y-1.5 mb-5">
                <li>1. Abre WhatsApp en el teléfono de la tienda.</li>
                <li>2. Toca Menú o Configuración → Dispositivos vinculados → Vincular un dispositivo.</li>
                <li>3. Apunta la cámara a este código.</li>
              </ol>

              <p className="text-xs text-slate-400 mb-4">
                Esperando el escaneo... el código se renueva solo.
              </p>

              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                className="text-xs sm:text-sm font-medium text-[#1e5144] hover:underline inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <IoHelpCircleOutline className="w-4 h-4" />
                <span>Ver guía del chatbot</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          BANDEJA DE CONVERSACIONES
         ================================================================= */}
      {showInbox && (
        <div className="flex-1 flex flex-col min-h-0 md:space-y-2.5">
          {/* Enlace superior derecho de guía */}
          <div
            className={`justify-end px-3 py-2 md:px-0.5 md:py-0 shrink-0 ${
              selectedConversation ? 'hidden md:flex' : 'flex'
            }`}
          >
            <button
              type="button"
              onClick={() => setIsGuideOpen(true)}
              className="text-xs font-medium text-[#1e5144] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <IoHelpCircleOutline className="w-4 h-4" />
              <span>Ver guía del chatbot</span>
            </button>
          </div>

          {/* Contenedor dividido en 2 columnas */}
          <div className="flex-1 min-h-0 bg-white border-t md:border border-slate-200 rounded-none md:rounded-xl overflow-hidden flex flex-col md:flex-row">
            {/* Columna izquierda: Lista de conversaciones */}
            <aside
              className={`w-full md:w-[290px] lg:w-[310px] border-b md:border-b-0 md:border-r border-slate-200 flex-col bg-white shrink-0 min-h-0 ${
                selectedConversation ? 'hidden md:flex' : 'flex flex-1 md:flex-none'
              }`}
            >
              <div className="flex-1 min-h-0 overflow-y-auto">
                {conversations.length === 0 ? (
                  <div className="h-full flex items-center justify-center p-6 text-center">
                    <p className="text-xs text-slate-400">
                      Aún no hay conversaciones. Cuando un cliente escriba a tu WhatsApp aparecerá aquí.
                    </p>
                  </div>
                ) : (
                  conversations.map((conv) => {
                    const isSelected = selectedConversation?.id === conv.id;
                    const unreadCount = !conv.completed ? conv.unreadCount || 0 : 0;

                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => handleSelectConversation(conv)}
                        className={`w-full text-left px-4 py-3 border-b border-slate-100 transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#edf7f1]' : 'bg-white hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-sm font-semibold text-slate-900 tabular-nums truncate">
                            {conv.customerName || conv.customerPhone}
                          </span>
                          <span className="text-xs text-slate-400 tabular-nums shrink-0">
                            {formatListDate(conv.lastMessageAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500 truncate flex-1">
                            {conv.lastMessagePreview || 'Sin mensajes'}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <StatusTag mode={conv.mode} completed={conv.completed} />
                            {unreadCount > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#e11d48] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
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
              className={`flex-1 flex flex-col bg-white min-w-0 min-h-0 h-full overflow-hidden ${
                !selectedConversation ? 'hidden md:flex' : 'flex'
              }`}
            >
              {!selectedConversation ? (
                <div className="flex-1 flex items-center justify-center p-6 text-center">
                  <p className="text-sm text-slate-400">
                    Selecciona una conversación
                  </p>
                </div>
              ) : (
                <>
                  {/* Cabecera */}
                  <div className="sticky top-0 z-10 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setSelectedConvId(null)}
                        className="md:hidden p-1.5 -ml-1 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                        title="Volver a conversaciones"
                      >
                        <IoArrowBackOutline className="w-4 h-4" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm sm:text-[15px] font-bold text-slate-900 leading-tight tabular-nums truncate">
                          {selectedConversation.customerName || selectedConversation.customerPhone}
                        </div>
                        <div className="flex items-center gap-1.5 sm:gap-2 mt-0.5 tabular-nums flex-wrap">
                          <span className="text-xs text-slate-400 truncate max-w-full">
                            +{selectedConversation.customerPhone}
                          </span>
                          <StatusTag
                            mode={selectedConversation.mode}
                            completed={selectedConversation.completed}
                          />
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
                              className="bg-[#d96218] hover:bg-[#c25412] text-white text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                            >
                              Atender yo
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSwitchMode(selectedConversation, 'IA')}
                              className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                            >
                              Devolver a la IA
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleComplete(selectedConversation)}
                            className="border border-emerald-600/70 text-[#15803d] hover:bg-emerald-50 bg-white text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                          >
                            Completar
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Mensajes */}
                  <div className="flex-1 min-h-0 w-full overflow-y-auto px-3 sm:px-5 py-3 sm:py-4 space-y-3 bg-white">
                    {selectedConversation.messages.map((msg) => {
                      if (msg.sender === 'client') {
                        return (
                          <div key={msg.id} className="flex justify-start">
                            <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-2xs max-w-[85%] sm:max-w-[75%]">
                              <p className="text-sm text-slate-800 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                {msg.text}
                              </p>
                              <div className="text-[11px] text-slate-400 text-right mt-1 tabular-nums">
                                {formatShortDate(msg.createdAt)}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      if (msg.sender === 'bot') {
                        return (
                          <div key={msg.id} className="flex justify-end">
                            <div className="bg-[#e9edf2] text-slate-800 rounded-xl px-3.5 py-2.5 max-w-[85%] sm:max-w-[75%]">
                              <div className="text-xs font-semibold text-slate-600 flex items-center gap-1 mb-1">
                                <span aria-hidden="true">🤖</span>
                                <span>Bot</span>
                              </div>
                              <p className="text-sm text-slate-800 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                {msg.text}
                              </p>
                              <div className="text-[11px] text-slate-500 text-right mt-1 flex items-center justify-end gap-1 tabular-nums">
                                <span>{formatShortDate(msg.createdAt)}</span>
                                {renderDeliveryTick(msg.deliveryStatus)}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={msg.id} className="flex justify-end">
                          <div className="bg-[#1e5144] text-white rounded-xl px-3.5 py-2.5 max-w-[85%] sm:max-w-[75%]">
                            <div className="text-xs font-semibold text-emerald-100/90 mb-0.5">
                              Tienda
                            </div>
                            <p className="text-sm text-white whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                              {msg.text}
                            </p>
                            <div className="text-[11px] text-emerald-100/80 text-right mt-1 flex items-center justify-end gap-1 tabular-nums">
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
                      Este chat está completado. Reábrelo para volver a responder.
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
                        placeholder="Escribe una respuesta como la tienda..."
                        className="flex-1 min-w-0 border border-slate-200 rounded-md px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 outline-none focus:border-[#1e5144] transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!replyDraft.trim()}
                        className={`px-4 py-2 rounded-md font-semibold text-xs sm:text-sm text-white transition-colors shrink-0 whitespace-nowrap ${
                          replyDraft.trim()
                            ? 'bg-[#1e5144] hover:bg-[#163d33] cursor-pointer'
                            : 'bg-[#9db2ac] cursor-not-allowed'
                        }`}
                      >
                        Enviar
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
          MODAL GUÍA DEL CHATBOT (Portal en document.body por encima de todo)
         ================================================================= */}
      {isGuideOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="chatbot-guide-title"
            onClick={() => setIsGuideOpen(false)}
            className="fixed inset-0 z-[9999] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 text-slate-700 my-auto"
            >
              {/* Cabecera */}
              <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs flex items-center justify-between px-5 py-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-[#edf7f1] text-[#1e5144] flex items-center justify-center shrink-0">
                    <IoLogoWhatsapp className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 id="chatbot-guide-title" className="text-base font-bold text-slate-900 leading-tight">
                      ¿Cómo funciona tu Chatbot?
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  aria-label="Cerrar guía"
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* Paso 1: De dónde toma los datos */}
                <div className="rounded-xl border border-slate-200 bg-[#f8fafc] p-4 flex items-start gap-3.5">
                  <svg
                    viewBox="0 0 56 56"
                    className="w-12 h-12 shrink-0"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect width="56" height="56" rx="14" fill="#EDF7F1" />
                    <path
                      d="M16 23L18.5 16H37.5L40 23H16Z"
                      fill="#1E5144"
                      fillOpacity="0.16"
                      stroke="#1E5144"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M18 23V39C18 40.1 18.9 41 20 41H36C37.1 41 38 40.1 38 39V23"
                      stroke="#1E5144"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <rect x="24" y="30" width="8" height="11" rx="1.5" fill="#1E5144" fillOpacity="0.22" stroke="#1E5144" strokeWidth="1.8" />
                    <circle cx="42" cy="17" r="7" fill="#1E5144" />
                    <path d="M39 17L41 19L45 15" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-slate-900">
                      1. Usa la info de tu tienda
                    </h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      El bot responde con tus productos, precios, horarios y medios de pago reales. Nunca inventa precios ni vende si tu tienda está cerrada.
                    </p>
                  </div>
                </div>

                {/* Paso 2: Los 3 estados del chat */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0 text-[#1e5144]" fill="none" aria-hidden="true">
                      <path
                        d="M4 6.5C4 5.12 5.12 4 6.5 4H17.5C18.88 4 20 5.12 20 6.5V14.5C20 15.88 18.88 17 17.5 17H9L4.5 20.5V17H6.5C5.12 17 4 15.88 4 14.5V6.5Z"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <circle cx="9" cy="10.5" r="1" fill="currentColor" />
                      <circle cx="12" cy="10.5" r="1" fill="currentColor" />
                      <circle cx="15" cy="10.5" r="1" fill="currentColor" />
                    </svg>
                    <h4 className="text-sm font-bold text-slate-900">
                      2. ¿Quién responde cada chat?
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="rounded-lg border border-sky-100 bg-sky-50/60 p-3 space-y-1.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#e0f2fe] text-[#0369a1] text-[10px] font-bold uppercase tracking-wide">
                        IA
                      </span>
                      <p className="text-xs text-slate-700 leading-snug">
                        El bot atiende solo, arma el carrito y registra el pedido cuando el cliente confirma.
                      </p>
                    </div>

                    <div className="rounded-lg border border-amber-100 bg-amber-50/60 p-3 space-y-1.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#fef3c7] text-[#b45309] text-[10px] font-bold uppercase tracking-wide">
                        PERSONAL
                      </span>
                      <p className="text-xs text-slate-700 leading-snug">
                        Respondes tú desde aquí. Se activa al tocar <strong>Atender yo</strong> o enviar un mensaje.
                      </p>
                    </div>

                    <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-3 space-y-1.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#bbf7d0] text-[#15803d] text-[10px] font-bold uppercase tracking-wide">
                        COMPLETADO
                      </span>
                      <p className="text-xs text-slate-700 leading-snug">
                        Chat cerrado. Si el cliente escribe otro día, el bot lo vuelve a atender solo.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Paso 3: Avisos automáticos */}
                <div className="rounded-xl border border-slate-200 bg-[#f8fafc] p-4 flex items-start gap-3.5">
                  <svg
                    viewBox="0 0 56 56"
                    className="w-12 h-12 shrink-0"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect width="56" height="56" rx="14" fill="#E0F2FE" />
                    <path
                      d="M28 15C23.03 15 19 19.03 19 24V31L16 35H40L37 31V24C37 19.03 32.97 15 28 15Z"
                      fill="#0369A1"
                      fillOpacity="0.16"
                      stroke="#0369A1"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M24.5 35C24.9 37 26.3 38.5 28 38.5C29.7 38.5 31.1 37 31.5 35"
                      stroke="#0369A1"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <circle cx="38" cy="18" r="5" fill="#15803D" />
                  </svg>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-slate-900">
                      3. Avisa al cliente sin mover un dedo
                    </h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Cada vez que marques un pedido como <strong>Confirmado</strong>, <strong>Enviado</strong> o <strong>Entregado</strong>, tu cliente recibe un WhatsApp automático.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl">
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  className="px-5 py-2 bg-[#1e5144] hover:bg-[#163d33] text-white text-xs sm:text-sm font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  ¡Entendido!
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
