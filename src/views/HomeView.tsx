import React, { useState } from 'react';
import { 
  InicioSubTab, 
  StoreSettings 
} from '../types';
import { 
  IoNotificationsOutline, 
  IoHelpCircleOutline, 
  IoCheckmarkCircleOutline, 
  IoColorPaletteOutline, 
  IoCubeOutline, 
  IoShareSocialOutline, 
  IoCopyOutline, 
  IoCheckmarkOutline, 
  IoSearchOutline, 
  IoDownloadOutline, 
  IoChevronForwardOutline, 
  IoCloseOutline, 
  IoSendOutline,
  IoChatbubbleOutline,
  IoSparklesOutline,
  IoArrowForwardOutline,
  IoOpenOutline
} from 'react-icons/io5';

interface HomeViewProps {
  settings: StoreSettings;
  onNavigateToTab: (tab: any, subtab?: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  settings,
  onNavigateToTab,
}) => {
  const [subTab, setSubTab] = useState<InicioSubTab>('general');
  const [reportPeriod, setReportPeriod] = useState('Ayer');
  const [orderStatus, setOrderStatus] = useState('Pendientes');
  const [orderSearchId, setOrderSearchId] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showNewsModal, setShowNewsModal] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  const storeUrl = `https://lidini.app/${settings.username || 'demon1'}`;

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(storeUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSendFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackText.trim()) return;
    setFeedbackSent(true);
    setTimeout(() => {
      setFeedbackSent(false);
      setShowFeedbackModal(false);
      setFeedbackText('');
    }, 1500);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Welcome Modal matching screenshot 6 */}
      {showWelcomeModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 relative border border-slate-100 animate-scale-in">
            <button
              onClick={() => setShowWelcomeModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <h3 className="text-xl font-bold text-slate-900 mb-4">
              ¡Di hola a tu nueva tienda!
            </h3>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              Para darte la bienvenida a Lidini, ¡disfruta <strong className="font-semibold text-slate-800">15 días de nuestro Plan Premium totalmente gratis</strong>! Al finalizar tu prueba, elige el mejor plan para ti.
            </p>
            <button
              onClick={() => setShowWelcomeModal(false)}
              className="w-full py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm rounded-md transition-colors cursor-pointer"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}

      {/* Feedback Modal matching screenshot 10 */}
      {showFeedbackModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full p-6 relative border border-slate-200">
            <button
              onClick={() => setShowFeedbackModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <h3 className="text-base font-bold text-slate-900 mb-2">
              Feedback
            </h3>
            <p className="text-xs text-slate-600 mb-4">
              Comparte tus ideas para mejorar nuestra plataforma
            </p>

            <form onSubmit={handleSendFeedback}>
              <textarea
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder="Escribe tu comentario o sugerencia aquí..."
                rows={4}
                className="w-full p-3 text-xs bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] focus:ring-1 focus:ring-[#1b4d3e] outline-none resize-y text-slate-900"
                required
              />

              <div className="flex justify-start gap-2.5 mt-4">
                <button
                  type="button"
                  onClick={() => setShowFeedbackModal(false)}
                  className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={feedbackSent}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#8ea89d] hover:bg-[#1b4d3e] rounded transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  {feedbackSent ? (
                    <>
                      <IoCheckmarkOutline className="w-3.5 h-3.5" />
                      <span>¡Enviado!</span>
                    </>
                  ) : (
                    <span>Enviar</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Novedades Drawer/Modal */}
      {showNewsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 relative border border-slate-100 animate-scale-in max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-emerald-100 text-[#1b4d3e] flex items-center justify-center font-bold text-xs">
                  🔔
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Novedades de la plataforma
                  </h3>
                  <p className="text-xs text-slate-500">
                    Últimas actualizaciones y mejoras añadidas a Lidini
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowNewsModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 py-4 space-y-3.5 text-xs text-slate-700 pr-1">
              <div className="p-3.5 bg-emerald-50/60 border border-emerald-200/80 rounded-xl space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-950">🤖 Nuevo Asistente IA para WhatsApp</span>
                  <span className="text-[10px] bg-emerald-200 text-emerald-800 font-bold px-1.5 py-0.5 rounded">Nuevo</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  Conecta tu número escaneando un código QR y deja que la Inteligencia Artificial atienda consultas de productos, stock y precios 24/7.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">📊 Actualización masiva por planilla Excel y CSV</span>
                  <span className="text-[10px] text-slate-400">Hace 3 días</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  Descarga la plantilla con tus productos, edita precios y stock en Excel y vuelve a subirla para actualizar cientos de artículos en un clic.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">🏷️ Notas al cliente y personalización de medios de pago</span>
                  <span className="text-[10px] text-slate-400">Hace 1 semana</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  Añade notas visibles al cliente con límite de caracteres y configura recargos o descuentos porcentuales por forma de pago.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">🛍️ Sincronización con Facebook Shops e Instagram</span>
                  <span className="text-[10px] text-slate-400">Hace 2 semanas</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  Genera tu feed XML automático para etiquetar tus productos directamente en Instagram Stories, Reels y publicaciones de Facebook.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setShowNewsModal(false)}
                className="px-5 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-xl hover:bg-[#164034] cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtab Header row */}
      <div className="flex items-center justify-between border-b border-slate-200 mb-6">
        <div className="flex space-x-6">
          <button
            onClick={() => setSubTab('general')}
            className={`py-3 text-sm font-bold transition-all relative cursor-pointer ${
              subTab === 'general'
                ? 'text-[#164e43]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            General
            {subTab === 'general' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#164e43]" />
            )}
          </button>

          <button
            onClick={() => setSubTab('pedidos')}
            className={`py-3 text-sm font-bold transition-all relative cursor-pointer ${
              subTab === 'pedidos'
                ? 'text-[#164e43]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pedidos
            {subTab === 'pedidos' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#164e43]" />
            )}
          </button>
        </div>

        {/* Novedades notification pill */}
        <button
          type="button"
          onClick={() => setShowNewsModal(true)}
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer hover:text-slate-900 transition-colors"
        >
          <span>Novedades</span>
          <div className="relative">
            <IoNotificationsOutline className="w-4 h-4 text-emerald-800" />
            <span className="absolute -top-1.5 -right-2 bg-red-500 text-white text-[9px] font-bold px-1 rounded-full">
              37
            </span>
          </div>
        </button>
      </div>

      {/* =========================================
          SUBTAB 1: GENERAL
          ========================================= */}
      {subTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column (Stats & Completion) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Card: Reporte */}
            <div className="bg-[#f0fdf4]/50 border border-emerald-100 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-slate-900">Reporte</h3>
                <select
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value)}
                  className="text-xs bg-white border border-slate-200 rounded px-2.5 py-1 text-slate-700 outline-none cursor-pointer"
                >
                  <option value="Ayer">Ayer</option>
                  <option value="Hoy">Hoy</option>
                  <option value="Últimos 7 días">Últimos 7 días</option>
                  <option value="Últimos 30 días">Últimos 30 días</option>
                </select>
              </div>

              <div className="space-y-3.5 text-xs text-slate-700">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                  <span className="flex items-center gap-1 text-slate-600">
                    Visitas <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-sm text-slate-900">0</span>
                    <span className="block text-[10px] text-slate-400">0%</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                  <span className="flex items-center gap-1 text-slate-600">
                    Cantidad de ventas <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-sm text-slate-900">0</span>
                    <span className="block text-[10px] text-slate-400">0%</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                  <span className="flex items-center gap-1 text-slate-600">
                    Ticket promedio <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-sm text-slate-900">S/ 0.00</span>
                    <span className="block text-[10px] text-slate-400">0%</span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-slate-600">
                    Ventas/visitas <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-sm text-slate-900">0%</span>
                    <span className="block text-[10px] text-slate-400">0%</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Card: Productos más vendidos */}
            <div className="bg-[#f0fdf4]/50 border border-emerald-100 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-slate-900">Productos más vendidos</h3>
                <select
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value)}
                  className="text-xs bg-white border border-slate-200 rounded px-2.5 py-1 text-slate-700 outline-none cursor-pointer"
                >
                  <option value="Ayer">Ayer</option>
                  <option value="Hoy">Hoy</option>
                  <option value="Últimos 7 días">Últimos 7 días</option>
                </select>
              </div>
              <p className="text-xs text-slate-500 py-2">
                No se registraron ventas en este período.
              </p>
            </div>

            {/* Card: Completa tu cuenta Lidini */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
              <h3 className="text-base font-bold text-slate-900 mb-3">
                Completa tu cuenta Lidini
              </h3>

              {/* Progress Bar */}
              <div className="mb-4">
                <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border border-slate-200">
                  <div className="bg-[#1b4d3e] h-full rounded-full transition-all duration-500" style={{ width: '33%' }} />
                </div>
                <div className="text-[11px] font-semibold text-slate-600 mt-1.5">
                  Un 33% Completa
                </div>
              </div>

              {/* Steps Checklist */}
              <div className="divide-y divide-slate-100">
                {/* Step 1 */}
                <div 
                  onClick={() => onNavigateToTab('configuracion', 'informacion-general')}
                  className="py-3 flex items-start gap-3 hover:bg-slate-50 rounded-lg p-2 transition-colors cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center shrink-0 mt-0.5">
                    <IoCheckmarkOutline className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                  <div className="flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      Completa la información de tu negocio
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Nombre, rubro, una descripción y el número de WhatsApp de tu negocio.
                    </div>
                  </div>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400 mt-1" />
                </div>

                {/* Step 2 */}
                <div 
                  onClick={() => onNavigateToTab('configuracion', 'personalizacion')}
                  className="py-3 flex items-start gap-3 hover:bg-slate-50 rounded-lg p-2 transition-colors cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-300 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                    <IoColorPaletteOutline className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      Personaliza tu catálogo
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Sube tu logo, una imagen de cabecera y elige el color y diseño para tu cuenta.
                    </div>
                  </div>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400 mt-1" />
                </div>

                {/* Step 3 */}
                <div 
                  onClick={() => onNavigateToTab('productos')}
                  className="py-3 flex items-start gap-3 hover:bg-slate-50 rounded-lg p-2 transition-colors cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-300 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                    <IoCubeOutline className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      Carga tus productos
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Créalos con todas sus variantes y asígnales una categoría.
                    </div>
                  </div>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400 mt-1" />
                </div>

                {/* Step 4 */}
                <div className="py-3 flex items-start gap-3 p-2">
                  <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-300 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                    <IoShareSocialOutline className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-xs font-bold text-slate-800">
                      Promociona tu sitio
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Compartir el link de tu sitio en tus redes sociales te ayudará a recibir más pedidos y potenciar tu canal de ventas.
                    </div>
                    <div className="mt-2 flex items-center justify-between p-2 bg-[#edf2f7] rounded border border-slate-200">
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {storeUrl}
                      </span>
                      <button
                        onClick={handleCopyLink}
                        className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                        title="Copiar link"
                      >
                        {copiedLink ? <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" /> : <IoCopyOutline className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column (Plan, Feedback, News, Support) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Card: Tu plan */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Tu plan:</span>
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[11px] font-bold rounded">
                    PRUEBA GRATUITA
                  </span>
                </div>
                <button
                  onClick={() => setShowWelcomeModal(true)}
                  className="px-3.5 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded transition-colors cursor-pointer"
                >
                  Mejorar
                </button>
              </div>

              <div className="text-xs text-slate-700 mb-3">
                Cantidad máxima de productos: <strong className="font-bold">Sin límite.</strong>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <button className="px-2.5 py-1 text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded transition-colors cursor-pointer mb-2">
                  Dar de baja
                </button>
                <p className="text-[11px] text-slate-500">
                  ¡Tu plan fue cancelado! Tu plan actual vence el 12/11/2026
                </p>
              </div>
            </div>

            {/* Card: Feedback */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-bold text-slate-900">Feedback</h4>
                <button
                  onClick={() => setShowFeedbackModal(true)}
                  className="px-3 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded transition-colors cursor-pointer"
                >
                  Comentar
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Comparte tus ideas para mejorar nuestra plataforma
              </p>
            </div>

            {/* Promo Card: Conoce la nueva sección de reportes */}
            <div 
              onClick={() => onNavigateToTab('reportes')}
              className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-emerald-300 transition-all cursor-pointer group"
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                  NUEVO
                </span>
                <span className="text-xs font-bold text-slate-900">
                  Conocé la nueva sección de Reportes
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed mb-3">
                Consultá las estadísticas de tu tienda en el tiempo que quieras con filtros de fecha y desglose de pedidos.
              </p>
              <div className="flex items-center justify-between text-xs font-bold text-[#1b4d3e] group-hover:underline">
                <span>Ver estadísticas</span>
                <IoArrowForwardOutline className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Promo Card: Habilita métodos de pago */}
            <div 
              onClick={() => onNavigateToTab('configuracion', 'metodos-pago')}
              className="bg-gradient-to-r from-rose-500 to-rose-600 rounded-xl p-5 text-white shadow-xs cursor-pointer hover:opacity-95 transition-opacity"
            >
              <div className="inline-block bg-white/20 text-white text-[10px] font-bold px-2 py-0.5 rounded-full mb-2">
                ¡Nueva herramienta!
              </div>
              <h4 className="text-base font-extrabold leading-tight mb-2">
                Habilita métodos de pago en tu tienda
              </h4>
              <p className="text-xs text-white/90 mb-3">
                Acepta pagos con Mercado Pago, transferencias bancarias y efectivo contra entrega.
              </p>
              <div className="flex items-center gap-2 text-xs font-bold underline">
                <span>Configurar métodos</span>
                <IoChevronForwardOutline className="w-4 h-4" />
              </div>
            </div>

            {/* Card: Comunidad Lidini */}
            <div className="bg-[#f0f4f8] rounded-xl p-5 border border-slate-200/80">
              <h4 className="text-xs font-bold text-slate-900 mb-3">
                Comunidad Lidini
              </h4>
              <div className="space-y-2.5 text-xs text-slate-700">
                <a
                  href="#telegram"
                  onClick={(e) => e.preventDefault()}
                  className="flex items-center gap-2 hover:text-slate-900 transition-colors"
                >
                  <IoChatbubbleOutline className="w-4 h-4 text-blue-500" />
                  <span>Conoce todas las novedades en Telegram</span>
                </a>
                <a
                  href="#blog"
                  onClick={(e) => e.preventDefault()}
                  className="flex items-center gap-2 hover:text-slate-900 transition-colors"
                >
                  <IoSendOutline className="w-4 h-4 text-emerald-600" />
                  <span>Consejos para vender online en nuestro blog</span>
                </a>
              </div>
            </div>

            {/* Card: ¿Necesitas ayuda? */}
            <div className="bg-[#f0f4f8] rounded-xl p-5 border border-slate-200/80">
              <h4 className="text-xs font-bold text-slate-900 mb-3">
                ¿Necesitas ayuda?
              </h4>
              <a
                href="#tutoriales"
                onClick={(e) => e.preventDefault()}
                className="flex items-center gap-2 text-xs text-slate-700 hover:text-slate-900 transition-colors"
              >
                <span className="w-5 h-4 bg-red-600 rounded flex items-center justify-center text-white text-[9px] font-bold">
                  ▶
                </span>
                <span>Mira los Videotutoriales</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* =========================================
          SUBTAB 2: PEDIDOS (screenshots 8 and 9)
          ========================================= */}
      {subTab === 'pedidos' && (
        <div className="space-y-6">
          {/* Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {/* Status Select */}
              <select
                value={orderStatus}
                onChange={(e) => setOrderStatus(e.target.value)}
                className="px-3 py-2 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-800 outline-none cursor-pointer"
              >
                <option value="Todos">Todos</option>
                <option value="Históricos">Históricos</option>
                <option value="Pendientes">Pendientes</option>
                <option value="Confirmados">Confirmados</option>
                <option value="Cobrados">Cobrados</option>
                <option value="Enviados">Enviados</option>
                <option value="Entregados">Entregados</option>
                <option value="Cancelados">Cancelados</option>
                <option value="Rechazados">Rechazados</option>
              </select>

              {/* Search by ID */}
              <div className="flex items-center bg-white border border-slate-300 rounded-md px-3 py-1.5 focus-within:border-slate-500">
                <IoSearchOutline className="w-3.5 h-3.5 text-slate-400 mr-2" />
                <input
                  type="text"
                  placeholder="Buscar por ID de pedido"
                  value={orderSearchId}
                  onChange={(e) => setOrderSearchId(e.target.value)}
                  className="text-xs bg-transparent text-slate-800 outline-none w-44"
                />
              </div>

              <button
                type="button"
                className="px-4 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-md hover:bg-[#164034] transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <IoSearchOutline className="w-3.5 h-3.5" />
                <span>Buscar</span>
              </button>
            </div>

            {/* Download CSV button */}
            <button
              type="button"
              className="flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white text-slate-500 hover:text-slate-800 rounded-md text-xs font-semibold cursor-pointer transition-colors"
            >
              <IoDownloadOutline className="w-4 h-4" />
              <span>Descargar CSV</span>
            </button>
          </div>

          {/* Empty Orders Box (exact match to screenshot 8/9) */}
          <div className="max-w-2xl mx-auto my-12 bg-[#eff7f3] border border-[#d6ebe0] rounded-xl p-8 flex flex-col md:flex-row items-center gap-6">
            {/* Illustrated Browser box */}
            <div className="w-28 h-20 bg-white border-2 border-slate-700 rounded-md p-1 shadow-sm shrink-0 flex flex-col">
              <div className="flex items-center gap-1 border-b border-slate-200 pb-1 mb-1">
                <div className="w-2 h-2 rounded-full bg-slate-300" />
                <div className="w-2 h-2 rounded-full bg-slate-300" />
                <div className="w-2 h-2 rounded-full bg-slate-300" />
              </div>
              <div className="flex gap-1 flex-1">
                <div className="w-1/3 bg-blue-100 rounded-xs" />
                <div className="w-1/3 bg-amber-100 rounded-xs" />
                <div className="w-1/3 bg-emerald-100 rounded-xs" />
              </div>
            </div>

            <div className="space-y-2 text-center md:text-left">
              <h4 className="text-sm font-bold text-slate-900">
                {orderStatus === 'Pendientes' 
                  ? 'No tienes ningun pedido Pendiente.' 
                  : `No tienes ningun pedido ${orderStatus !== 'Todos' ? orderStatus : ''}.`}
              </h4>
              {orderStatus === 'Pendientes' && (
                <p className="text-xs text-slate-600">
                  Pendiente: Requiere la aprobación del administrador del comercio.
                </p>
              )}
              <p className="text-xs text-slate-600">
                Ingresa a la categoría “Todos” para ver el resto de tus órdenes.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setOrderStatus('Todos')}
                  className="px-6 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-md hover:bg-[#164034] transition-colors cursor-pointer"
                >
                  Ver pedidos
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
