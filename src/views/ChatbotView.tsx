import React, { useState } from 'react';
import { StoreSettings, Product } from '../types';
import { 
  IoLogoWhatsapp, 
  IoQrCodeOutline, 
  IoCheckmarkCircle, 
  IoCloseOutline, 
  IoSparklesOutline, 
  IoSendOutline, 
  IoTimeOutline, 
  IoPersonOutline, 
  IoHardwareChipOutline, 
  IoHelpCircleOutline, 
  IoChevronDownOutline, 
  IoChevronUpOutline, 
  IoRefreshOutline,
  IoPhonePortraitOutline,
  IoFlashOutline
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
  const [isConnected, setIsConnected] = useState(false);
  const [showQrScanView, setShowQrScanView] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [isBotActive, setIsBotActive] = useState(true);
  const [chatMode, setChatMode] = useState<'IA' | 'PERSONAL' | 'COMPLETADO'>('IA');
  const [qrCountdown, setQrCountdown] = useState(45);

  const handleSimulateQrSuccess = () => {
    setIsConnected(true);
    setShowQrModal(false);
  };

  const [welcomeMessage, setWelcomeMessage] = useState(
    settings.chatbotWelcomeMsg || `¡Hola! 👋 Bienvenido a ${settings.businessName || 'nuestra tienda'}. Soy tu asistente virtual impulsado por IA. ¿En qué te puedo ayudar hoy? Puedes consultarme sobre productos, precios, envíos o hacer un pedido.`
  );
  const [customInstructions, setCustomInstructions] = useState(
    settings.chatbotInstructions || 'Sé muy amable y conciso. Recomienda productos populares de la tienda cuando pregunten. Si el cliente pide algo fuera de stock, ofrece alternativas.'
  );
  const [transferToHuman, setTransferToHuman] = useState(true);
  const [workingHoursOnly, setWorkingHoursOnly] = useState(false);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);

  // Chat simulator state
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm1',
      sender: 'customer',
      text: '¡Hola! ¿Tienen disponible la Chaqueta de cuero?',
      time: '10:32',
    },
    {
      id: 'm2',
      sender: 'bot',
      text: '¡Hola! Sí, tenemos la Chaqueta de cuero vegetal disponible en nuestra categoría denu a S/ 5,000.00 con opciones de adicionales como queso cheddar y bacon. ¿Te gustaría que te tome el pedido o prefieres ver la guía de tallas?',
      time: '10:32',
    },
    {
      id: 'm3',
      sender: 'customer',
      text: '¿Hacen envíos a domicilio y qué métodos de pago aceptan?',
      time: '10:33',
    },
    {
      id: 'm4',
      sender: 'bot',
      text: '¡Sí! Realizamos envíos a domicilio. Aceptamos Efectivo, Transferencia Bancaria (BCP / BBVA) y Billeteras Digitales (Yape / Plin). 🚚📦 ¿Deseas coordinar tu entrega ahora?',
      time: '10:33',
    },
  ]);
  const [inputText, setInputText] = useState('');

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'customer',
      text: inputText.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInputText('');

    if (chatMode === 'IA') {
      setTimeout(() => {
        const query = userMsg.text.toLowerCase();
        let reply = '';
        if (query.includes('precio') || query.includes('cuanto') || query.includes('cuesta')) {
          const sampleProd = products[0];
          reply = sampleProd 
            ? `Nuestros precios van desde S/ ${sampleProd.price.toFixed(2)}. Por ejemplo, "${sampleProd.name}" cuesta S/ ${sampleProd.price.toFixed(2)}.`
            : 'Puedes consultar los precios actualizados en nuestro catálogo.';
        } else if (query.includes('pago') || query.includes('yape') || query.includes('tarjeta')) {
          reply = 'Aceptamos pagos por Yape, Plin, Transferencia bancaria y Efectivo contra entrega.';
        } else if (query.includes('envio') || query.includes('delivery') || query.includes('domicilio')) {
          reply = 'Hacemos envíos rápidos y seguros a todo el país. El costo se calcula automáticamente al indicar tu dirección.';
        } else if (query.includes('humano') || query.includes('persona') || query.includes('asesor')) {
          reply = 'Te comunico de inmediato con un asesor humano. En unos momentos uno de nuestros compañeros continuará la conversación contigo.';
          setChatMode('PERSONAL');
        } else {
          reply = `¡Con gusto te ayudo! Tenemos productos disponibles en ${products.map(p => p.category).filter((v, i, a) => a.indexOf(v) === i).slice(0, 3).join(', ')}. ¿Te gustaría realizar una orden ahora mismo?`;
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `bot-${Date.now()}`,
            sender: 'bot',
            text: reply,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }, 900);
    }
  };

  const faqs = [
    {
      q: '¿Funciona con WhatsApp regular o requiero WhatsApp Business?',
      a: 'Funciona tanto con WhatsApp regular personal como con WhatsApp Business. Simplemente vinculas tu número escaneando el código QR desde Dispositivos Vinculados, igual que cuando abres WhatsApp Web.',
    },
    {
      q: '¿Qué sucede si se apaga mi celular o pierdo conexión a internet?',
      a: 'A diferencia de otros sistemas, el Asistente IA de LIDINI corre en servidores en la nube dedicados. Mientras tu sesión de WhatsApp esté activa, el bot continuará respondiendo a tus clientes aunque tu teléfono esté apagado o sin batería.',
    },
    {
      q: '¿El asistente conoce en tiempo real el stock y precios de mis productos?',
      a: '¡Sí! El bot está conectado directamente a tu base de datos de LIDINI. Si modificas un precio, cambias el stock o creas un nuevo producto en tu panel, el bot lo sabrá al instante.',
    },
    {
      q: '¿Cómo puedo intervenir en una conversación si quiero responder yo mismo?',
      a: 'Puedes responder directamente desde tu teléfono en cualquier momento. El sistema detecta automáticamente cuando tú escribes y pasa el chat a estado "PERSONAL" para que el bot no interrumpa tu atención.',
    },
  ];

  // RENDER: DISCONNECTED VIEW (matching image_1c4c8424.png)
  if (!isConnected && !showQrScanView) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-6 animate-fade-in">
        {/* Soft pink badge */}
        <div>
          <span className="inline-block px-3 py-1 bg-[#fee2e2] text-[#991b1b] text-[11px] font-bold uppercase tracking-wider rounded-md">
            WHATSAPP DESCONECTADO
          </span>
        </div>

        {/* Title matching screenshot */}
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
          Vincula el WhatsApp de tu tienda
        </h1>

        {/* Subtitle matching screenshot */}
        <p className="text-sm sm:text-base text-slate-600 max-w-lg mx-auto leading-relaxed">
          Escanea el código QR con el teléfono de la tienda para que el bot empiece (o vuelva) a responder los mensajes.
        </p>

        {/* Volver a vincular button */}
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

        {/* Quick helper link to test simulator */}
        <div className="pt-12 text-xs text-slate-400">
          <button
            type="button"
            onClick={() => setIsConnected(true)}
            className="text-slate-500 hover:text-emerald-800 underline cursor-pointer"
          >
            (Simular conexión activa para ver panel de configuración y chat IA)
          </button>
        </div>
      </div>
    );
  }

  // RENDER: QR SCAN VIEW (matching image_e9c326e5.png)
  if (!isConnected && showQrScanView) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center space-y-6 animate-fade-in">
        {/* Amber badge */}
        <div>
          <span className="inline-block px-3 py-1 bg-[#fef3c7] text-[#92400e] text-[11px] font-bold uppercase tracking-wider rounded-md">
            WHATSAPP DESCONECTADO
          </span>
        </div>

        {/* Title */}
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
          Vincula el WhatsApp de tu tienda
        </h1>

        {/* Subtitle */}
        <p className="text-sm sm:text-base text-slate-600 max-w-lg mx-auto leading-relaxed">
          Escanea el código QR con el teléfono de la tienda para que el bot empiece (o vuelva) a responder los mensajes.
        </p>

        {/* QR Code Container matching screenshot */}
        <div className="pt-2 flex justify-center">
          <div 
            onClick={() => setIsConnected(true)}
            className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-sm inline-block cursor-pointer hover:border-emerald-600 transition-all group"
            title="Haz clic para vincular exitosamente"
          >
            <div className="w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center relative">
              <svg viewBox="0 0 100 100" className="w-full h-full text-slate-900">
                {/* Outer corners */}
                <rect x="5" y="5" width="26" height="26" rx="3" fill="none" stroke="currentColor" strokeWidth="3.5" />
                <rect x="11" y="11" width="14" height="14" rx="1.5" fill="currentColor" />
                <rect x="69" y="5" width="26" height="26" rx="3" fill="none" stroke="currentColor" strokeWidth="3.5" />
                <rect x="75" y="11" width="14" height="14" rx="1.5" fill="currentColor" />
                <rect x="5" y="69" width="26" height="26" rx="3" fill="none" stroke="currentColor" strokeWidth="3.5" />
                <rect x="11" y="75" width="14" height="14" rx="1.5" fill="currentColor" />

                {/* QR matrix patterns */}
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

        {/* 3 Steps instructions matching screenshot */}
        <div className="max-w-md mx-auto text-left text-xs sm:text-sm text-slate-700 space-y-2 pt-2">
          <p>1. Abre WhatsApp en el teléfono de la tienda.</p>
          <p>2. Toca Menú o Configuración → Dispositivos vinculados → Vincular un dispositivo.</p>
          <p>3. Apunta la cámara a este código.</p>
        </div>

        {/* Back button */}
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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-fade-in">
      {/* Top Banner with Disconnect Button */}
      <div className="bg-gradient-to-r from-[#164e43] via-[#1b4d3e] to-[#0f3830] rounded-2xl p-6 sm:p-7 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-500/20 border border-emerald-400/30 rounded-full text-xs font-semibold text-emerald-300 mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>WhatsApp Vinculado</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold">
            Asistente IA activo en {settings.whatsappNumber ? `+51 ${settings.whatsappNumber}` : '+51 987 654 321'}
          </h2>
          <p className="text-xs text-emerald-100/80 mt-1">
            Tu bot está respondiendo mensajes de compradores en tiempo real con datos de tu catálogo.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsConnected(false);
            setShowQrScanView(false);
          }}
          className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl text-xs font-bold transition-all cursor-pointer"
        >
          Desconectar WhatsApp
        </button>
      </div>

      {/* Main 2-column layout: Left Simulator & Status / Right Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Live WhatsApp Simulator (Col 7) */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">

          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <span>Simulador de atención WhatsApp</span>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-semibold">En vivo</span>
              </h2>
              <p className="text-[11px] text-slate-500">Prueba cómo responde tu IA a las consultas de tus compradores</p>
            </div>

            {/* Chat Status Badges (matching screenshot requirement: IA, PERSONAL, COMPLETADO) */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-[10px] font-bold">
              {(['IA', 'PERSONAL', 'COMPLETADO'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setChatMode(mode)}
                  className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                    chatMode === mode
                      ? mode === 'IA' 
                        ? 'bg-[#1b4d3e] text-white shadow-xs' 
                        : mode === 'PERSONAL' 
                          ? 'bg-amber-600 text-white shadow-xs' 
                          : 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode === 'IA' && '🤖 IA'}
                  {mode === 'PERSONAL' && '👤 Personal'}
                  {mode === 'COMPLETADO' && '✅ Completado'}
                </button>
              ))}
            </div>
          </div>

          {/* WhatsApp Interface Mockup */}
          <div className="bg-[#efeae2] rounded-xl border border-slate-200 overflow-hidden flex flex-col h-[420px]">
            {/* Top WA Header */}
            <div className="bg-[#075E54] text-white px-4 py-2.5 flex items-center justify-between shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-emerald-200 text-[#075E54] font-bold text-xs flex items-center justify-center">
                  C
                </div>
                <div>
                  <div className="text-xs font-bold leading-tight">Cliente (Demo)</div>
                  <div className="text-[10px] text-emerald-200">
                    {chatMode === 'IA' && 'Asistente IA respondiendo automáticamente'}
                    {chatMode === 'PERSONAL' && 'Agente humano conectado'}
                    {chatMode === 'COMPLETADO' && 'Conversación finalizada'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                  chatMode === 'IA' ? 'bg-emerald-400 text-emerald-950' : 'bg-amber-400 text-amber-950'
                }`}>
                  {chatMode}
                </span>
              </div>
            </div>

            {/* Chat Messages scroll area */}
            <div className="flex-1 p-4 overflow-y-auto space-y-2.5 text-xs bg-[radial-gradient(#d1d7db_1px,transparent_1px)] [background-size:16px_16px]">
              {messages.map((m) => {
                const isUser = m.sender === 'customer';
                return (
                  <div
                    key={m.id}
                    className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-xl px-3.5 py-2 shadow-2xs relative leading-relaxed ${
                        isUser
                          ? 'bg-white text-slate-800 rounded-tl-xs'
                          : 'bg-[#d9fdd3] text-slate-900 rounded-tr-xs'
                      }`}
                    >
                      <p>{m.text}</p>
                      <div className="flex items-center justify-end gap-1 mt-1 text-[9px] text-slate-400">
                        <span>{m.time}</span>
                        {!isUser && <IoCheckmarkCircle className="w-3 h-3 text-sky-500" />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quick Prompt Pills */}
            <div className="bg-[#f0f2f5] px-3 py-1.5 border-t border-slate-200 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                '¿Qué tienen en oferta?',
                '¿Hacen envíos a Lima?',
                'Quiero hablar con un asesor',
                '¿Cuáles son los medios de pago?',
              ].map((pill, pIdx) => (
                <button
                  key={pIdx}
                  type="button"
                  onClick={() => setInputText(pill)}
                  className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-full text-[10px] text-slate-700 font-medium whitespace-nowrap cursor-pointer transition-colors shrink-0"
                >
                  {pill}
                </button>
              ))}
            </div>

            {/* Chat Input Bar */}
            <form onSubmit={handleSendMessage} className="bg-[#f0f2f5] p-2 flex items-center gap-2 border-t border-slate-200">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Escribe como si fueras un cliente..."
                className="flex-1 bg-white px-3.5 py-2 rounded-xl text-xs text-slate-800 outline-none border border-transparent focus:border-emerald-600"
              />
              <button
                type="submit"
                className="w-9 h-9 rounded-xl bg-[#1b4d3e] hover:bg-[#164034] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-2xs"
              >
                <IoSendOutline className="w-4 h-4 ml-0.5" />
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Settings & Configuration (Col 5) */}
        <div className="lg:col-span-5 space-y-5">
          
          {/* Main Bot Settings Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4 text-xs">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <IoSparklesOutline className="w-4 h-4 text-emerald-700" />
              <span>Configuración del Asistente</span>
            </h3>

            {/* Estado del bot toggle */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-[#edf2f7]">
              <div>
                <span className="font-bold text-slate-800 block">Asistente IA Activo</span>
                <span className="text-[11px] text-slate-500">Responde automáticamente a mensajes entrantes</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBotActive}
                  onChange={(e) => setIsBotActive(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
              </label>
            </div>

            {/* Mensaje de bienvenida */}
            <div className="space-y-1.5">
              <label className="font-bold text-slate-800 block">
                Mensaje de bienvenida automático <span className="text-emerald-600">*</span>
              </label>
              <textarea
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                rows={3}
                className="w-full p-2.5 bg-[#edf2f7] rounded-xl text-xs text-slate-800 outline-none border border-transparent focus:border-slate-300 focus:bg-white resize-y"
              />
              <span className="text-[10px] text-slate-400 block">
                Se enviará automáticamente cuando un cliente escriba por primera vez.
              </span>
            </div>

            {/* Instrucciones personalizadas / Prompt */}
            <div className="space-y-1.5">
              <label className="font-bold text-slate-800 block">
                Instrucciones adicionales para la IA
              </label>
              <textarea
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                rows={3}
                className="w-full p-2.5 bg-[#edf2f7] rounded-xl text-xs text-slate-800 outline-none border border-transparent focus:border-slate-300 focus:bg-white resize-y"
              />
              <span className="text-[10px] text-slate-400 block">
                Ej: Ofrece combos, aclara que los pedidos salen a las 4 PM, o sé amigable.
              </span>
            </div>

            {/* Toggles */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-700 font-medium">Derivar a humano si el cliente lo solicita</span>
                <input
                  type="checkbox"
                  checked={transferToHuman}
                  onChange={(e) => setTransferToHuman(e.target.checked)}
                  className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-700 font-medium">Activar solo fuera de horario comercial</span>
                <input
                  type="checkbox"
                  checked={workingHoursOnly}
                  onChange={(e) => setWorkingHoursOnly(e.target.checked)}
                  className="rounded text-[#1b4d3e] focus:ring-[#1b4d3e]"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => {
                if (onUpdateSettings) {
                  onUpdateSettings({
                    chatbotWelcomeMsg: welcomeMessage,
                    chatbotInstructions: customInstructions,
                    chatbotEnabled: isBotActive,
                  });
                }
                alert('¡Configuración del Asistente guardada exitosamente!');
              }}
              className="w-full py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-xl transition-colors cursor-pointer text-xs shadow-xs"
            >
              Guardar configuración
            </button>
          </div>

          {/* FAQ Accordion */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3 text-xs">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <IoHelpCircleOutline className="w-4 h-4 text-slate-500" />
              <span>Preguntas frecuentes</span>
            </h3>

            <div className="space-y-2">
              {faqs.map((faq, fIdx) => {
                const isOpen = expandedFaq === fIdx;
                return (
                  <div key={fIdx} className="border border-slate-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExpandedFaq(isOpen ? null : fIdx)}
                      className="w-full p-3 text-left font-bold text-slate-800 hover:bg-slate-50 flex items-center justify-between cursor-pointer transition-colors"
                    >
                      <span>{faq.q}</span>
                      <IoChevronDownOutline className={`w-3.5 h-3.5 text-slate-500 shrink-0 ml-2 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {isOpen && (
                      <div className="px-3 pb-3 text-slate-600 leading-relaxed border-t border-slate-100 pt-2 animate-fade-in text-[11px]">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================
          MODAL DE VINCULACIÓN QR WHATSAPP (ESTILO OFICIAL)
          ======================================================== */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 relative space-y-5 animate-scale-in">
            <button
              onClick={() => setShowQrModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#25D366] text-white flex items-center justify-center">
                <IoLogoWhatsapp className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Vincular WhatsApp a tu tienda
                </h3>
                <p className="text-xs text-slate-500">
                  Conexión segura oficial a través de Dispositivos Vinculados
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center pt-2">
              {/* Instructions steps */}
              <div className="sm:col-span-7 space-y-3 text-xs text-slate-700">
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-100 text-[#1b4d3e] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>Abre WhatsApp en tu teléfono.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-100 text-[#1b4d3e] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>Toca en <strong>Menú (⋮)</strong> en Android o en <strong>Ajustes (⚙)</strong> en iPhone.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-100 text-[#1b4d3e] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>Selecciona <strong>Dispositivos vinculados</strong> y luego <strong>Vincular un dispositivo</strong>.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-100 text-[#1b4d3e] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    4
                  </span>
                  <span>Apunta la cámara de tu teléfono hacia este código QR para escanearlo.</span>
                </div>
              </div>

              {/* QR Code Graphic Box */}
              <div className="sm:col-span-5 flex flex-col items-center justify-center p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                <div className="w-36 h-36 bg-white p-2 rounded-xl shadow-xs border border-slate-200 flex items-center justify-center relative">
                  <svg viewBox="0 0 100 100" className="w-full h-full text-slate-800">
                    {/* Corners */}
                    <rect x="5" y="5" width="25" height="25" rx="3" fill="none" stroke="currentColor" strokeWidth="4" />
                    <rect x="12" y="12" width="11" height="11" fill="currentColor" />
                    <rect x="70" y="5" width="25" height="25" rx="3" fill="none" stroke="currentColor" strokeWidth="4" />
                    <rect x="77" y="12" width="11" height="11" fill="currentColor" />
                    <rect x="5" y="70" width="25" height="25" rx="3" fill="none" stroke="currentColor" strokeWidth="4" />
                    <rect x="12" y="77" width="11" height="11" fill="currentColor" />
                    {/* Matrix dots */}
                    <rect x="38" y="8" width="8" height="8" fill="currentColor" />
                    <rect x="52" y="14" width="8" height="8" fill="currentColor" />
                    <rect x="38" y="26" width="8" height="8" fill="currentColor" />
                    <rect x="52" y="32" width="8" height="8" fill="currentColor" />
                    <rect x="8" y="44" width="8" height="8" fill="currentColor" />
                    <rect x="22" y="44" width="8" height="8" fill="currentColor" />
                    <rect x="36" y="44" width="12" height="12" fill="currentColor" />
                    <rect x="54" y="48" width="8" height="8" fill="currentColor" />
                    <rect x="68" y="44" width="8" height="8" fill="currentColor" />
                    <rect x="82" y="44" width="8" height="8" fill="currentColor" />
                    <rect x="38" y="62" width="8" height="8" fill="currentColor" />
                    <rect x="52" y="68" width="8" height="8" fill="currentColor" />
                    <rect x="68" y="62" width="8" height="8" fill="currentColor" />
                    <rect x="82" y="68" width="8" height="8" fill="currentColor" />
                    <rect x="38" y="80" width="8" height="8" fill="currentColor" />
                    <rect x="52" y="86" width="8" height="8" fill="currentColor" />
                    <rect x="68" y="80" width="8" height="8" fill="currentColor" />
                    <rect x="82" y="86" width="8" height="8" fill="currentColor" />
                    {/* Center WhatsApp Icon */}
                    <circle cx="50" cy="50" r="10" fill="#25D366" />
                  </svg>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-medium mt-2">
                  <IoRefreshOutline className="w-3.5 h-3.5" />
                  <span>Actualiza en {qrCountdown}s</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Cerrar
              </button>

              <button
                type="button"
                onClick={handleSimulateQrSuccess}
                className="px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-300" />
                <span>Simular vinculación exitosa</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
