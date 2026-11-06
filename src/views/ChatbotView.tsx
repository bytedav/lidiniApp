import React, { useState } from 'react';
import { StoreSettings, Product } from '../types';
import { 
  IoLogoWhatsapp, 
  IoHelpCircleOutline, 
  IoCloseOutline, 
  IoCheckmarkOutline, 
  IoReturnDownBackOutline, 
  IoCheckmarkCircleOutline, 
  IoPowerOutline,
  IoQrCodeOutline
} from 'react-icons/io5';

interface ChatbotViewProps {
  settings: StoreSettings;
  products: Product[];
  onUpdateSettings?: (newSettings: Partial<StoreSettings>) => void;
}

interface ChatMessage {
  id: string;
  sender: 'customer' | 'bot' | 'agent';
  text: string;
  time: string;
}

export const ChatbotView: React.FC<ChatbotViewProps> = ({
  settings,
  products,
  onUpdateSettings,
}) => {
  // Start connected as user asked to see the connected view
  const [isConnected, setIsConnected] = useState(true);
  const [showQrScanView, setShowQrScanView] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [chatMode, setChatMode] = useState<'IA' | 'PERSONAL' | 'COMPLETADO'>('IA');
  const [inputText, setInputText] = useState('');

  // Initial messages matching the 4 screenshots
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm1',
      sender: 'customer',
      text: 'Hola',
      time: '06/11 04:24',
    },
    {
      id: 'm2',
      sender: 'bot',
      text: `¡Hola! Soy el asistente de ${settings.username || 'demon1'} (🟢 abierta ahora).\nEscribí el número de lo que necesites:\n1️⃣ Información de la tienda\n2️⃣ Hablar con una persona\n3️⃣ Ver productos\n4️⃣ Hacer un pedido 🛒\nTambién podés hacer tu pedido por acá: decime qué querés 🛍️`,
      time: '06/11 04:24',
    },
    {
      id: 'm3',
      sender: 'customer',
      text: '🚨 bytedav! Nos fuimos de Ruta.🏍️💨',
      time: '06/11 04:24',
    },
    {
      id: 'm4',
      sender: 'bot',
      text: `Eso no lo puedo responder 😃 Te ayudo con todo lo de ${settings.username || 'demon1'}: el menú, precios, horarios o hacer un pedido.`,
      time: '06/11 04:24',
    },
  ]);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const newMsgText = inputText.trim();
    setInputText('');

    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'agent',
      text: newMsgText,
      time: '06/11 04:26',
    };

    setMessages((prev) => [...prev, newMsg]);

    // Answering as the shop automatically switches mode to PERSONAL if it was IA
    if (chatMode === 'IA') {
      setChatMode('PERSONAL');
    }
  };

  // Switch to PERSONAL mode ("Atender yo")
  const handleTakeOver = () => {
    setChatMode('PERSONAL');
  };

  // Return to AI ("Devolver a la IA")
  const handleReturnToIA = () => {
    setChatMode('IA');
  };

  // Complete chat ("Completar")
  const handleCompleteChat = () => {
    setChatMode('COMPLETADO');
  };

  // Reopen chat ("Reabrir (Personal)")
  const handleReopenChat = () => {
    setChatMode('PERSONAL');
  };

  // Last message snippet for the sidebar preview
  const getLastSnippet = () => {
    if (chatMode === 'COMPLETADO') {
      return 'en que te podemos ayudar';
    }
    if (chatMode === 'PERSONAL') {
      return 'Eso no lo puedo responder 😃 Te...';
    }
    return 'Eso no lo puedo responder 😃 Te ayudo ...';
  };

  // RENDER: DISCONNECTED VIEW (matching image_1c4c8424.png)
  if (!isConnected && !showQrScanView) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-6 animate-fade-in">
        <div>
          <span className="inline-block px-3 py-1 bg-[#fee2e2] text-[#991b1b] text-[11px] font-bold uppercase tracking-wider rounded-md">
            WHATSAPP DESCONECTADO
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
          Vincula el WhatsApp de tu tienda
        </h1>

        <p className="text-sm sm:text-base text-slate-600 max-w-lg mx-auto leading-relaxed">
          Escanea el código QR con el teléfono de la tienda para que el bot empiece (o vuelva) a responder los mensajes.
        </p>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowQrScanView(true)}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-full text-sm shadow-sm transition-all cursor-pointer"
          >
            <IoLogoWhatsapp className="w-5 h-5" />
            <span>Volver a vincular</span>
          </button>
        </div>

        <div className="pt-12 text-xs text-slate-400">
          <button
            type="button"
            onClick={() => setIsConnected(true)}
            className="text-slate-500 hover:text-emerald-800 underline cursor-pointer"
          >
            (Ver WhatsApp vinculado)
          </button>
        </div>
      </div>
    );
  }

  // RENDER: QR SCAN VIEW (matching image_e9c326e5.png)
  if (!isConnected && showQrScanView) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center space-y-6 animate-fade-in">
        <div>
          <span className="inline-block px-3 py-1 bg-[#fef3c7] text-[#92400e] text-[11px] font-bold uppercase tracking-wider rounded-md">
            WHATSAPP DESCONECTADO
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
          Vincula el WhatsApp de tu tienda
        </h1>

        <p className="text-sm sm:text-base text-slate-600 max-w-lg mx-auto leading-relaxed">
          Escanea el código QR con el teléfono de la tienda para que el bot empiece (o vuelva) a responder los mensajes.
        </p>

        <div className="pt-2 flex justify-center">
          <div 
            onClick={() => {
              setIsConnected(true);
              setShowQrScanView(false);
            }}
            className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-sm inline-block cursor-pointer hover:border-emerald-600 transition-all group"
            title="Haz clic para vincular exitosamente"
          >
            <div className="w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center relative">
              <svg viewBox="0 0 100 100" className="w-full h-full text-slate-900">
                <rect x="5" y="5" width="26" height="26" rx="3" fill="none" stroke="currentColor" strokeWidth="3.5" />
                <rect x="11" y="11" width="14" height="14" rx="1.5" fill="currentColor" />
                <rect x="69" y="5" width="26" height="26" rx="3" fill="none" stroke="currentColor" strokeWidth="3.5" />
                <rect x="75" y="11" width="14" height="14" rx="1.5" fill="currentColor" />
                <rect x="5" y="69" width="26" height="26" rx="3" fill="none" stroke="currentColor" strokeWidth="3.5" />
                <rect x="11" y="75" width="14" height="14" rx="1.5" fill="currentColor" />

                <rect x="36" y="8" width="6" height="6" fill="currentColor" />
                <rect x="46" y="8" width="6" height="6" fill="currentColor" />
                <rect x="56" y="14" width="6" height="6" fill="currentColor" />
                <rect x="36" y="20" width="6" height="6" fill="currentColor" />
                <rect x="46" y="26" width="6" height="6" fill="currentColor" />
                <rect x="56" y="26" width="6" height="6" fill="currentColor" />

                <rect x="8" y="38" width="6" height="6" fill="currentColor" />
                <rect x="20" y="38" width="6" height="6" fill="currentColor" />
                <rect x="34" y="36" width="12" height="12" rx="2" fill="currentColor" />
                <rect x="54" y="38" width="8" height="8" fill="currentColor" />
                <rect x="68" y="36" width="6" height="6" fill="currentColor" />
                <rect x="80" y="38" width="10" height="6" fill="currentColor" />

                <rect x="8" y="52" width="8" height="6" fill="currentColor" />
                <rect x="22" y="52" width="6" height="6" fill="currentColor" />
                <rect x="36" y="54" width="6" height="6" fill="currentColor" />
                <rect x="48" y="50" width="8" height="8" fill="currentColor" />
                <rect x="64" y="52" width="6" height="6" fill="currentColor" />
                <rect x="78" y="52" width="8" height="6" fill="currentColor" />

                <rect x="36" y="68" width="6" height="6" fill="currentColor" />
                <rect x="46" y="68" width="6" height="6" fill="currentColor" />
                <rect x="56" y="74" width="6" height="6" fill="currentColor" />
                <rect x="36" y="80" width="6" height="6" fill="currentColor" />
                <rect x="46" y="86" width="6" height="6" fill="currentColor" />
                <rect x="56" y="86" width="6" height="6" fill="currentColor" />
                <rect x="68" y="68" width="8" height="8" fill="currentColor" />
                <rect x="82" y="74" width="8" height="6" fill="currentColor" />
                <rect x="74" y="86" width="12" height="6" fill="currentColor" />
              </svg>
            </div>
            <p className="text-[11px] text-emerald-800 font-bold mt-2 group-hover:underline">
              Toca para simular escaneo completado
            </p>
          </div>
        </div>

        <div className="max-w-md mx-auto text-left text-xs sm:text-sm text-slate-700 space-y-2 pt-2">
          <p>1. Abre WhatsApp en el teléfono de la tienda.</p>
          <p>2. Toca Menú o Configuración → Dispositivos vinculados → Vincular un dispositivo.</p>
          <p>3. Apunta la cámara a este código.</p>
        </div>

        <div className="pt-4">
          <button
            type="button"
            onClick={() => setShowQrScanView(false)}
            className="text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer underline"
          >
            ← Volver
          </button>
        </div>
      </div>
    );
  }

  // RENDER: CONNECTED INBOX VIEW (matching image_63c1074d.png, image_2f253241.png, image_02814e32.png, image_554281c3.png)
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-3 animate-fade-in">
      {/* Top Header Row with "Ver guía del chatbot" and Options */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsConnected(false);
              setShowQrScanView(false);
            }}
            className="text-xs text-slate-500 hover:text-rose-700 flex items-center gap-1 cursor-pointer transition-colors"
            title="Desconectar WhatsApp"
          >
            <IoPowerOutline className="w-3.5 h-3.5" />
            <span>Desconectar WhatsApp</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowGuideModal(true)}
          className="text-xs text-[#1b4d3e] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
        >
          <IoHelpCircleOutline className="w-4 h-4 text-[#1b4d3e]" />
          <span>Ver guía del chatbot</span>
        </button>
      </div>

      {/* Guide Modal */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 relative border border-slate-100 animate-scale-in text-xs text-slate-700 space-y-4">
            <button
              onClick={() => setShowGuideModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <IoHelpCircleOutline className="w-5 h-5 text-emerald-800" />
              <span>Guía del Chatbot con Inteligencia Artificial</span>
            </h3>
            <div className="space-y-3 text-xs leading-relaxed text-slate-600">
              <p>
                <strong>🤖 Modo IA:</strong> El chatbot responde automáticamente dudas de productos, disponibilidad, precios y pedidos las 24 horas usando los datos actualizados de tu tienda.
              </p>
              <p>
                <strong>👤 Modo Personal:</strong> Si deseas intervenir en la conversación, presiona <em>«Atender yo»</em> o escribe una respuesta. El bot pausará sus respuestas automáticas para este cliente.
              </p>
              <p>
                <strong>↩ Devolver a la IA:</strong> Cuando termines de atender personalmente a tu cliente, presiona <em>«Devolver a la IA»</em> para que el asistente retome la conversación si el cliente vuelve a escribir.
              </p>
              <p>
                <strong>✅ Completar chat:</strong> Marca la conversación como finalizada cuando el pedido o consulta esté resuelto. Puedes reabrirla cuando quieras.
              </p>
            </div>
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="px-5 py-2 bg-[#1b4d3e] text-white font-bold rounded-lg hover:bg-[#164034] cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main WhatsApp Inbox Card matching screenshots */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-2xs flex flex-col md:flex-row h-[630px]">
        
        {/* Left Column: Conversations Sidebar */}
        <div className="w-full md:w-72 border-r border-slate-200 shrink-0 bg-white flex flex-col">
          {/* Active Conversation Item */}
          <div 
            className={`p-3.5 border-b border-slate-100 cursor-pointer transition-colors ${
              chatMode === 'COMPLETADO' ? 'bg-[#f0fdf4]' : 'bg-slate-50/70 hover:bg-slate-100/80'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-xs text-slate-900">
                51945524929
              </span>
              <span className="text-[11px] text-slate-400">
                {chatMode === 'COMPLETADO' ? '04:26' : '04:24'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span className="text-slate-500 truncate flex-1">
                {getLastSnippet()}
              </span>
              {chatMode === 'IA' && (
                <span className="px-1.5 py-0.2 bg-sky-100 text-sky-800 text-[10px] font-bold rounded shrink-0">
                  IA
                </span>
              )}
              {chatMode === 'PERSONAL' && (
                <span className="px-1.5 py-0.2 bg-[#fed7aa] text-[#9a3412] text-[10px] font-bold rounded shrink-0">
                  PERSONAL
                </span>
              )}
              {chatMode === 'COMPLETADO' && (
                <span className="px-1.5 py-0.2 bg-[#dcfce7] text-[#166534] text-[10px] font-bold rounded shrink-0">
                  COMPLETADO
                </span>
              )}
            </div>
          </div>

          <div className="flex-1 p-3 text-[11px] text-slate-400 text-center flex items-center justify-center">
            <span>No hay más conversaciones</span>
          </div>
        </div>

        {/* Right Column: Chat Content */}
        <div className="flex-1 flex flex-col bg-white">
          
          {/* Chat Header matching screenshots */}
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
            <div>
              <h2 className="font-bold text-sm text-slate-900">
                51945524929
              </h2>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                <span>+51945524929</span>
                {chatMode === 'IA' && (
                  <span className="px-1.5 py-0.2 bg-sky-100 text-sky-800 text-[10px] font-bold rounded">
                    IA
                  </span>
                )}
                {chatMode === 'PERSONAL' && (
                  <span className="px-1.5 py-0.2 bg-[#fed7aa] text-[#9a3412] text-[10px] font-bold rounded">
                    PERSONAL
                  </span>
                )}
                {chatMode === 'COMPLETADO' && (
                  <span className="px-1.5 py-0.2 bg-[#dcfce7] text-[#166534] text-[10px] font-bold rounded">
                    COMPLETADO
                  </span>
                )}
              </div>
            </div>

            {/* Header Action Buttons matching screenshots */}
            <div className="flex items-center gap-2">
              {chatMode === 'IA' && (
                <>
                  <button
                    type="button"
                    onClick={handleTakeOver}
                    className="px-3.5 py-1.5 bg-[#d9531e] hover:bg-[#c24615] text-white text-xs font-semibold rounded-md shadow-2xs transition-colors cursor-pointer"
                  >
                    Atender yo
                  </button>
                  <button
                    type="button"
                    onClick={handleCompleteChat}
                    className="px-3.5 py-1.5 border border-[#1b4d3e] text-[#1b4d3e] hover:bg-emerald-50 text-xs font-semibold rounded-md transition-colors cursor-pointer"
                  >
                    Completar
                  </button>
                </>
              )}

              {chatMode === 'PERSONAL' && (
                <>
                  <button
                    type="button"
                    onClick={handleReturnToIA}
                    className="px-3.5 py-1.5 bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-semibold rounded-md shadow-2xs transition-colors cursor-pointer"
                  >
                    Devolver a la IA
                  </button>
                  <button
                    type="button"
                    onClick={handleCompleteChat}
                    className="px-3.5 py-1.5 border border-[#1b4d3e] text-[#1b4d3e] hover:bg-emerald-50 text-xs font-semibold rounded-md transition-colors cursor-pointer"
                  >
                    Completar
                  </button>
                </>
              )}

              {chatMode === 'COMPLETADO' && (
                <button
                  type="button"
                  onClick={handleReopenChat}
                  className="px-3.5 py-1.5 bg-[#d9531e] hover:bg-[#c24615] text-white text-xs font-semibold rounded-md shadow-2xs transition-colors cursor-pointer"
                >
                  Reabrir (Personal)
                </button>
              )}
            </div>
          </div>

          {/* Messages Area matching exact screenshot bubbles */}
          <div className="flex-1 p-5 overflow-y-auto space-y-3 bg-white">
            {messages.map((m) => {
              if (m.sender === 'customer') {
                return (
                  <div key={m.id} className="flex justify-start">
                    <div className="bg-white border border-slate-200 rounded-xl rounded-tl-xs px-3.5 py-2.5 max-w-[85%] sm:max-w-[70%] shadow-2xs text-xs text-slate-800 space-y-1">
                      <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                      <div className="text-[10px] text-slate-400 text-right">
                        {m.time}
                      </div>
                    </div>
                  </div>
                );
              }

              if (m.sender === 'bot') {
                return (
                  <div key={m.id} className="flex justify-end">
                    <div className="bg-[#edf2f7] rounded-xl rounded-tr-xs px-3.5 py-2.5 max-w-[90%] sm:max-w-[80%] shadow-2xs text-xs text-slate-800 space-y-1">
                      <div className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                        <span>🤖 Bot</span>
                      </div>
                      <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                      <div className="text-[10px] text-slate-400 text-right flex items-center justify-end gap-1">
                        <span>{m.time}</span>
                        <span>✓</span>
                      </div>
                    </div>
                  </div>
                );
              }

              // Sender is "agent" / "Tienda" (dark green bubble matching screenshots 02814e32 & 554281c3)
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="bg-[#1b4d3e] text-white rounded-xl rounded-tr-xs px-3.5 py-2.5 max-w-[85%] sm:max-w-[70%] shadow-2xs text-xs space-y-1">
                    <div className="text-[11px] font-semibold text-emerald-200">
                      Tienda
                    </div>
                    <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                    <div className="text-[10px] text-emerald-200/80 text-right flex items-center justify-end gap-1">
                      <span>{m.time}</span>
                      <span>✓</span>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* If in completed mode, also show sample Tienda messages matching screenshot 02814e32 if not already sent */}
            {chatMode === 'COMPLETADO' && !messages.some((m) => m.sender === 'agent') && (
              <>
                <div className="flex justify-end">
                  <div className="bg-[#1b4d3e] text-white rounded-xl rounded-tr-xs px-3.5 py-2.5 max-w-[85%] sm:max-w-[70%] shadow-2xs text-xs space-y-1">
                    <div className="text-[11px] font-semibold text-emerald-200">
                      Tienda
                    </div>
                    <p className="leading-relaxed">hola</p>
                    <div className="text-[10px] text-emerald-200/80 text-right flex items-center justify-end gap-1">
                      <span>06/11 04:26</span>
                      <span>✓</span>
                    </div>
                  </div>
                </div>
                <div className="flex justify-end">
                  <div className="bg-[#1b4d3e] text-white rounded-xl rounded-tr-xs px-3.5 py-2.5 max-w-[85%] sm:max-w-[70%] shadow-2xs text-xs space-y-1">
                    <div className="text-[11px] font-semibold text-emerald-200">
                      Tienda
                    </div>
                    <p className="leading-relaxed">en que te podemos ayudar</p>
                    <div className="text-[10px] text-emerald-200/80 text-right flex items-center justify-end gap-1">
                      <span>06/11 04:26</span>
                      <span>✓</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Bottom Chat Input or Completed Banner matching screenshots */}
          {chatMode === 'COMPLETADO' ? (
            <div className="p-3.5 border-t border-slate-200 bg-white text-xs text-slate-500">
              Este chat está completado. Reábrelo para volver a responder.
            </div>
          ) : (
            <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 bg-white flex items-center gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Escribe una respuesta como la tienda..."
                className="flex-1 px-4 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none text-slate-800 focus:border-[#1b4d3e] placeholder-slate-400"
              />
              <button
                type="submit"
                className={`px-5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  inputText.trim()
                    ? 'bg-[#1b4d3e] hover:bg-[#164034] text-white shadow-2xs'
                    : 'bg-[#8ea89d] text-white hover:bg-[#1b4d3e]'
                }`}
              >
                Enviar
              </button>
            </form>
          )}

        </div>
      </div>
    </div>
  );
};
