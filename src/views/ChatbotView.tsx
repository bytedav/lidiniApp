import React, { useState } from 'react';
import { StoreSettings } from '../types';
import { 
  IoLogoWhatsapp, 
  IoSparklesOutline, 
  IoCheckmarkCircle, 
  IoPersonOutline, 
  IoSend, 
  IoHelpCircleOutline,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoPlayOutline,
  IoPhonePortraitOutline
} from 'react-icons/io5';

interface ChatbotViewProps {
  settings: StoreSettings;
}

interface ChatMessage {
  id: string;
  sender: 'client' | 'bot' | 'agent';
  text: string;
  time: string;
}

export const ChatbotView: React.FC<ChatbotViewProps> = ({ settings }) => {
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);
  const [chatState, setChatState] = useState<'ia' | 'personal' | 'completado'>('ia');
  
  // Interactive Simulator state
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      sender: 'client',
      text: '¡Hola! Quisiera saber el horario de atención de hoy y si tienen delivery',
      time: '10:32 AM',
    },
    {
      id: '2',
      sender: 'bot',
      text: `¡Hola! 👋 Bienvenido a *${settings.businessName}*. Hoy atendemos hasta las 22:00 hs. Contamos con delivery a toda la ciudad con un costo de S/ ${settings.deliveryCost?.toFixed(2) || '8.90'}. ¿Te gustaría ver nuestro catálogo o hacer un pedido?`,
      time: '10:32 AM',
    },
    {
      id: '3',
      sender: 'client',
      text: '¿Tienen la Cerveza Corona o Johnnie Walker Black?',
      time: '10:33 AM',
    },
    {
      id: '4',
      sender: 'bot',
      text: '¡Sí, tenemos ambos en stock! 🍻\n• *Cerveza Corona Extra Pack x6*: S/ 38.50 (Antes S/ 45.00)\n• *Whisky Johnnie Walker Black Label 750ml*: S/ 109.90\n\nPuedes armar tu pedido directamente desde nuestro catálogo online en https://pency.app/' + settings.username,
      time: '10:33 AM',
    },
  ]);
  const [inputText, setInputText] = useState('');

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const newMsg: ChatMessage = {
      id: String(Date.now()),
      sender: 'client',
      text: inputText.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, newMsg]);
    const userQuery = inputText.trim().toLowerCase();
    setInputText('');

    setTimeout(() => {
      let botResponse = `¡Entendido! Con gusto te ayudo con tu pedido en ${settings.businessName}. Si deseas finalizar tu compra, recuerda que puedes pagar con Yape, Plin, Efectivo o Tarjeta.`;
      if (userQuery.includes('precio') || userQuery.includes('cuanto') || userQuery.includes('cuesta')) {
        botResponse = `Nuestros precios están actualizados en el catálogo con ofertas de hasta 40% OFF. ¿Hay algún producto específico que busques?`;
      } else if (userQuery.includes('pago') || userQuery.includes('yape') || userQuery.includes('tarjeta')) {
        botResponse = `Aceptamos Yape / Plin al ${settings.whatsappNumber}, Efectivo contra entrega, Transferencia y Mercado Pago.`;
      } else if (userQuery.includes('gracias') || userQuery.includes('ok')) {
        botResponse = `¡A ti! Estamos a tu disposición para lo que necesites. 🙌`;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          sender: chatState === 'ia' ? 'bot' : 'agent',
          text: botResponse,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    }, 600);
  };

  const faqs = [
    {
      q: '¿Qué número se usa?',
      a: 'El WhatsApp de tu tienda. Nuestro equipo te acompaña durante toda la conexión para configurarlo sin perder tus chats previos.',
    },
    {
      q: '¿La IA responde sola todo el tiempo?',
      a: 'Solo mientras el chat está en estado IA. Puedes tomar cualquier conversación en el momento que quieras pasando el estado a PERSONAL.',
    },
    {
      q: '¿Dónde veo los pedidos que llegan por chat?',
      a: 'En tu panel de pedidos, junto con el resto de las órdenes generadas desde tu catálogo web de LIDINI.',
    },
    {
      q: '¿Tiene costo?',
      a: 'Escríbenos por WhatsApp y te contamos las condiciones y planes especiales adaptados a tu tienda.',
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-fade-in text-slate-800">
      {/* Top Banner Header matching image_2f88e096.png */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-emerald-100 text-emerald-800 rounded-lg">
            <IoLogoWhatsapp className="w-6 h-6 text-[#25D366]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Chatbot de WhatsApp con IA</h1>
            <p className="text-xs text-slate-500">
              Automatiza la atención a clientes, responde dudas sobre productos, precios y toma pedidos 24/7.
            </p>
          </div>
        </div>
      </div>

      {/* Cada chat tiene un estado matching image_2f88e096.png */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Cada chat tiene un estado</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Así sabes en todo momento quién está atendiendo cada conversación.
          </p>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
          {/* State 1: IA */}
          <div className="p-4 flex items-center gap-4 hover:bg-slate-50/50 transition-colors">
            <span className="px-2.5 py-1 bg-sky-100 text-sky-800 text-[11px] font-extrabold rounded-md uppercase tracking-wider shrink-0">
              IA
            </span>
            <span className="text-xs text-slate-700">
              La IA responde automáticamente al cliente según tu catálogo, precios y horarios.
            </span>
          </div>

          {/* State 2: PERSONAL */}
          <div className="p-4 flex items-center gap-4 hover:bg-slate-50/50 transition-colors">
            <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-[11px] font-extrabold rounded-md uppercase tracking-wider shrink-0">
              PERSONAL
            </span>
            <span className="text-xs text-slate-700">
              Atiendes tú: la IA deja de responder en ese chat hasta que se lo devuelvas.
            </span>
          </div>

          {/* State 3: COMPLETADO */}
          <div className="p-4 flex items-center gap-4 hover:bg-slate-50/50 transition-colors">
            <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-[11px] font-extrabold rounded-md uppercase tracking-wider shrink-0">
              COMPLETADO
            </span>
            <span className="text-xs text-slate-700">
              La conversación está cerrada. Puedes reabrirla cuando lo necesites.
            </span>
          </div>
        </div>
      </div>

      {/* Live Interactive Simulator Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Chat Simulator Phone */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <IoPhonePortraitOutline className="w-5 h-5 text-emerald-700" />
              <h3 className="font-bold text-sm text-slate-900">Simulador de WhatsApp en vivo</h3>
            </div>
            <div className="flex items-center gap-1.5 text-xs bg-slate-100 p-1 rounded-lg">
              <button
                onClick={() => setChatState('ia')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                  chatState === 'ia' ? 'bg-sky-600 text-white' : 'text-slate-600'
                }`}
              >
                Modo IA
              </button>
              <button
                onClick={() => setChatState('personal')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                  chatState === 'personal' ? 'bg-amber-600 text-white' : 'text-slate-600'
                }`}
              >
                Personal
              </button>
            </div>
          </div>

          {/* Phone Frame */}
          <div className="border border-slate-300 rounded-2xl overflow-hidden shadow-inner bg-[#efeae2]">
            {/* WhatsApp Top bar */}
            <div className="bg-[#075e54] text-white p-3 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-emerald-200 text-emerald-900 font-bold flex items-center justify-center text-xs overflow-hidden">
                  {settings.logoUrl ? (
                    <img src={settings.logoUrl} alt="Logo" className="w-full h-full object-cover" />
                  ) : (
                    settings.businessName.substring(0, 2).toUpperCase()
                  )}
                </div>
                <div>
                  <h4 className="font-bold text-xs leading-tight">{settings.businessName}</h4>
                  <span className="text-[10px] text-emerald-200">En línea · Atendido por {chatState === 'ia' ? 'IA Lidini' : 'Asesor'}</span>
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                chatState === 'ia' ? 'bg-sky-500 text-white' : 'bg-amber-500 text-white'
              }`}>
                {chatState.toUpperCase()}
              </span>
            </div>

            {/* Chat Body */}
            <div className="p-4 space-y-3 h-80 overflow-y-auto text-xs">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.sender === 'client' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[80%] rounded-lg px-3 py-2 text-xs shadow-2xs whitespace-pre-line leading-relaxed ${
                      m.sender === 'client'
                        ? 'bg-[#dcf8c6] text-slate-800 rounded-tr-none'
                        : 'bg-white text-slate-900 rounded-tl-none border border-slate-200/50'
                    }`}
                  >
                    <p>{m.text}</p>
                    <span className="text-[9px] text-slate-400 block text-right mt-1">
                      {m.time}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Input Bar */}
            <form onSubmit={handleSendMessage} className="p-2 bg-[#f0f2f5] flex items-center gap-2 border-t border-slate-200">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Escribe como cliente (ej: ¿Tienen stock?)"
                className="flex-1 px-3 py-2 bg-white rounded-full text-xs outline-none border border-slate-300 focus:border-[#075e54]"
              />
              <button
                type="submit"
                className="w-8 h-8 rounded-full bg-[#075e54] text-white flex items-center justify-center hover:bg-[#128c7e] transition-colors cursor-pointer shrink-0"
              >
                <IoSend className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>

        {/* Right: Connect Box & Benefits */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-6 space-y-4">
            <span className="inline-block px-2.5 py-1 bg-[#1b4d3e] text-white text-[11px] font-bold rounded-md">
              Prueba Gratis 15 Días
            </span>
            <h3 className="text-xl font-bold text-slate-900 leading-snug">
              ¿Listo para vender en automático por WhatsApp?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Conecta tu número comercial con LIDINI. Tus clientes podrán consultar el menú, ver fotos de productos, calcular costos de envío y pagar sin esperar a que un asesor esté disponible.
            </p>
            <div className="space-y-2 pt-2 text-xs text-slate-700">
              <div className="flex items-center gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Respuestas en menos de 3 segundos</span>
              </div>
              <div className="flex items-center gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Sincronización total con tu inventario de LIDINI</span>
              </div>
              <div className="flex items-center gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Traspaso a un humano con un solo clic</span>
              </div>
            </div>
            <div className="pt-2">
              <button
                onClick={() => alert('¡Solicitud de activación iniciada! Nuestro soporte te contactará vía WhatsApp al +51 963 793 190 para vincular el QR.')}
                className="w-full py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded-xl transition-colors shadow-sm cursor-pointer flex items-center justify-center gap-2"
              >
                <IoLogoWhatsapp className="w-4 h-4 text-[#25D366]" />
                <span>Activar Chatbot para mi WhatsApp</span>
              </button>
            </div>
          </div>

          {/* Preguntas frecuentes matching image_2f88e096.png */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h3 className="font-bold text-base text-slate-900">Preguntas frecuentes</h3>
            <div className="space-y-3">
              {faqs.map((faq, idx) => {
                const isOpen = expandedFaq === idx;
                return (
                  <div key={idx} className="border border-slate-100 rounded-xl overflow-hidden">
                    <button
                      onClick={() => setExpandedFaq(isOpen ? null : idx)}
                      className="w-full text-left p-3.5 flex items-center justify-between text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <IoHelpCircleOutline className="w-4 h-4 text-emerald-600" />
                        {faq.q}
                      </span>
                      {isOpen ? (
                        <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
                      ) : (
                        <IoChevronDownOutline className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-3.5 pb-3.5 text-xs text-slate-600 leading-relaxed border-t border-slate-100 pt-2 bg-slate-50/40">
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
    </div>
  );
};
