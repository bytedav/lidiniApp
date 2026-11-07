import React from 'react';
import { 
  IoLogoWhatsapp, 
  IoStorefrontOutline, 
  IoLogInOutline, 
  IoPersonAddOutline, 
  IoCheckmarkCircle, 
  IoFlashOutline, 
  IoCardOutline, 
  IoDocumentTextOutline,
  IoArrowForwardOutline
} from 'react-icons/io5';

interface HomePortalViewProps {
  onNavigateToSignUp: () => void;
  onNavigateToLogin: () => void;
  onSelectStore: (slug: string) => void;
}

export const HomePortalView: React.FC<HomePortalViewProps> = ({
  onNavigateToSignUp,
  onNavigateToLogin,
  onSelectStore,
}) => {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col font-sans">
      
      {/* Navigation Header */}
      <header className="w-full bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#1b4d3e] text-white font-black text-xl flex items-center justify-center shadow-xs">
              L
            </div>
            <div>
              <span className="font-black text-xl tracking-wider text-slate-900">LIDINI</span>
              <span className="hidden sm:inline-block ml-2 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                Catálogos & WhatsApp
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={onNavigateToSignUp}
              className="px-4 sm:px-5 py-2 text-xs sm:text-sm font-bold text-white bg-[#1b4d3e] hover:bg-[#163f35] rounded-lg transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
            >
              <span>Crear cuenta gratis</span>
              <IoArrowForwardOutline className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20 flex flex-col items-center text-center">
        
        {/* Top badge */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold mb-6 shadow-2xs">
          <IoFlashOutline className="w-4 h-4 text-emerald-700" />
          <span>Tu tienda online lista en 2 minutos sin comisiones</span>
        </div>

        {/* Main Headline */}
        <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black text-slate-900 tracking-tight max-w-4xl leading-tight">
          Vende online y recibe pedidos directamente en tu <span className="text-[#2ea36f]">WhatsApp</span>
        </h1>

        {/* Subtitle */}
        <p className="mt-5 text-sm sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
          Crea tu catálogo interactivo, organiza productos con fotos y variantes, define métodos de pago y recibe órdenes formateadas con un solo clic.
        </p>

        {/* Two Main Choice Cards (Registrarse vs Iniciar Sesión) */}
        <div className="mt-10 sm:mt-12 grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-3xl text-left">
          
          {/* Card 1: Registrarse */}
          <div className="bg-white rounded-2xl p-6 sm:p-8 border-2 border-emerald-500 shadow-lg relative flex flex-col justify-between hover:shadow-xl transition-shadow group">
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-[#1b4d3e] flex items-center justify-center text-2xl font-bold">
                <IoPersonAddOutline />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-900">
                  ¿Eres nuevo aquí?
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                  Crea tu tienda gratis ahora mismo. No necesitas tarjeta de crédito ni conocimientos técnicos.
                </p>
              </div>

              <div className="space-y-2 pt-2 text-xs text-slate-700">
                <div className="flex items-center gap-2">
                  <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Catálogo personalizado con tu propio enlace</span>
                </div>
                <div className="flex items-center gap-2">
                  <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Pedidos directos a tu número de WhatsApp</span>
                </div>
                <div className="flex items-center gap-2">
                  <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Efectivo, Yape/Plin, Transferencias y Cupones</span>
                </div>
              </div>
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={onNavigateToSignUp}
                className="w-full py-3.5 px-4 bg-[#1b4d3e] hover:bg-[#163f35] text-white font-bold rounded-xl text-sm transition-colors shadow-xs flex items-center justify-center gap-2 cursor-pointer group-hover:scale-[1.01]"
              >
                <span>Registrarme gratis</span>
                <IoArrowForwardOutline className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Card 2: Iniciar Sesión */}
          <div className="bg-white rounded-2xl p-6 sm:p-8 border border-slate-200 shadow-md relative flex flex-col justify-between hover:border-slate-300 hover:shadow-lg transition-all">
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center text-2xl font-bold">
                <IoLogInOutline />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-900">
                  ¿Ya tienes cuenta?
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                  Ingresa al panel de administración de tu tienda para gestionar productos, órdenes, horarios y reportes.
                </p>
              </div>

              <div className="space-y-2 pt-2 text-xs text-slate-700">
                <div className="flex items-center gap-2">
                  <IoCheckmarkCircle className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Panel de pedidos en tiempo real</span>
                </div>
                <div className="flex items-center gap-2">
                  <IoCheckmarkCircle className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Descarga de comandas en ticket o A4</span>
                </div>
                <div className="flex items-center gap-2">
                  <IoCheckmarkCircle className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Control de stock y precios masivos</span>
                </div>
              </div>
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={onNavigateToLogin}
                className="w-full py-3.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-sm transition-colors shadow-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Iniciar sesión</span>
                <IoLogInOutline className="w-4 h-4" />
              </button>
            </div>
          </div>

        </div>

        {/* Quick Demo Access Bar */}
        <div className="mt-10 p-5 rounded-2xl bg-white border border-slate-200 shadow-xs max-w-xl w-full flex flex-col sm:flex-row items-center justify-between gap-4 text-left">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2ea36f]/10 text-[#2ea36f] flex items-center justify-center text-xl shrink-0">
              <IoStorefrontOutline />
            </div>
            <div>
              <div className="font-bold text-xs sm:text-sm text-slate-900">
                Explora la tienda demo activa: <span className="text-[#1b4d3e]">DEMON1</span>
              </div>
              <div className="text-[11px] text-slate-500">
                Acceso directo al panel completo con 4 productos y órdenes de prueba.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectStore('demon1')}
            className="w-full sm:w-auto px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-[#1b4d3e] font-bold rounded-lg text-xs transition-colors border border-emerald-300 cursor-pointer whitespace-nowrap"
          >
            Abrir demon1 →
          </button>
        </div>

        {/* Platform features grid */}
        <div className="mt-16 sm:mt-24 grid grid-cols-1 sm:grid-cols-3 gap-6 w-full max-w-5xl text-left">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center text-lg">
              <IoLogoWhatsapp />
            </div>
            <h4 className="font-bold text-sm text-slate-900">Pedidos automáticos</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tus clientes arman su carrito y al presionar enviar, el mensaje llega redactado a tu WhatsApp listo para cobrar.
            </p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center text-lg">
              <IoCardOutline />
            </div>
            <h4 className="font-bold text-sm text-slate-900">Métodos de pago flexibles</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Configura Efectivo con descuento, Yape/Plin, transferencias bancarias o A coordinar con recargos o notas al cliente.
            </p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center text-lg">
              <IoDocumentTextOutline />
            </div>
            <h4 className="font-bold text-sm text-slate-900">Impresión de comandas</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Genera tickets de comanda en 80mm o formato A4 para tu cocina o empaquetado al instante.
            </p>
          </div>
        </div>

      </main>

      {/* Footer */}
      <footer className="w-full bg-white border-t border-slate-200 py-6 text-xs text-slate-500 text-center">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            © {new Date().getFullYear()} LIDINI. Todos los derechos reservados.
          </div>
          <div className="flex items-center gap-4 text-slate-600">
            <span>Términos y Condiciones</span>
            <span>•</span>
            <span>Políticas de Privacidad</span>
            <span>•</span>
            <span>Soporte WhatsApp</span>
          </div>
        </div>
      </footer>

    </div>
  );
};
