import React, { useState } from 'react';
import type { BrowserPushPermission } from '../services/pushNotificationService';
import {
  IoCheckmarkCircleOutline,
  IoNotificationsOffOutline,
  IoNotificationsOutline,
  IoOpenOutline,
  IoPhonePortraitOutline,
  IoRefreshOutline,
} from './Icons';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Spinner } from './ui/spinner';

export interface PushNotificationsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pushSupported: boolean;
  permission: BrowserPushPermission;
  subscribed: boolean;
  blockedByIframe?: boolean;
  hasAccount: boolean;
  busy: boolean;
  onActivate: () => Promise<boolean>;
  onRefreshStatus: () => Promise<void>;
  onSendTest?: () => Promise<void>;
  testBusy?: boolean;
  isIOS?: boolean;
}

export const PushNotificationsModal: React.FC<PushNotificationsModalProps> = ({
  open,
  onOpenChange,
  pushSupported,
  permission,
  subscribed,
  blockedByIframe = false,
  hasAccount,
  busy,
  onActivate,
  onRefreshStatus,
  onSendTest,
  testBusy = false,
  isIOS = false,
}) => {
  const [retrying, setRetrying] = useState(false);

  const isUnsupported = !pushSupported || permission === 'unsupported';
  const isActive = !isUnsupported && permission === 'granted' && (subscribed || !hasAccount);
  const isIframeBlocked = !isUnsupported && !isActive && blockedByIframe;
  const isDenied = !isUnsupported && !isIframeBlocked && permission === 'denied';

  const handleActivateClick = async () => {
    const ok = await onActivate();
    if (ok) {
      onOpenChange(false);
    }
  };

  const handleRetryClick = async () => {
    if (retrying || busy) return;
    setRetrying(true);
    try {
      // Ejecutar onActivate primero para preservar el gesto del usuario en Notification.requestPermission()
      const ok = await onActivate();
      if (ok) {
        onOpenChange(false);
        return;
      }
      await onRefreshStatus();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        mobileFullscreen
        showCloseButton={false}
        className="md:grid md:max-w-[23.5rem] gap-5 p-6 text-center max-md:flex max-md:flex-col max-md:justify-between max-md:px-6"
      >
        <DialogHeader className="items-center text-center pr-0 md:pr-0 space-y-3 max-md:flex-1 max-md:justify-center">
          <div
            className={`flex size-14 md:size-12 items-center justify-center rounded-2xl ${
              isDenied || isIframeBlocked
                ? 'bg-amber-50 text-amber-600'
                : isUnsupported
                  ? 'bg-slate-100 text-slate-500'
                  : 'bg-emerald-50 text-[#164e43]'
            }`}
          >
            {isActive ? (
              <IoCheckmarkCircleOutline className="size-7 md:size-6" />
            ) : isIframeBlocked ? (
              <IoOpenOutline className="size-7 md:size-6" />
            ) : isDenied ? (
              <IoNotificationsOffOutline className="size-7 md:size-6" />
            ) : isUnsupported && isIOS ? (
              <IoPhonePortraitOutline className="size-7 md:size-6" />
            ) : isUnsupported ? (
              <IoNotificationsOffOutline className="size-7 md:size-6" />
            ) : (
              <IoNotificationsOutline className="size-7 md:size-6" />
            )}
          </div>

          <div className="space-y-2 max-w-[20rem]">
            <DialogTitle className="text-center text-xl md:text-lg">
              {isActive
                ? 'Notificaciones activas'
                : isIframeBlocked
                  ? 'Abre en una pestaña nueva'
                  : isDenied
                    ? 'Notificaciones bloqueadas'
                    : isUnsupported
                      ? isIOS
                        ? 'Instala la app para activar'
                        : 'No disponible aquí'
                      : 'Activa las notificaciones'}
            </DialogTitle>
            <DialogDescription className="text-center text-sm text-slate-500 leading-relaxed">
              {isActive
                ? 'Ya estás recibiendo alertas al instante de nuevos pedidos y pagos en este dispositivo.'
                : isIframeBlocked
                  ? 'El navegador bloquea las solicitudes de notificaciones dentro de vistas incrustadas. Abre el panel en una pestaña independiente para activarlas.'
                  : isDenied
                    ? 'Habilita el permiso desde el candado de la barra del navegador y presiona Reintentar.'
                    : isUnsupported
                      ? isIOS
                        ? 'En Safari toca Compartir y elige Agregar a inicio para recibir avisos en tu teléfono.'
                        : 'Este navegador no admite notificaciones push en segundo plano.'
                      : 'Recibe avisos al instante cuando entren nuevos pedidos o pagos por validar.'}
            </DialogDescription>
          </div>
        </DialogHeader>

        <DialogFooter className="sm:justify-center gap-2.5 sm:gap-2 pt-0 max-md:w-full">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={busy || retrying}
            className="sm:flex-1"
          >
            {isActive || isUnsupported ? 'Cerrar' : 'Ahora no'}
          </Button>

          {isActive && onSendTest ? (
            <Button
              type="button"
              disabled={testBusy}
              onClick={() => void onSendTest()}
              className="sm:flex-1 bg-[#164e43] hover:bg-[#123e35] text-white"
            >
              {testBusy ? (
                <>
                  <Spinner className="size-4" />
                  Enviando...
                </>
              ) : (
                'Enviar prueba'
              )}
            </Button>
          ) : isIframeBlocked ? (
            <Button
              asChild
              className="sm:flex-1 bg-[#164e43] hover:bg-[#123e35] text-white"
            >
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onOpenChange(false)}
              >
                <IoOpenOutline className="size-4" />
                Abrir pestaña
              </a>
            </Button>
          ) : isDenied ? (
            <Button
              type="button"
              disabled={busy || retrying}
              onClick={() => void handleRetryClick()}
              className="sm:flex-1 bg-[#164e43] hover:bg-[#123e35] text-white"
            >
              {busy || retrying ? (
                <>
                  <Spinner className="size-4" />
                  Verificando...
                </>
              ) : (
                <>
                  <IoRefreshOutline className="size-4" />
                  Reintentar
                </>
              )}
            </Button>
          ) : !isUnsupported && !isActive ? (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void handleActivateClick()}
              className="sm:flex-1 bg-[#164e43] hover:bg-[#123e35] text-white"
            >
              {busy ? (
                <>
                  <Spinner className="size-4" />
                  Activando...
                </>
              ) : (
                'Activar'
              )}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
