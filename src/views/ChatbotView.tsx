import React, { useState } from 'react';
import { 
  IoFlashOutline, 
  IoPersonOutline, 
  IoChatbubbleEllipsesOutline, 
  IoHelpCircleOutline, 
  IoCheckmarkOutline, 
  IoCloseOutline, 
  IoQrCodeOutline, 
  IoChevronForwardOutline, 
  IoArrowBackOutline,
  IoPhonePortraitOutline
} from 'react-icons/io5';

export const ChatbotView: React.FC = () => {
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isQrScreen, setIsQrScreen] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [showDemoChatModal, setShowDemoChatModal] = useState(false);

  // If user accepted and is on QR screen
  if (isQrScreen) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 text-center space-y-6 animate-fade-in">
        <button
          onClick={() => setIsQrScreen(false)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          <IoArrowBackOutline className="w-4 h-4" />
          <span>Volver a la información</span>
        </button>

        {/* Status badge */}
        <div>
          <span className="inline-block px-3 py-1 bg-amber-100 text-amber-800 text-xs font-extrabold uppercase tracking-wider rounded">
            {isConnected ? 'WHATSAPP CONECTADO' : 'WHATSAPP DESCONECTADO'}
          </span>
        </div>

        {/* Title & description */}
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Vincula el WhatsApp de tu tienda
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
            Escanea el código QR con el teléfono de la tienda para que el bot empiece (o vuelva) a responder los mensajes.
          </p>
        </div>

        {/* QR Code Container matching screenshot 51 */}
        <div className="max-w-xs mx-auto bg-white p-6 rounded-2xl border border-slate-200 shadow-xl flex flex-col items-center justify-center">
          {/* Detailed QR pattern SVG */}
          <svg className="w-56 h-56 text-slate-900" viewBox="0 0 100 100" fill="currentColor">
            {/* Top-left marker */}
            <rect x="5" y="5" width="28" height="28" rx="4" fill="currentColor" />
            <rect x="9" y="9" width="20" height="20" rx="2" fill="white" />
            <rect x="13" y="13" width="12" height="12" rx="1" fill="currentColor" />

            {/* Top-right marker */}
            <rect x="67" y="5" width="28" height="28" rx="4" fill="currentColor" />
            <rect x="71" y="9" width="20" height="20" rx="2" fill="white" />
            <rect x="75" y="13" width="12" height="12" rx="1" fill="currentColor" />

            {/* Bottom-left marker */}
            <rect x="5" y="67" width="28" height="28" rx="4" fill="currentColor" />
            <rect x="9" y="71" width="20" height="20" rx="2" fill="white" />
            <rect x="13" y="75" width="12" height="12" rx="1" fill="currentColor" />

            {/* Simulated QR data grid */}
            <rect x="38" y="10" width="5" height="5" />
            <rect x="48" y="10" width="10" height="5" />
            <rect x="38" y="20" width="15" height="5" />
            <rect x="58" y="20" width="5" height="5" />
            <rect x="42" y="28" width="8" height="5" />
            <rect x="54" y="28" width="6" height="5" />

            <rect x="10" y="38" width="5" height="10" />
            <rect x="20" y="38" width="10" height="5" />
            <rect x="10" y="52" width="15" height="5" />
            <rect x="30" y="45" width="5" height="15" />

            <rect x="38" y="38" width="24" height="24" rx="2" fill="#1b4d3e" />
            <circle cx="50" cy="50" r="6" fill="white" />

            <rect x="68" y="38" width="12" height="5" />
            <rect x="84" y="38" width="6" height="10" />
            <rect x="72" y="48" width="18" height="5" />
            <rect x="68" y="58" width="8" height="5" />
            <rect x="80" y="58" width="10" height="5" />

            <rect x="38" y="68" width="8" height="8" />
            <rect x="50" y="68" width="12" height="5" />
            <rect x="38" y="80" width="24" height="5" />
            <rect x="46" y="88" width="10" height="5" />

            <rect x="68" y="68" width="6" height="12" />
            <rect x="78" y="68" width="12" height="5" />
            <rect x="78" y="78" width="8" height="12" />
            <rect x="70" y="85" width="5" height="10" />
            <rect x="90" y="82" width="5" height="10" />
          </svg>

          <button
            onClick={() => setIsConnected(!isConnected)}
            className="mt-4 text-xs font-bold text-[#1b4d3e] hover:underline cursor-pointer"
          >
            {isConnected ? 'Simular desconexión' : 'Simular vinculación exitosa ✓'}
          </button>
        </div>

        {/* Steps */}
        <div className="max-w-md mx-auto text-left space-y-2 text-xs text-slate-700 bg-slate-50 p-6 rounded-xl border border-slate-200">
          <div className="flex items-start gap-2">
            <span className="font-bold text-slate-900">1.</span>
            <span>Abre WhatsApp en el teléfono de la tienda.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="font-bold text-slate-900">2.</span>
            <span>Toca Menú o Configuración &rarr; Dispositivos vinculados &rarr; Vincular un dispositivo.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="font-bold text-slate-900">3.</span>
            <span>Apunta la cámara a este código.</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-12">
      {/* Terms and conditions Modal matching screenshot 50 */}
      {showTermsModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full p-6 relative border border-slate-200">
            <button
              onClick={() => setShowTermsModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-bold text-slate-900 mb-3">
              Prueba el chatbot gratis por 15 días
            </h3>

            {/* Scrollable Terms Box */}
            <div className="border border-slate-200 rounded-lg p-4 bg-[#f8fafc] text-xs text-slate-700 max-h-72 overflow-y-auto space-y-3">
              <div>
                <span className="font-bold text-slate-900 block">
                  Términos y condiciones del Chatbot de WhatsApp de Lidini
                </span>
                <span className="text-[10px] text-slate-400">4 nov 2026</span>
              </div>

              <p className="leading-relaxed">
                Estos términos regulan el uso del Chatbot de WhatsApp de Lidini ("el Chatbot") por parte de las tiendas que lo activan ("la Tienda"). Al activar y vincular el Chatbot, la Tienda acepta estos términos, que complementan los términos generales de uso de Lidini.
              </p>

              <div className="space-y-1.5">
                <span className="font-bold text-slate-900 block">1. El servicio</span>
                <p className="leading-relaxed">
                  El Chatbot atiende el número de WhatsApp de la Tienda de forma automática. Con la información que la Tienda tiene cargada en Lidini:
                </p>
                <ul className="list-disc list-inside space-y-1 pl-1">
                  <li>responde consultas sobre horarios, dirección, contacto, medios de pago, pedido mínimo, productos y precios;</li>
                  <li>arma pedidos con el cliente, le pregunta las opciones de cada producto y los datos que la Tienda configuró en su checkout;</li>
                  <li>registra en Lidini los pedidos que el cliente confirma de forma explícita, igual que un pedido hecho en la tienda online;</li>
                </ul>
              </div>
            </div>

            {/* Terms checkbox */}
            <div className="pt-4">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] accent-[#1b4d3e]"
                />
                <span className="text-xs text-slate-700 font-medium">
                  Leí y acepto los términos y condiciones del Chatbot de WhatsApp de Lidini.
                </span>
              </label>
            </div>

            <button
              disabled={!acceptedTerms}
              onClick={() => {
                setShowTermsModal(false);
                setIsQrScreen(true);
              }}
              className={`w-full py-3 mt-4 rounded-md font-bold text-xs transition-colors cursor-pointer ${
                acceptedTerms
                  ? 'bg-[#1b4d3e] hover:bg-[#164034] text-white shadow-sm'
                  : 'bg-[#a3b8b0] text-white cursor-not-allowed'
              }`}
            >
              Aceptar y vincular WhatsApp
            </button>
          </div>
        </div>
      )}

      {/* Demo chat modal */}
      {showDemoChatModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full p-5 relative border border-slate-200">
            <button
              onClick={() => setShowDemoChatModal(false)}
              className="absolute top-3 right-3 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <h3 className="font-bold text-slate-900 text-sm mb-3">
              Simulador de Asistente WhatsApp
            </h3>
            <div className="bg-[#e5ddd5] p-3 rounded-lg space-y-2 text-xs mb-4">
              <div className="bg-white p-2 rounded shadow-2xs max-w-[80%] text-slate-800">
                ¡Hola! Bienvenido a demon1 👋 ¿En qué te puedo ayudar hoy?
              </div>
              <div className="bg-[#dcf8c6] p-2 rounded shadow-2xs max-w-[80%] ml-auto text-slate-800">
                Hola, ¿tienen chaqueta de cuero vegetal?
              </div>
              <div className="bg-white p-2 rounded shadow-2xs max-w-[80%] text-slate-800">
                ¡Sí! Tenemos la Chaqueta de cuero vegetal con apliques por $ 5000. ¿Deseas agregarla a tu pedido?
              </div>
            </div>
            <button
              onClick={() => setShowDemoChatModal(false)}
              className="w-full py-2 bg-[#1b4d3e] text-white font-bold text-xs rounded"
            >
              Cerrar prueba
            </button>
          </div>
        </div>
      )}

      {/* Hero Section matching screenshot 45 */}
      <div className="text-center space-y-4 max-w-3xl mx-auto">
        <span className="inline-block px-3 py-0.5 bg-emerald-100 text-emerald-800 text-[11px] font-bold uppercase tracking-wider rounded-full">
          NUEVO
        </span>

        <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
          Vende por WhatsApp con un asistente con IA
        </h1>

        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl mx-auto">
          Conectamos el WhatsApp de tu tienda a un asistente con inteligencia artificial que responde a tus clientes y toma pedidos. Tú sigues todas las conversaciones desde aquí y tomas el control cuando quieras.
        </p>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            onClick={() => setShowTermsModal(true)}
            className="flex items-center gap-2 px-6 py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs sm:text-sm font-bold rounded-full transition-colors shadow-sm cursor-pointer"
          >
            <IoChatbubbleEllipsesOutline className="w-4 h-4" />
            <span>Probar gratis 15 días</span>
          </button>

          <button
            onClick={() => setShowDemoChatModal(true)}
            className="flex items-center gap-2 px-6 py-3 bg-white hover:bg-slate-50 text-[#1b4d3e] border border-[#1b4d3e] text-xs sm:text-sm font-bold rounded-full transition-colors cursor-pointer"
          >
            <IoFlashOutline className="w-4 h-4 text-[#1b4d3e]" />
            <span>Prueba cómo funciona</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-500 pt-1">
          Actívalo tú mismo en un minuto: aceptas los términos, vinculas tu WhatsApp y listo. Sin costo durante 15 días.
        </p>
        <p className="text-[11px] text-slate-500">
          Chatea con nuestro bot de prueba y mira cómo atendería a tus clientes.
        </p>

        <a
          href="#guia"
          onClick={(e) => e.preventDefault()}
          className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 underline font-medium pt-1"
        >
          <IoHelpCircleOutline className="w-3.5 h-3.5" />
          <span>Ver guía del chatbot</span>
        </a>
      </div>

      {/* Section: Qué incluye matching screenshot 46 */}
      <div className="space-y-4 pt-6">
        <h2 className="text-base font-bold text-slate-900">
          Qué incluye
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1 */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3 shadow-2xs">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-[#1b4d3e] flex items-center justify-center">
              <IoFlashOutline className="w-5 h-5 text-emerald-800" />
            </div>
            <h3 className="font-bold text-sm text-slate-900">
              Atención y pedidos con IA
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Responde a tus clientes al instante y a cualquier hora con la información de tu catálogo, y toma pedidos que entran a tu panel como siempre.
            </p>
          </div>

          {/* Card 2 */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3 shadow-2xs">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-[#1b4d3e] flex items-center justify-center">
              <IoPersonOutline className="w-5 h-5 text-emerald-800" />
            </div>
            <h3 className="font-bold text-sm text-slate-900">
              Tú tienes el control
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Con un clic pasas una conversación a atención personal y respondes tú. Cuando termines, se la devuelves a la IA.
            </p>
          </div>

          {/* Card 3 */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3 shadow-2xs">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-[#1b4d3e] flex items-center justify-center">
              <IoChatbubbleEllipsesOutline className="w-5 h-5 text-emerald-800" />
            </div>
            <h3 className="font-bold text-sm text-slate-900">
              Todos tus chats en un solo lugar
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Una bandeja en tiempo real con el número de tu tienda, mensajes sin leer y palomitas de enviado, entregado y leído.
            </p>
          </div>
        </div>
      </div>

      {/* Section: Cómo se activa matching screenshot 46 */}
      <div className="space-y-4 pt-4">
        <h2 className="text-base font-bold text-slate-900">
          Cómo se activa
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3 shadow-2xs">
            <div className="w-8 h-8 rounded-full bg-[#1b4d3e] text-white font-bold flex items-center justify-center text-xs">
              1
            </div>
            <h3 className="font-bold text-sm text-slate-900">
              Activa la prueba
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Acepta los términos y condiciones y el chatbot queda activo por 15 días, gratis.
            </p>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3 shadow-2xs">
            <div className="w-8 h-8 rounded-full bg-[#1b4d3e] text-white font-bold flex items-center justify-center text-xs">
              2
            </div>
            <h3 className="font-bold text-sm text-slate-900">
              Vincula tu número
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Escanea el código QR con el WhatsApp de tu tienda, desde esta misma pestaña.
            </p>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3 shadow-2xs">
            <div className="w-8 h-8 rounded-full bg-[#1b4d3e] text-white font-bold flex items-center justify-center text-xs">
              3
            </div>
            <h3 className="font-bold text-sm text-slate-900">
              Listo para vender
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tus conversaciones empiezan a aparecer en esta pestaña y la IA comienza a responder.
            </p>
          </div>
        </div>
      </div>

      {/* Section: Cada chat tiene un estado matching screenshot 47 */}
      <div className="space-y-4 pt-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Cada chat tiene un estado
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Así sabes en todo momento quién está atendiendo cada conversación.
          </p>
        </div>

        <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white divide-y divide-slate-100 shadow-2xs text-xs">
          <div className="p-4 flex items-center gap-6">
            <span className="w-24 text-center px-2 py-1 bg-blue-100 text-blue-800 font-extrabold text-[11px] rounded tracking-wider shrink-0">
              IA
            </span>
            <span className="text-slate-700">
              La IA responde automáticamente al cliente.
            </span>
          </div>

          <div className="p-4 flex items-center gap-6">
            <span className="w-24 text-center px-2 py-1 bg-amber-100 text-amber-800 font-extrabold text-[11px] rounded tracking-wider shrink-0">
              PERSONAL
            </span>
            <span className="text-slate-700">
              Atiendes tú: la IA deja de responder en ese chat hasta que se lo devuelvas.
            </span>
          </div>

          <div className="p-4 flex items-center gap-6">
            <span className="w-24 text-center px-2 py-1 bg-emerald-100 text-emerald-800 font-extrabold text-[11px] rounded tracking-wider shrink-0">
              COMPLETADO
            </span>
            <span className="text-slate-700">
              La conversación está cerrada. Puedes reabrirla cuando lo necesites.
            </span>
          </div>
        </div>
      </div>

      {/* Section: Preguntas frecuentes matching screenshot 48 */}
      <div className="space-y-6 pt-4">
        <h2 className="text-base font-bold text-slate-900">
          Preguntas frecuentes
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 text-xs">
          <div className="space-y-1.5">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
              <IoHelpCircleOutline className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>¿Qué número se usa?</span>
            </h4>
            <p className="text-slate-600 leading-relaxed pl-5">
              El WhatsApp de tu tienda. Nuestro equipo te acompaña durante toda la conexión.
            </p>
          </div>

          <div className="space-y-1.5">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
              <IoHelpCircleOutline className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>¿La IA responde sola todo el tiempo?</span>
            </h4>
            <p className="text-slate-600 leading-relaxed pl-5">
              Solo mientras el chat está en estado IA. Puedes tomar cualquier conversación en el momento que quieras.
            </p>
          </div>

          <div className="space-y-1.5">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
              <IoHelpCircleOutline className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>¿Dónde veo los pedidos que llegan por chat?</span>
            </h4>
            <p className="text-slate-600 leading-relaxed pl-5">
              En tu panel de pedidos, junto con el resto de los pedidos de tu tienda.
            </p>
          </div>

          <div className="space-y-1.5">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
              <IoHelpCircleOutline className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>¿Tiene costo?</span>
            </h4>
            <p className="text-slate-600 leading-relaxed pl-5">
              Escríbenos por WhatsApp y te contamos las condiciones para tu tienda.
            </p>
          </div>
        </div>
      </div>

      {/* Bottom CTA Card matching screenshot 49 */}
      <div className="bg-[#eff7f3] border border-emerald-200/80 rounded-2xl p-8 text-center space-y-4">
        <h3 className="text-lg sm:text-xl font-bold text-slate-900">
          ¿Listo para vender por WhatsApp?
        </h3>
        <p className="text-xs text-slate-600">
          Activa la prueba gratis de 15 días y vincula el WhatsApp de tu tienda desde aquí.
        </p>
        <button
          onClick={() => setShowTermsModal(true)}
          className="inline-flex items-center gap-2 px-6 py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs sm:text-sm font-bold rounded-full transition-colors shadow-sm cursor-pointer"
        >
          <IoChatbubbleEllipsesOutline className="w-4 h-4" />
          <span>Probar gratis 15 días</span>
        </button>
      </div>
    </div>
  );
};
