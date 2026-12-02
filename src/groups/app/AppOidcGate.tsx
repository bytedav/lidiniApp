import React, { useEffect, useState } from 'react';
import {
  buildOidcLoginRedirectHref,
  getClientPlatformUrls,
  resetAutoOidcRedirectBudget,
  tryConsumeAutoOidcRedirectBudget,
} from '../../lib/hostGroup';

interface AppOidcGateProps {
  nextPath?: string;
  autoRedirect?: boolean;
  redirectPaused?: boolean;
}

export const AppOidcGate: React.FC<AppOidcGateProps> = ({
  nextPath,
  autoRedirect = true,
  redirectPaused = false,
}) => {
  const [loginHref] = useState<string>(() =>
    buildOidcLoginRedirectHref('app', nextPath || '/dashboard/inicio', false)
  );
  const [paused, setPaused] = useState<boolean>(redirectPaused || !autoRedirect);

  useEffect(() => {
    if (redirectPaused || !autoRedirect) {
      setPaused(true);
      return;
    }
    if (typeof window === 'undefined') return;
    if (!tryConsumeAutoOidcRedirectBudget('app')) {
      setPaused(true);
      return;
    }
    setPaused(false);
    window.location.replace(loginHref);
  }, [autoRedirect, loginHref, redirectPaused]);

  const accountsSigninHref = `${getClientPlatformUrls().accountsUrl.replace(/\/+$/, '')}/signin`;

  return (
    <div className="min-h-screen bg-[#f5f6f3] flex items-center justify-center p-4">
      <div className="w-full max-w-[360px] rounded-2xl bg-white border border-slate-200 shadow-sm p-5 text-center space-y-3.5">
        <div className="mx-auto w-9 h-9 rounded-xl bg-[#164e43] text-white text-sm font-bold flex items-center justify-center">
          L
        </div>
        <div className="space-y-1">
          <h1 className="text-[15px] font-semibold text-slate-900">
            {paused ? 'Inicia sesión para continuar' : 'Iniciando sesión'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {paused
              ? 'No se pudo completar la redirección automática. Continúa manualmente para entrar a tu cuenta.'
              : 'Redirigiendo a tu cuenta...'}
          </p>
        </div>
        {!paused && (
          <div className="mx-auto w-5 h-5 rounded-full border-2 border-[#164e43] border-t-transparent animate-spin" />
        )}
        <div className="space-y-2 pt-0.5">
          <a
            href={loginHref}
            onClick={() => resetAutoOidcRedirectBudget('app')}
            className="inline-flex items-center justify-center w-full h-10 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold transition"
          >
            {paused ? 'Iniciar sesión en Lidini' : 'Continuar'}
          </a>
          {paused && (
            <a
              href={accountsSigninHref}
              onClick={() => resetAutoOidcRedirectBudget('app')}
              className="inline-flex items-center justify-center w-full h-9 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition"
            >
              Ir al portal de cuentas
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
