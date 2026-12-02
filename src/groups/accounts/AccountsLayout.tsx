import React from 'react';
import { getClientPlatformUrls } from '../../lib/hostGroup';

interface AccountsLayoutProps {
  title: string;
  subtitle?: string;
  userEmail?: string | null;
  onNavigate?: (path: string) => void;
  children: React.ReactNode;
}

export const AccountsLayout: React.FC<AccountsLayoutProps> = ({
  title,
  subtitle,
  userEmail,
  onNavigate,
  children,
}) => {
  const urls = getClientPlatformUrls();
  let accountsHostname = 'accounts.lidini.com';
  try {
    accountsHostname = new URL(urls.accountsUrl).host;
  } catch {}

  const go = (e: React.MouseEvent, path: string) => {
    if (!onNavigate) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="min-h-screen bg-[#f5f6f3] text-slate-900 flex flex-col justify-between">
      {/* Barra superior anti-phishing de accounts.lidini.com */}
      <header className="w-full border-b border-emerald-950/10 bg-white/90 backdrop-blur">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <a
            href="/signin"
            onClick={(e) => go(e, userEmail ? '/settings' : '/signin')}
            className="flex items-center gap-2.5 text-slate-900 hover:opacity-90"
          >
            <span className="w-8 h-8 rounded-xl bg-[#164e43] text-white font-bold text-sm flex items-center justify-center shadow-sm">
              L
            </span>
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight">Lidini Accounts</div>
              <div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                <span aria-hidden="true">🔒</span>
                <span>{accountsHostname}</span>
              </div>
            </div>
          </a>

          <nav className="flex items-center gap-2 text-xs font-medium">
            {userEmail ? (
              <>
                <span className="hidden sm:inline-block px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                  {userEmail}
                </span>
                <a
                  href="/settings"
                  onClick={(e) => go(e, '/settings')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-950/5 hover:bg-emerald-950/10 text-emerald-900"
                >
                  Seguridad y cuenta
                </a>
              </>
            ) : (
              <>
                <a
                  href="/signin"
                  onClick={(e) => go(e, '/signin')}
                  className="px-3 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700"
                >
                  Iniciar sesión
                </a>
                <a
                  href="/register"
                  onClick={(e) => go(e, '/register')}
                  className="px-3 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white"
                >
                  Crear cuenta
                </a>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-2xl shadow-[0_18px_45px_rgba(15,23,42,0.08)] p-6 sm:p-8">
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold mb-3">
              <span>Identidad verificada</span>
              <span>·</span>
              <span>{accountsHostname}</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">{title}</h1>
            {subtitle && (
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{subtitle}</p>
            )}
          </div>
          {children}
        </div>
      </main>

      <footer className="w-full border-t border-slate-200/80 bg-white/70 py-4 px-4 text-center text-xs text-slate-500">
        Verifica siempre que la barra de direcciones muestre{' '}
        <strong className="font-semibold text-slate-700">{accountsHostname}</strong> antes de
        ingresar tu contraseña o código MFA.
      </footer>
    </div>
  );
};
