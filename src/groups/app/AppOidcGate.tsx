import React, { useEffect, useState } from 'react';
import { buildOidcLoginRedirectHref, getClientPlatformUrls } from '../../lib/hostGroup';

interface AppOidcGateProps {
  nextPath?: string;
}

export const AppOidcGate: React.FC<AppOidcGateProps> = ({ nextPath }) => {
  const [loginHref] = useState<string>(() =>
    buildOidcLoginRedirectHref('app', nextPath || '/dashboard/inicio', false)
  );
  const urls = getClientPlatformUrls();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.location.replace(loginHref);
  }, [loginHref]);

  return (
    <div className="min-h-screen bg-[#f5f6f3] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-sm p-6 text-center space-y-4">
        <div className="mx-auto w-10 h-10 rounded-xl bg-[#164e43] text-white font-bold flex items-center justify-center">
          L
        </div>
        <div className="space-y-1">
          <h1 className="text-base font-bold text-slate-900">Conectando con Lidini Accounts</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Redirigiendo al proveedor de identidad único en{' '}
            <strong className="font-semibold text-slate-800">
              {(() => {
                try {
                  return new URL(urls.accountsUrl).host;
                } catch {
                  return 'accounts.lidini.com';
                }
              })()}
            </strong>
            .
          </p>
        </div>
        <div className="mx-auto w-6 h-6 rounded-full border-2 border-[#164e43] border-t-transparent animate-spin" />
        <a
          href={loginHref}
          className="inline-block w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold py-2.5 transition"
        >
          Continuar manualmente
        </a>
      </div>
    </div>
  );
};
