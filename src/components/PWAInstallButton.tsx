import React, { useState } from 'react';
import { IoDownloadOutline, IoShareOutline } from './Icons';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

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
        <Button
          type="button"
          variant="outline"
          onClick={handleClick}
          className="w-full min-h-11 py-2.5 px-4 rounded-xl border-[#1e5144]/30 bg-[#eff5f2] hover:bg-[#e1ede7] text-[#1e5144] font-bold text-sm"
        >
          <IoDownloadOutline className="w-4 h-4 shrink-0" />
          <span>Descargar app (PWA)</span>
        </Button>
      ) : (
        <Button
          type="button"
          size="xs"
          onClick={handleClick}
          title="Instalar aplicación LIDINI"
          className="relative px-2.5 py-2 md:py-1.5 h-auto min-h-9 md:min-h-7 bg-[#1e5144] hover:bg-[#164034] text-white font-bold text-xs sm:text-sm shadow-2xs shrink-0 after:content-[''] after:absolute after:-inset-1 md:after:hidden"
        >
          <IoDownloadOutline className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Instalar</span>
        </Button>
      )}

      <Dialog open={showIOSGuide} onOpenChange={setShowIOSGuide}>
        <DialogContent className="w-full max-w-sm rounded-2xl p-5 border-slate-100 space-y-3">
          <DialogHeader className="text-left pr-8">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#1e5144] text-white flex items-center justify-center text-lg font-bold shrink-0">
                L
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-slate-900">
                  Instalar LIDINI en iPhone / iPad
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Acceso directo en tu pantalla de inicio
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-2 text-sm md:text-[0.8125rem] text-slate-700 bg-slate-50 rounded-xl p-3.5 border border-slate-200/80">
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

          <DialogFooter>
            <Button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full h-11 md:h-10 rounded-xl bg-[#1e5144] hover:bg-[#164034] text-white text-sm font-bold"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
