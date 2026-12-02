import React, { useEffect, useState } from 'react';
import { buildOidcLoginRedirectHref } from '../../lib/hostGroup';

interface AppOidcGateProps {
  nextPath?: string;
  autoRedirect?: boolean;
}

export const AppOidcGate: React.FC<AppOidcGateProps> = ({ nextPath, autoRedirect = true }) => {
  const [loginHref] = useState<string>(() =>
    buildOidcLoginRedirectHref('app', nextPath || '/dashboard/inicio', false)
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !autoRedirect) return;
    window.location.replace(loginHref);
  }, [autoRedirect, loginHref]);

  return (
    <div className="min-h-screen bg-[#f5f6f3] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-sm p-6 text-center space-y-4">
        <div className="mx-auto w-10 h-10 rounded-xl bg-[#164e43] text-white font-bold flex items-center justify-center">
          L
        </div>
        <div className="space-y-1">
          <h1 className="text-base font-bold text-slate-900">Iniciando sesión</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Redirigiendo a tu cuenta...
          </p>
        </div>
        <div className="mx-auto w-6 h-6 rounded-full border-2 border-[#164e43] border-t-transparent animate-spin" />
        <a
          href={loginHref}
          className="inline-block w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold py-2.5 transition"
        >
          Continuar
        </a>
      </div>
    </div>
  );
};
