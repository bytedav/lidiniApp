import React, { useState } from 'react';

export interface AccountsLeftPanelMeta {
  headerLabel?: string;
  title: string;
  subtitle?: React.ReactNode;
  clientName?: string | null;
  clientLogoUrl?: string | null;
  clientOrigin?: string | null;
}

interface AccountsLayoutProps {
  headerLabel?: string;
  title: string;
  subtitle?: React.ReactNode;
  clientName?: string | null;
  clientLogoUrl?: string | null;
  clientOrigin?: string | null;
  userEmail?: string | null;
  onNavigate?: (path: string) => void;
  children: React.ReactNode;
}

export const LidiniBrandMark: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="#164e43" />
    <path
      d="M8.5 7.25v9.5h7.25"
      stroke="#ffffff"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="15.75" cy="9.25" r="1.5" fill="#34d399" />
  </svg>
);

export const AccountsLayout: React.FC<AccountsLayoutProps> = ({
  headerLabel = 'Lidini',
  title,
  subtitle,
  clientName,
  clientLogoUrl,
  clientOrigin,
  onNavigate,
  children,
}) => {

  const [language, setLanguage] = useState<'es-419' | 'es-ES' | 'en-US'>('es-419');
  const [infoModal, setInfoModal] = useState<'help' | 'privacy' | 'terms' | null>(null);

  const goHome = (e: React.MouseEvent) => {
    if (!onNavigate) return;
    e.preventDefault();
    onNavigate('/signin');
  };

  const footerControls = (isMobile: boolean) => (
    <div
      className={
        isMobile
          ? 'md:hidden mt-4 px-5 pt-4 pb-5 border-t border-[#eef0f3] bg-white flex flex-col gap-3 text-[12px] text-[#444746]'
          : 'hidden md:flex w-full max-w-[820px] px-2 pt-3 items-center justify-between gap-4 text-[12px] text-[#444746]'
      }
    >
      <div className="relative inline-flex items-center w-fit">
        <label htmlFor={isMobile ? 'acc-lang-mobile' : 'acc-lang-desktop'} className="sr-only">
          Idioma
        </label>
        <select
          id={isMobile ? 'acc-lang-mobile' : 'acc-lang-desktop'}
          value={language}
          onChange={(e) => setLanguage(e.target.value as 'es-419' | 'es-ES' | 'en-US')}
          className="appearance-none bg-transparent pr-5 py-1 text-[12px] text-[#1f1f1f] rounded hover:bg-black/5 focus:outline-none focus:ring-1 focus:ring-[#0b57d0] cursor-pointer"
        >
          <option value="es-419">Español (Latinoamérica)</option>
          <option value="es-ES">Español (España)</option>
          <option value="en-US">English (United States)</option>
        </select>
        <svg
          viewBox="0 0 16 16"
          className="w-3.5 h-3.5 text-[#444746] pointer-events-none -ml-4"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M4.5 6.5 8 10l3.5-3.5h-7Z" />
        </svg>
      </div>

      <div className="flex items-center gap-6">
        <button
          type="button"
          onClick={() => setInfoModal('help')}
          className="text-[12px] text-[#444746] hover:text-[#1f1f1f] transition-colors cursor-pointer"
        >
          Ayuda
        </button>
        <button
          type="button"
          onClick={() => setInfoModal('privacy')}
          className="text-[12px] text-[#444746] hover:text-[#1f1f1f] transition-colors cursor-pointer"
        >
          Privacidad
        </button>
        <button
          type="button"
          onClick={() => setInfoModal('terms')}
          className="text-[12px] text-[#444746] hover:text-[#1f1f1f] transition-colors cursor-pointer"
        >
          Condiciones
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full bg-white md:bg-[#f0f4f9] text-[#1f1f1f] flex flex-col md:items-center md:justify-center md:px-6 md:py-6 font-['Plus_Jakarta_Sans','DM_Sans',system-ui,-apple-system,sans-serif]">
      <div className="w-full flex flex-col md:max-w-[820px] bg-white md:rounded-[24px] overflow-hidden md:border md:border-[#e3e7ed]/80 md:shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        {/* Barra superior minimalista */}
        <header className="h-12 px-5 md:px-7 border-b border-[#dadce0] flex items-center justify-between gap-4 shrink-0">
          <a
            href="/signin"
            onClick={goHome}
            className="inline-flex items-center gap-2.5 text-[14px] font-medium text-[#444746] hover:text-[#1f1f1f] transition-colors whitespace-nowrap"
          >
            <LidiniBrandMark className="w-5 h-5 shrink-0" />
            <span>{headerLabel}</span>
          </a>
        </header>

        {/* Cuerpo principal: 2 columnas compactas en desktop, 1 columna vertical en móvil */}
        <main className="px-5 md:px-7 pt-5 pb-5 md:py-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8 items-start">
            {/* Columna izquierda: Logo + Título + Subtítulo */}
            <div className="md:col-span-5">
              {(clientLogoUrl || clientName) ? (
                <div className="w-10 h-10 flex items-center justify-start">
                  {clientLogoUrl ? (
                    <img
                      src={clientLogoUrl}
                      alt={clientName || 'Aplicación'}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-xl object-contain bg-[#f8f9fa]"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-[#f0f4f9] text-[#1f1f1f] font-semibold text-lg flex items-center justify-center">
                      {clientName!.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                </div>
              ) : (
                <div className="hidden md:flex w-10 h-10 items-center justify-start">
                  <LidiniBrandMark className="w-10 h-10" />
                </div>
              )}

              <h1 className="mt-1 md:mt-4 text-[24px] sm:text-[26px] md:text-[30px] leading-[1.2] font-normal tracking-[-0.015em] text-[#1f1f1f] text-balance">
                {title}
              </h1>

              {clientName ? (
                <div className="mt-2 space-y-0.5">
                  <p className="text-[14px] md:text-[15px] leading-[1.45] text-[#1f1f1f]">
                    Ir a <span className="font-medium text-[#0b57d0]">{clientName}</span>
                  </p>
                  {clientOrigin && (
                    <p className="text-[12px] text-[#444746] truncate">{clientOrigin}</p>
                  )}
                </div>
              ) : (
                subtitle && (
                  <p className="mt-1.5 text-[14px] md:text-[15px] leading-[1.45] text-[#444746]">
                    {subtitle}
                  </p>
                )
              )}
            </div>

            {/* Columna derecha: Lista de cuentas / Formulario / Consentimiento */}
            <div className="md:col-span-7 md:pt-1 min-w-0">{children}</div>
          </div>
        </main>

        {/* Footer móvil dentro de la hoja blanca */}
        {footerControls(true)}
      </div>

      {/* Footer desktop debajo de la tarjeta */}
      {footerControls(false)}

      {/* Modal informativo de Ayuda / Privacidad / Condiciones */}
      {infoModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setInfoModal(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-[24px] p-6 space-y-4 text-[#1f1f1f]"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-[20px] font-normal text-[#1f1f1f]">
              {infoModal === 'help'
                ? 'Centro de ayuda'
                : infoModal === 'privacy'
                  ? 'Privacidad'
                  : 'Condiciones'}
            </h2>
            <p className="text-[14px] leading-[1.55] text-[#444746]">
              {infoModal === 'help'
                ? 'Estás ingresando desde el portal seguro de Lidini. Verifica siempre la dirección antes de escribir tu contraseña o código de verificación.'
                : infoModal === 'privacy'
                  ? 'Lidini protege tu cuenta con acceso seguro y verificación en dos pasos opcional. Solo compartimos con cada tienda o aplicación los datos que apruebes.'
                  : 'Desde tu cuenta puedes iniciar sesión en Lidini y administrar o revocar las aplicaciones conectadas en cualquier momento.'}
            </p>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="h-10 px-5 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] text-white text-[14px] font-medium transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
