import React from 'react';
import {
  IoCheckmarkCircleOutline,
  IoMailOutline,
  IoWarningOutline,
} from '../components/Icons';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';

export type AuthResultKind = 'confirmed' | 'email_changed' | 'link_error';

interface AuthResultViewProps {
  kind: AuthResultKind;
  /** Texto detallado (p. ej. el motivo del error). */
  message?: string;
  onContinue: () => void;
}

const CONTENT: Record<
  AuthResultKind,
  { Icon: React.ComponentType<{ className?: string }>; title: string; text: string; notice: string; cta: string; tone: 'ok' | 'error' }
> = {
  confirmed: {
    Icon: IoCheckmarkCircleOutline,
    title: 'Correo confirmado',
    text: 'Tu cuenta fue verificada correctamente.',
    notice: 'Inicia sesión para entrar a tu tienda.',
    cta: 'Ir a Iniciar Sesión',
    tone: 'ok',
  },
  email_changed: {
    Icon: IoMailOutline,
    title: 'Correo actualizado',
    text: 'Tu nuevo correo electrónico fue confirmado.',
    notice: 'Desde ahora usa este correo para iniciar sesión.',
    cta: 'Ir a Iniciar Sesión',
    tone: 'ok',
  },
  link_error: {
    Icon: IoWarningOutline,
    title: 'Enlace no válido',
    text: 'No pudimos procesar el enlace de tu correo.',
    notice: 'Los enlaces vencen en poco tiempo y solo se pueden usar una vez.',
    cta: 'Volver a Iniciar Sesión',
    tone: 'error',
  },
};

/** Mismo estilo que la pantalla "Nueva contraseña" (círculo verde superpuesto + tarjeta blanca). */
export const AuthResultView: React.FC<AuthResultViewProps> = ({ kind, message, onContinue }) => {
  const { Icon, title, text, notice, cta, tone } = CONTENT[kind];
  const isError = tone === 'error';

  return (
    <main className="min-h-screen flex-1 bg-background flex flex-col justify-center items-center px-4 py-16 sm:py-20 relative">
      <Card className="w-full max-w-[390px] bg-white rounded-2xl border-slate-100 shadow-[0_4px_25px_rgba(0,0,0,0.06)] p-7 pt-16 relative">
        <div
          className={`w-24 h-24 rounded-full text-white flex items-center justify-center absolute -top-12 left-1/2 -translate-x-1/2 shadow-sm ${
            isError ? 'bg-amber-600' : 'bg-[#1e5144]'
          }`}
        >
          <Icon className="w-10 h-10" />
        </div>

        <div className="text-center mb-6">
          <h2 className="text-lg md:text-xl font-bold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-600 mt-1">{message || text}</p>
        </div>

        <div
          className={`p-3 mb-5 rounded-xl border text-center text-sm font-semibold ${
            isError
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {notice}
        </div>

        <Button
          type="button"
          onClick={onContinue}
          className="w-full h-auto py-3.5 px-4 rounded-xl text-base font-bold text-white bg-[#1e5144] hover:bg-[#164034] shadow-sm"
        >
          {cta}
        </Button>
      </Card>
    </main>
  );
};
