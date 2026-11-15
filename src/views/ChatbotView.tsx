import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  IoLogoWhatsapp,
  IoHelpCircleOutline,
  IoCheckmarkOutline,
  IoArrowBackOutline,
} from 'react-icons/io5';
import { StoreSettings } from '../types';

type ConnectionStatus = 'disconnected' | 'connecting' | 'qr' | 'connected';
type ConversationMode = 'IA' | 'PERSONAL';
type MessageSender = 'client' | 'bot' | 'store';

interface ChatMessage {
  id: string;
  sender: MessageSender;
  text: string;
  timestamp: string;
  delivered?: boolean;
}

interface ChatConversation {
  id: string;
  phone: string;
  lastDateLabel: string;
  mode: ConversationMode;
  completed?: boolean;
  unreadCount?: number;
  messages: ChatMessage[];
}

interface ChatbotViewProps {
  settings: StoreSettings;
}

function formatNowShort(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

export const ChatbotView: React.FC<ChatbotViewProps> = ({ settings }) => {
  const storeName = settings.businessName?.trim() || settings.username?.trim() || 'tu tienda';
  const storeSlug = settings.username?.trim() || 'mi-tienda';
  const storePhone = settings.whatsappNumber?.trim() || '+51963793190';
  const storeUrl = `https://lidini.com/${storeSlug}`;

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [hasConnectedBefore, setHasConnectedBefore] = useState(false);
  const [qrTokenSeed, setQrTokenSeed] = useState<number>(() => Date.now());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const initialConversations = useMemo<ChatConversation[]>(
    () => [
      {
        id: 'conv-1',
        phone: '51999864794',
        lastDateLabel: '13/11',
        mode: 'PERSONAL',
        unreadCount: 5,
        messages: [
          {
            id: 'm-101',
            sender: 'bot',
            text: `Ahora estamos abiertos 🟢\n\n📞 Teléfono: ${storePhone}\n\n💳 Medios de pago: Pago coordinado por WhatsApp al finalizar el pedido\n\n🌐 Tienda online: ${storeUrl}`,
            timestamp: '13/11 10:15',
            delivered: true,
          },
          {
            id: 'm-102',
            sender: 'client',
            text: 'Hola, quiero coordinar la entrega de mi pedido',
            timestamp: '13/11 10:16',
          },
          {
            id: 'm-103',
            sender: 'bot',
            text: `Listo ✅ Le aviso al equipo de ${storeName}: te responden por acá en cuanto puedan.`,
            timestamp: '13/11 10:16',
            delivered: true,
          },
          {
            id: 'm-104',
            sender: 'client',
            text: 'Que lo deje en su cama',
            timestamp: '13/11 10:18',
          },
        ],
      },
      {
        id: 'conv-2',
        phone: '5491158736251',
        lastDateLabel: '13/11',
        mode: 'IA',
        unreadCount: 1,
        messages: [
          {
            id: 'm-201',
            sender: 'client',
            text: 'hola',
            timestamp: '13/11 12:45',
          },
          {
            id: 'm-202',
            sender: 'bot',
            text: `¡Hola! Soy el asistente de ${storeName} (🟢 abierta ahora).\nEscribí el número de lo que necesites:\n1️⃣ Información de la tienda\n2️⃣ Hablar con una persona\n3️⃣ Ver productos\n4️⃣ Hacer un pedido 🛒\nTambién podés hacer tu pedido por acá: decime qué querés 🛍️`,
            timestamp: '13/11 12:45',
            delivered: true,
          },
        ],
      },
      {
        id: 'conv-3',
        phone: '51993119808',
        lastDateLabel: '13/11',
        mode: 'PERSONAL',
        unreadCount: 8,
        messages: [
          {
            id: 'm-301',
            sender: 'client',
            text: 'Buenas tardes, necesito ayuda con mi compra',
            timestamp: '13/11 16:40',
          },
          {
            id: 'm-302',
            sender: 'bot',
            text: 'Debes seleccionar un botón del mensaje',
            timestamp: '13/11 16:41',
            delivered: true,
          },
        ],
      },
      {
        id: 'conv-4',
        phone: '51945524929',
        lastDateLabel: '13/11',
        mode: 'PERSONAL',
        completed: true,
        unreadCount: 0,
        messages: [
          {
            id: 'm-401',
            sender: 'client',
            text: 'Hola, consulto por mi pedido ORD-3MPNKU',
            timestamp: '13/11 00:03',
          },
          {
            id: 'm-402',
            sender: 'bot',
            text: `Listo ✅ Le aviso al equipo de ${storeName}: te responden por acá en cuanto puedan.`,
            timestamp: '13/11 00:03',
            delivered: true,
          },
          {
            id: 'm-403',
            sender: 'client',
            text: `${storeUrl}/cargador-4-en-1-prod-1794503509267?category=tecnologia-power-bank`,
            timestamp: '13/11 00:27',
          },
          {
            id: 'm-404',
            sender: 'client',
            text: storeUrl,
            timestamp: '13/11 00:40',
          },
        ],
      },
    ],
    [storeName, storePhone, storeUrl]
  );

  const [conversations, setConversations] = useState<ChatConversation[]>(initialConversations);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || null,
    [conversations, selectedConvId]
  );

  // Generar código QR real en SVG/PNG cuando el estado está en 'qr'
  useEffect(() => {
    if (connectionStatus !== 'qr') return;
    const payload = `lidini-wa:${storeSlug}:${qrTokenSeed}`;
    let cancelled = false;
    QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch((err) => console.warn('No se pudo generar el QR:', err));
    return () => {
      cancelled = true;
    };
  }, [connectionStatus, storeSlug, qrTokenSeed]);

  // Auto-renovar el QR cada 45 segundos mientras espera escaneo
  useEffect(() => {
    if (connectionStatus !== 'qr') return;
    const timer = window.setInterval(() => {
      setQrTokenSeed(Date.now());
    }, 45000);
    return () => window.clearInterval(timer);
  }, [connectionStatus]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedConversation?.id, selectedConversation?.messages.length]);

  const showTempToast = (text: string) => {
    setToastMsg(text);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === text ? null : prev));
    }, 3000);
  };

  const handleStartReconnect = () => {
    setConnectionStatus('connecting');
    window.setTimeout(() => {
      setQrTokenSeed(Date.now());
      setConnectionStatus('qr');
    }, 900);
  };

  const handleSimulateConnected = () => {
    setHasConnectedBefore(true);
    setSelectedConvId(null);
    setConnectionStatus('connected');
  };

  const handleDisconnect = () => {
    setSelectedConvId(null);
    setConnectionStatus('disconnected');
  };

  const handleToggleMode = (convId: string) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== convId) return c;
        const nextMode: ConversationMode = c.mode === 'IA' ? 'PERSONAL' : 'IA';
        const nowStr = formatNowShort();
        const noticeText =
          nextMode === 'PERSONAL'
            ? `Listo ✅ Le aviso al equipo de ${storeName}: te responden por acá en cuanto puedan.`
            : `🤖 Conversación devuelta al asistente de IA de ${storeName}.`;
        return {
          ...c,
          mode: nextMode,
          lastDateLabel: nowStr.split(' ')[1] || c.lastDateLabel,
          messages: [
            ...c.messages,
            {
              id: `m-${Date.now()}`,
              sender: 'bot',
              text: noticeText,
              timestamp: nowStr,
              delivered: true,
            },
          ],
        };
      })
    );
  };

  const handleSelectConversation = (convId: string) => {
    setSelectedConvId(convId);
    setConversations((prev) =>
      prev.map((c) => (c.id === convId && c.unreadCount ? { ...c, unreadCount: 0 } : c))
    );
  };

  const handleCompleteConversation = (convId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, completed: true, unreadCount: 0 } : c))
    );
    showTempToast('Conversación marcada como completada');
  };

  const handleReopenConversation = (convId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, completed: false, unreadCount: 0 } : c))
    );
    showTempToast('Conversación reabierta');
  };

  const handleSendStoreReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConversation || selectedConversation.completed || !replyDraft.trim()) return;
    const text = replyDraft.trim();
    const nowStr = formatNowShort();
    const timeOnly = nowStr.split(' ')[1] || nowStr;

    setConversations((prev) => {
      const target = prev.find((c) => c.id === selectedConversation.id);
      if (!target) return prev;
      const updatedTarget: ChatConversation = {
        ...target,
        lastDateLabel: timeOnly,
        unreadCount: 0,
        messages: [
          ...target.messages,
          {
            id: `m-${Date.now()}`,
            sender: 'store',
            text,
            timestamp: nowStr,
            delivered: true,
          },
        ],
      };
      return [updatedTarget, ...prev.filter((c) => c.id !== selectedConversation.id)];
    });
    setReplyDraft('');
  };

  const handleRestoreConversations = () => {
    setConversations(initialConversations);
    setSelectedConvId(null);
  };

  return (
    <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-6 sm:pb-10 animate-fade-in">
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#1e5144] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg animate-fade-in">
          {toastMsg}
        </div>
      )}

      {/* ============================================================
          ESTADO 1, 2, 3 y 4: DESCONECTADO / PREPARANDO / CÓDIGO QR
          ============================================================ */}
      {connectionStatus !== 'connected' && (
        <div className="flex flex-col items-center justify-center text-center pt-10 pb-14 px-4">
          <div
            className={`inline-block text-[11px] font-bold uppercase tracking-wider px-3.5 py-1 rounded-full mb-4 ${
              connectionStatus === 'disconnected'
                ? hasConnectedBefore
                  ? 'bg-[#fce8e8] text-[#9b2c2c]'
                  : 'bg-[#d1fae5] text-[#15803d]'
                : 'bg-[#fef3c7] text-[#92400e]'
            }`}
          >
            {connectionStatus === 'disconnected' && !hasConnectedBefore
              ? 'Conecta tu bot'
              : 'WHATSAPP DESCONECTADO'}
          </div>

          <h2 className="text-2xl sm:text-[28px] font-bold text-[#1a202c] tracking-tight mb-2.5">
            Vincula el WhatsApp de tu tienda
          </h2>

          <p className="text-sm text-slate-500 max-w-md leading-relaxed mb-6">
            Escanea el código QR con el teléfono de la tienda para que el bot empiece (o vuelva) a responder los mensajes.
          </p>

          {connectionStatus === 'disconnected' && (
            <div className="flex flex-col items-center gap-4">
              <button
                type="button"
                onClick={handleStartReconnect}
                className="bg-[#1e5144] hover:bg-[#163d33] text-white font-semibold text-sm px-6 py-3 rounded-full inline-flex items-center gap-2 shadow-xs cursor-pointer transition-colors"
              >
                <IoLogoWhatsapp className="w-4 h-4" />
                <span>{hasConnectedBefore ? 'Volver a vincular' : 'Vincular WhatsApp'}</span>
              </button>
            </div>
          )}

          {connectionStatus === 'connecting' && (
            <div className="flex flex-col items-center gap-2.5 py-2">
              <div className="w-7 h-7 border-[2.5px] border-[#1e5144]/20 border-t-[#1e5144] rounded-full animate-spin" />
              <span className="text-xs text-slate-500 font-medium">
                Preparando la conexión...
              </span>
            </div>
          )}

          {connectionStatus === 'qr' && (
            <div className="flex flex-col items-center space-y-6 w-full max-w-lg">
              <div
                onClick={handleSimulateConnected}
                title="Clic para abrir la bandeja de conversaciones vinculada"
                className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs inline-flex items-center justify-center cursor-pointer hover:border-[#1e5144]/40 transition-colors"
              >
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Código QR para vincular WhatsApp"
                    className="w-56 h-56 sm:w-60 sm:h-60 object-contain select-none"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center">
                    <div className="w-7 h-7 border-[2.5px] border-[#1e5144]/20 border-t-[#1e5144] rounded-full animate-spin" />
                  </div>
                )}
              </div>

              <ol className="text-left text-sm text-slate-700 space-y-1.5 inline-block mx-auto">
                <li>1. Abre WhatsApp en el teléfono de la tienda.</li>
                <li>2. Toca Menú o Configuración → Dispositivos vinculados → Vincular un dispositivo.</li>
                <li>3. Apunta la cámara a este código.</li>
              </ol>

              <p className="text-xs text-slate-500">
                Esperando el escaneo... el código se renueva solo.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-5 pt-1">
                <button
                  type="button"
                  className="text-xs font-medium text-[#1e5144] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                  <span>Ver guía del chatbot</span>
                </button>

                <button
                  type="button"
                  onClick={handleSimulateConnected}
                  className="text-xs font-medium text-slate-500 hover:text-[#1e5144] hover:underline cursor-pointer"
                >
                  Ir a bandeja vinculada →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          ESTADOS 5, 6 y 7: CONECTADO — BANDEJA DE CONVERSACIONES
          ============================================================ */}
      {connectionStatus === 'connected' && (
        <div className="space-y-2.5">
          {/* Barra superior derecha: enlace guía */}
          <div className="flex items-center justify-end gap-4 px-0.5">
            <button
              type="button"
              onClick={handleDisconnect}
              className="text-xs text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
            >
              Desvincular
            </button>
            <button
              type="button"
              className="text-xs font-medium text-[#1e5144] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <IoHelpCircleOutline className="w-4 h-4" />
              <span>Ver guía del chatbot</span>
            </button>
          </div>

          {/* Contenedor dividido en 2 columnas */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col md:flex-row min-h-[460px] h-[calc(100dvh-175px)] md:h-[calc(100vh-205px)] max-h-[700px]">
            {/* Columna izquierda: Lista de conversaciones */}
            <aside
              className={`w-full md:w-[270px] lg:w-[295px] border-b md:border-b-0 md:border-r border-slate-200 flex-col bg-white shrink-0 overflow-y-auto ${
                selectedConversation ? 'hidden md:flex' : 'flex flex-1 md:flex-none'
              }`}
            >
              {conversations.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <p className="text-xs text-slate-400">
                    No hay conversaciones disponibles.
                  </p>
                  <button
                    type="button"
                    onClick={handleRestoreConversations}
                    className="text-xs font-semibold text-[#1e5144] hover:underline cursor-pointer"
                  >
                    Recargar conversaciones
                  </button>
                </div>
              ) : (
                conversations.map((conv) => {
                  const isSelected = selectedConversation?.id === conv.id;
                  const lastMsg = conv.messages[conv.messages.length - 1];
                  const lastPreview = lastMsg ? lastMsg.text.replace(/\n+/g, ' ') : '';
                  const unreadCount = !conv.completed ? (conv.unreadCount ?? 0) : 0;

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => handleSelectConversation(conv.id)}
                      className={`w-full text-left px-3.5 py-3 border-b border-slate-100 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#e8f5ee]' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[13.5px] font-bold text-slate-900 tabular-nums truncate">
                          {conv.phone}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {conv.lastDateLabel}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500 truncate flex-1">
                          {lastPreview}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                              conv.completed
                                ? 'bg-[#bbf7d0] text-[#15803d]'
                                : conv.mode === 'IA'
                                  ? 'bg-[#dbeafe] text-[#1d4ed8]'
                                  : 'bg-[#fef3c7] text-[#b45309]'
                            }`}
                          >
                            {conv.completed ? 'COMPLETADO' : conv.mode}
                          </span>
                          {unreadCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#fee2e2] text-[#dc2626] text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                              {unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </aside>

            {/* Columna derecha: Hilo de conversación o estado vacío */}
            <section
              className={`flex-1 flex flex-col bg-white min-w-0 ${
                !selectedConversation ? 'hidden md:flex' : 'flex'
              }`}
            >
              {!selectedConversation ? (
                <div className="flex-1 flex items-center justify-center p-6 text-sm text-slate-400">
                  Selecciona una conversación
                </div>
              ) : (
                <>
                  {/* Cabecera de conversación */}
                  <div className="px-2.5 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 sm:gap-3 shrink-0">
                    <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setSelectedConvId(null)}
                        className="md:hidden p-1.5 -ml-1 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                        title="Volver a conversaciones"
                      >
                        <IoArrowBackOutline className="w-4 h-4" />
                      </button>
                      <div className="min-w-0">
                        <div className="text-[14px] sm:text-[15px] font-bold text-slate-900 leading-tight tabular-nums truncate">
                          {selectedConversation.phone}
                        </div>
                        <div className="flex items-center gap-1.5 sm:gap-2 mt-0.5 flex-wrap">
                          <span className="text-[11px] sm:text-xs text-slate-500 tabular-nums truncate">
                            +{selectedConversation.phone}
                          </span>
                          <span
                            className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded shrink-0 ${
                              selectedConversation.completed
                                ? 'bg-[#bbf7d0] text-[#15803d]'
                                : selectedConversation.mode === 'IA'
                                  ? 'bg-[#dbeafe] text-[#1d4ed8]'
                                  : 'bg-[#fef3c7] text-[#b45309]'
                            }`}
                          >
                            {selectedConversation.completed ? 'COMPLETADO' : selectedConversation.mode}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      {selectedConversation.completed ? (
                        <button
                          type="button"
                          onClick={() => handleReopenConversation(selectedConversation.id)}
                          className={`${
                            selectedConversation.mode === 'IA'
                              ? 'bg-[#2563eb] hover:bg-[#1d4ed8]'
                              : 'bg-[#d96218] hover:bg-[#c25412]'
                          } text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-md cursor-pointer transition-colors whitespace-nowrap`}
                        >
                          {selectedConversation.mode === 'IA' ? 'Reabrir (IA)' : 'Reabrir (Personal)'}
                        </button>
                      ) : (
                        <>
                          {selectedConversation.mode === 'IA' ? (
                            <button
                              type="button"
                              onClick={() => handleToggleMode(selectedConversation.id)}
                              className="bg-[#d96218] hover:bg-[#c25412] text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                            >
                              Atender yo
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleMode(selectedConversation.id)}
                              className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                            >
                              Devolver a la IA
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleCompleteConversation(selectedConversation.id)}
                            className="border border-[#2e7d5b] text-[#1e5144] hover:bg-emerald-50 bg-white text-[11px] sm:text-xs font-semibold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-md cursor-pointer transition-colors whitespace-nowrap"
                          >
                            Completar
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Mensajes */}
                  <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-3 bg-white">
                    {selectedConversation.messages.map((msg) => {
                      if (msg.sender === 'client') {
                        return (
                          <div key={msg.id} className="flex justify-start">
                            <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 max-w-[85%] sm:max-w-[78%] shadow-2xs">
                              <p className="text-[13px] sm:text-[13.5px] text-slate-800 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                {msg.text}
                              </p>
                              <div className="text-[11px] text-slate-400 text-right mt-1 tabular-nums">
                                {msg.timestamp}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      if (msg.sender === 'bot') {
                        return (
                          <div key={msg.id} className="flex justify-end">
                            <div className="bg-[#e9edf2] text-slate-800 rounded-xl px-3.5 py-2.5 max-w-[85%] sm:max-w-[78%]">
                              <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 mb-1">
                                <span aria-hidden="true">🤖</span>
                                <span>Bot</span>
                              </div>
                              <p className="text-[13px] sm:text-[13.5px] text-slate-800 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                {msg.text}
                              </p>
                              <div className="text-[11px] text-slate-400 text-right mt-1 flex items-center justify-end gap-1 tabular-nums">
                                <span>{msg.timestamp}</span>
                                {msg.delivered && <IoCheckmarkOutline className="w-3.5 h-3.5 text-slate-400" />}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      // Tienda
                      return (
                        <div key={msg.id} className="flex justify-end">
                          <div className="bg-[#1e5144] text-white rounded-xl px-3.5 py-2.5 max-w-[85%] sm:max-w-[78%]">
                            <div className="text-[11px] font-semibold text-emerald-100/90 mb-0.5">
                              Tienda
                            </div>
                            <p className="text-[13px] sm:text-[13.5px] text-white whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                              {msg.text}
                            </p>
                            <div className="text-[11px] text-emerald-100/80 text-right mt-1 flex items-center justify-end gap-1 tabular-nums">
                              <span>{msg.timestamp}</span>
                              {msg.delivered && <IoCheckmarkOutline className="w-3.5 h-3.5 text-emerald-100/80" />}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Barra inferior: aviso si está completado o campo de respuesta */}
                  {selectedConversation.completed ? (
                    <div className="px-3.5 sm:px-4 py-3.5 border-t border-slate-200 bg-white text-xs sm:text-[13px] text-slate-500 shrink-0">
                      Este chat está completado. Reábrelo para volver a responder.
                    </div>
                  ) : (
                    <form
                      onSubmit={handleSendStoreReply}
                      className="p-2.5 sm:p-3 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0"
                    >
                      <input
                        type="text"
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder="Escribe una respuesta como la tienda..."
                        className="flex-1 min-w-0 border border-slate-200 rounded-md px-3 sm:px-3.5 py-2 sm:py-2.5 text-xs sm:text-sm text-slate-800 placeholder-slate-400 outline-none focus:border-[#1e5144] transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!replyDraft.trim()}
                        className={`px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-md font-semibold text-xs sm:text-sm text-white transition-colors shrink-0 ${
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

    </div>
  );
};
