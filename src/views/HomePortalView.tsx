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
} from '../components/Icons';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';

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
    <div className="min-h-dvh bg-background text-slate-900 flex flex-col font-sans">
      
      {/* Navigation Header */}
      <header className="w-full bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 min-h-14 md:min-h-13 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7.5 h-7.5 rounded-xl bg-[#1b4d3e] text-white font-black text-base flex items-center justify-center shadow-xs">
              L
            </div>
            <div>
              <span className="font-black text-lg tracking-wider text-slate-900">LIDINI</span>
              <Badge variant="outline" className="hidden sm:inline-flex ml-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border-emerald-200">
                Catálogos & WhatsApp
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onNavigateToLogin}
              className="h-11 md:h-8 text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-900 px-3 md:px-2.5 rounded-xl md:rounded-lg select-none active:scale-[0.98]"
            >
              Iniciar sesión
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={onNavigateToSignUp}
              className="h-11 md:h-8 px-3.5 md:px-3 rounded-xl md:rounded-lg text-xs sm:text-sm font-bold text-white bg-[#1b4d3e] hover:bg-[#163f35] shadow-xs select-none active:scale-[0.98]"
            >
              <span>Crear cuenta gratis</span>
              <IoArrowForwardOutline className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-7xl mx-auto px-3 sm:px-4 py-4 lg:py-6 flex flex-col items-center text-center">
        
        {/* Top badge */}
        <Badge variant="outline" className="gap-1.5 px-2.5 py-0.5 bg-emerald-50 border-emerald-200 text-emerald-800 text-xs font-semibold mb-2.5 shadow-2xs">
          <IoFlashOutline className="w-3.5 h-3.5 text-emerald-700" />
          <span>Tu tienda online lista en 2 minutos sin comisiones</span>
        </Badge>

        {/* Main Headline */}
        <h1 className="text-2xl sm:text-4xl lg:text-[2.625rem] font-black text-slate-900 tracking-tight max-w-4xl leading-tight">
          Vende online y recibe pedidos directamente en tu <span className="text-[#2ea36f]">WhatsApp</span>
        </h1>

        {/* Subtitle */}
        <p className="hidden md:block mt-2 text-sm sm:text-base text-slate-600 max-w-2xl leading-normal">
          Crea tu catálogo interactivo, organiza productos con fotos y variantes, define métodos de pago y recibe órdenes formateadas con un solo clic.
        </p>

        {/* Two Main Choice Cards (Registrarse vs Iniciar Sesión) */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 w-full max-w-3xl text-left">
          
          {/* Card 1: Registrarse */}
          <Card className="bg-white rounded-2xl p-3.5 sm:p-4 border-2 border-emerald-500 shadow-lg relative flex flex-col justify-between hover:shadow-xl transition-shadow group">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#1b4d3e] flex items-center justify-center text-lg font-bold">
                <IoPersonAddOutline />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  ¿Eres nuevo aquí?
                </h3>
                <p className="hidden md:block text-xs sm:text-sm text-slate-600 mt-0.5 leading-snug">
                  Crea tu tienda gratis ahora mismo. No necesitas tarjeta de crédito ni conocimientos técnicos.
                </p>
              </div>

              <div className="space-y-1.5 pt-1 text-xs text-slate-700">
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

            <div className="pt-2.5">
              <Button
                type="button"
                onClick={onNavigateToSignUp}
                className="w-full min-h-11 md:min-h-9 h-auto py-2 px-3.5 bg-[#1b4d3e] hover:bg-[#163f35] text-white font-bold rounded-xl text-sm shadow-xs group-hover:scale-[1.01] select-none active:scale-[0.98]"
              >
                <span>Registrarme gratis</span>
                <IoArrowForwardOutline className="w-4 h-4" />
              </Button>
            </div>
          </Card>

          {/* Card 2: Iniciar Sesión */}
          <Card className="bg-white rounded-2xl p-3.5 sm:p-4 border-slate-200 shadow-md relative flex flex-col justify-between hover:border-slate-300 hover:shadow-lg transition-all">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center text-lg font-bold">
                <IoLogInOutline />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  ¿Ya tienes cuenta?
                </h3>
                <p className="hidden md:block text-xs sm:text-sm text-slate-600 mt-0.5 leading-snug">
                  Ingresa al panel de administración de tu tienda para gestionar productos, órdenes, horarios y reportes.
                </p>
              </div>

              <div className="space-y-1.5 pt-1 text-xs text-slate-700">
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

            <div className="pt-2.5">
              <Button
                type="button"
                onClick={onNavigateToLogin}
                className="w-full min-h-11 md:min-h-9 h-auto py-2 px-3.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-sm shadow-xs select-none active:scale-[0.98]"
              >
                <span>Iniciar sesión</span>
                <IoLogInOutline className="w-4 h-4" />
              </Button>
            </div>
          </Card>

        </div>

        {/* Quick Demo Access Bar */}
        <Card className="mt-3 p-3 sm:px-3.5 rounded-2xl bg-white border-slate-200 shadow-xs max-w-xl w-full flex flex-col sm:flex-row items-center justify-between gap-2.5 text-left">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#2ea36f]/10 text-[#2ea36f] flex items-center justify-center text-base shrink-0">
              <IoStorefrontOutline />
            </div>
            <div>
              <div className="font-bold text-xs sm:text-sm text-slate-900">
                Explora la tienda demo activa: <span className="text-[#1b4d3e]">DEMON1</span>
              </div>
              <div className="hidden md:block text-xs text-slate-500">
                Acceso directo al panel completo con 4 productos y órdenes de prueba.
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onSelectStore('demon1')}
            className="w-full sm:w-auto h-11 md:h-8 px-3.5 md:px-3 rounded-xl md:rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#1b4d3e] font-bold border-emerald-300 whitespace-nowrap select-none active:scale-[0.98]"
          >
            Abrir demon1 →
          </Button>
        </Card>

        {/* Platform features grid */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 w-full max-w-5xl text-left">
          <Card className="bg-white p-3 sm:p-3.5 rounded-xl border-slate-200 shadow-2xs space-y-1">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center text-lg">
              <IoLogoWhatsapp />
            </div>
            <h4 className="font-bold text-sm text-slate-900">Pedidos automáticos</h4>
            <p className="hidden md:block text-xs text-slate-600 leading-normal">
              Tus clientes arman su carrito y al presionar enviar, el mensaje llega redactado a tu WhatsApp listo para cobrar.
            </p>
          </Card>

          <Card className="bg-white p-3.5 sm:p-4 rounded-xl border-slate-200 shadow-2xs space-y-1">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center text-lg">
              <IoCardOutline />
            </div>
            <h4 className="font-bold text-sm text-slate-900">Métodos de pago flexibles</h4>
            <p className="hidden md:block text-xs text-slate-600 leading-normal">
              Configura Efectivo con descuento, Yape/Plin, transferencias bancarias o A coordinar con recargos o notas al cliente.
            </p>
          </Card>

          <Card className="bg-white p-3.5 sm:p-4 rounded-xl border-slate-200 shadow-2xs space-y-1">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center text-lg">
              <IoDocumentTextOutline />
            </div>
            <h4 className="font-bold text-sm text-slate-900">Impresión de comandas</h4>
            <p className="hidden md:block text-xs text-slate-600 leading-normal">
              Genera tickets de comanda en 80mm o formato A4 para tu cocina o empaquetado al instante.
            </p>
          </Card>
        </div>

      </main>

      {/* Footer */}
      <footer className="w-full bg-white border-t border-slate-200 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-xs text-slate-500 text-center">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div>
            © {new Date().getFullYear()} LIDINI. Todos los derechos reservados.
          </div>
          <div className="flex items-center gap-3 text-slate-600">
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
