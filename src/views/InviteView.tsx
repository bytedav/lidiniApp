import React from 'react';
import {
  IoAlertCircleOutline,
  IoCheckmarkOutline,
  IoCloseOutline,
  IoLogOutOutline,
  IoStorefrontOutline,
} from '../components/Icons';
import { AuthFramedStage } from '../components/AuthFramedStage';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Spinner } from '../components/ui/spinner';
import type { StoreInvitePreview } from '../services/storeService';

interface InviteViewProps {
  loading: boolean;
  error?: string | null;
  alreadyAccepted?: boolean;
  preview: StoreInvitePreview | null;
  currentUserEmail?: string | null;
  isAuthenticated: boolean;
  isAccepting: boolean;
  onAccept: () => void;
  onReject: () => void;
  onCreateAccount: () => void;
  onSignIn: () => void;
  onSwitchAccount: () => void;
  onGoHome: () => void;
}

export const InviteView: React.FC<InviteViewProps> = ({
  loading,
  error = null,
  alreadyAccepted = false,
  preview,
  currentUserEmail = null,
  isAuthenticated,
  isAccepting,
  onAccept,
  onReject,
  onCreateAccount,
  onSignIn,
  onSwitchAccount,
  onGoHome,
}) => {
  const cleanCurrentEmail = (currentUserEmail || '').trim().toLowerCase();
  const cleanInvitedEmail = (preview?.invitedEmail || '').trim().toLowerCase();
  const hasEmailMismatch =
    isAuthenticated &&
    Boolean(preview) &&
    Boolean(cleanCurrentEmail) &&
    Boolean(cleanInvitedEmail) &&
    cleanCurrentEmail !== cleanInvitedEmail;

  const topRightLogout =
    isAuthenticated && !hasEmailMismatch ? (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isAccepting}
        onClick={onSwitchAccount}
        className="h-8 px-3 rounded-lg border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium shadow-none gap-1.5"
      >
        <IoLogOutOutline className="w-3.5 h-3.5 text-slate-500" />
        <span>Cerrar sesión</span>
      </Button>
    ) : undefined;

  return (
    <AuthFramedStage topRightAction={topRightLogout}>
      <Card className="w-full max-w-[430px] bg-white rounded-2xl border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.45)] p-6 sm:p-8 gap-0">
        {loading ? (
          <div className="py-10 flex flex-col items-center justify-center text-center gap-3">
            <Spinner className="w-6 h-6 text-[#164e43]" />
            <p className="text-sm font-medium text-slate-600 leading-normal">
              Verificando tu enlace de invitación...
            </p>
          </div>
        ) : error || !preview ? (
          <div className="text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200/80">
              <IoAlertCircleOutline className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-[20px] font-bold text-slate-900 tracking-tight">
                {alreadyAccepted ? 'Invitación ya aceptada' : 'Enlace no disponible'}
              </h1>
              <p className="text-[13.5px] text-slate-600 leading-normal">
                {error || 'Esta invitación venció o fue eliminada por el administrador.'}
              </p>
            </div>
            <Button
              type="button"
              onClick={onGoHome}
              className="w-full h-11 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold"
            >
              {isAuthenticated ? 'Ir a mis cuentas' : 'Ir a iniciar sesión'}
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl overflow-hidden bg-[#164e43] text-white flex items-center justify-center shrink-0 font-bold text-lg shadow-xs">
                {preview.logoUrl ? (
                  <img
                    src={preview.logoUrl}
                    alt={preview.storeName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <IoStorefrontOutline className="w-6 h-6" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11.5px] font-semibold uppercase tracking-wider text-emerald-700">
                    Invitación al equipo
                  </span>
                  <Badge
                    variant="secondary"
                    size="xs"
                    className="rounded-full bg-[#ecfdf5] text-[#164e43] border border-emerald-200/80 font-semibold"
                  >
                    Rol: {preview.role}
                  </Badge>
                </div>
                <h1 className="text-[21px] font-bold tracking-tight text-slate-900 truncate mt-0.5">
                  {preview.storeName}
                </h1>
              </div>
            </div>

            {hasEmailMismatch ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200/85 bg-slate-50/80 divide-y divide-slate-200/70">
                  <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-[12px] text-slate-500 shrink-0">Invitación para</span>
                    <span className="text-[13px] font-semibold text-slate-900 truncate">
                      {cleanInvitedEmail}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-[12px] text-slate-500 shrink-0">Sesión actual</span>
                    <span className="text-[13px] font-medium text-amber-800 truncate">
                      {cleanCurrentEmail}
                    </span>
                  </div>
                </div>

                <Alert className="p-3 bg-amber-50/90 border-amber-200 text-amber-950 rounded-xl">
                  <AlertDescription className="col-span-full block text-[12.5px] font-medium text-amber-900 leading-relaxed">
                    <p>Cambia de cuenta para aceptar esta invitación con el correo invitado.</p>
                  </AlertDescription>
                </Alert>

                <div className="space-y-2.5 pt-1">
                  <Button
                    type="button"
                    disabled={isAccepting}
                    onClick={onSwitchAccount}
                    className="w-full h-11 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold gap-2"
                  >
                    <IoLogOutOutline className="w-4 h-4 shrink-0" />
                    <span>Cambiar de cuenta</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onGoHome}
                    className="w-full h-11 rounded-xl border-slate-200 text-slate-700 text-sm font-semibold"
                  >
                    Volver a mis cuentas
                  </Button>
                </div>
              </div>
            ) : isAuthenticated ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200/85 bg-slate-50/80 px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-[12.5px] text-slate-500 shrink-0">Cuenta</span>
                  <span className="text-[13.5px] font-semibold text-slate-900 truncate">
                    {preview.invitedEmail}
                  </span>
                </div>

                <div className="space-y-2.5">
                  <Button
                    type="button"
                    disabled={isAccepting}
                    onClick={onAccept}
                    className="w-full h-11 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold gap-2"
                  >
                    {isAccepting ? (
                      <>
                        <Spinner className="w-4 h-4" />
                        <span>Uniéndote al equipo...</span>
                      </>
                    ) : (
                      <>
                        <IoCheckmarkOutline className="w-4 h-4" />
                        <span>Aceptar y entrar al equipo</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isAccepting}
                    onClick={onReject}
                    className="w-full h-11 rounded-xl border-slate-200 text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-sm font-medium gap-1.5"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                    <span>Rechazar invitación</span>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200/85 bg-slate-50/80 px-4 py-3 space-y-1">
                  <p className="text-[12px] text-slate-500">Invitación para</p>
                  <p className="text-[13.5px] font-semibold text-slate-900 break-all">
                    {preview.invitedEmail}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Button
                    type="button"
                    onClick={onCreateAccount}
                    className="w-full h-11 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold"
                  >
                    Crear cuenta y unirme
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onSignIn}
                    className="w-full h-11 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold"
                  >
                    Ya tengo cuenta · Iniciar sesión
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
    </AuthFramedStage>
  );
};
