import React, { useState } from 'react';
import { IoDownloadOutline, IoShareOutline, IoCloseOutline } from 'react-icons/io5';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full py-2.5 px-4 rounded-xl border border-[#1e5144]/30 bg-[#eff5f2] hover:bg-[#e1ede7] text-[#1e5144] font-bold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
        >
          <IoDownloadOutline className="w-4 h-4 shrink-0" />
          <span>Descargar app (PWA)</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          title="Instalar aplicación LIDINI"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1e5144] hover:bg-[#164034] text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-2xs shrink-0"
        >
          <IoDownloadOutline className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Instalar</span>
        </button>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4 relative">
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              aria-label="Cerrar guía"
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 p-1 rounded-md cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#1e5144] text-white flex items-center justify-center text-xl font-bold shrink-0">
                L
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Instalar LIDINI en iPhone / iPad</h3>
                <p className="text-xs text-slate-500">Acceso directo en tu pantalla de inicio</p>
              </div>
            </div>

            <div className="space-y-2.5 text-sm text-slate-700 bg-slate-50 rounded-xl p-4 border border-slate-200/80">
              <p className="flex items-start gap-2">
                <span className="font-bold text-[#1e5144]">1.</span>
                <span>
                  Toca el botón <strong className="inline-flex items-center gap-1 text-slate-900"><IoShareOutline className="w-4 h-4" /> Compartir</strong> en la barra inferior de Safari.
                </span>
              </p>
              <p className="flex items-start gap-2">
                <span className="font-bold text-[#1e5144]">2.</span>
                <span>
                  Desliza hacia abajo y selecciona <strong className="text-slate-900">Agregar a inicio</strong>.
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-xl bg-[#1e5144] hover:bg-[#164034] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};
