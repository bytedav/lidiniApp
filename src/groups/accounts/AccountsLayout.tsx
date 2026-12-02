import React, { useState } from 'react';
import { getClientPlatformUrls } from '../../lib/hostGroup';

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
  headerLabel = 'Lidini Accounts',
  title,
  subtitle,
  clientName,
  clientLogoUrl,
  clientOrigin,
  onNavigate,
  children,
}) => {
  const urls = getClientPlatformUrls();
  let accountsHostname = 'accounts.lidini.com';
  try {
    accountsHostname = new URL(urls.accountsUrl).host;
  } catch {
    // fallback default hostname
  }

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
          ? 'md:hidden mt-auto px-6 pt-6 pb-7 bg-white flex flex-col gap-4 text-[12px] text-[#444746]'
          : 'hidden md:flex w-full max-w-[1040px] px-4 pt-4 items-center justify-between gap-4 text-[12px] text-[#444746]'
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
    <div className="min-h-screen w-full bg-white md:bg-[#f0f4f9] text-[#1f1f1f] flex flex-col md:items-center md:justify-center md:px-6 md:py-10 font-['Plus_Jakarta_Sans','DM_Sans',system-ui,-apple-system,sans-serif]">
      <div className="w-full flex-1 flex flex-col md:flex-none md:max-w-[1040px] bg-white md:rounded-[28px] overflow-hidden">
        {/* Barra superior minimalista idéntica al layout de referencia */}
        <header className="h-[52px] px-6 md:px-9 border-b border-[#dadce0] flex items-center justify-between gap-4 shrink-0">
          <a
            href="/signin"
            onClick={goHome}
            className="inline-flex items-center gap-3 text-[14px] font-medium text-[#444746] hover:text-[#1f1f1f] transition-colors whitespace-nowrap"
          >
            <LidiniBrandMark className="w-5 h-5 shrink-0" />
            <span>{headerLabel}</span>
          </a>
        </header>

        {/* Cuerpo principal: 2 columnas en desktop, 1 columna vertical en móvil */}
        <main className="flex-1 md:flex-none px-6 md:px-9 pt-7 pb-6 md:pt-9 md:pb-11">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-7 md:gap-12 items-start">
            {/* Columna izquierda: Logo + Título grande + Subtítulo */}
            <div className="md:col-span-5">
              <div className="w-12 h-12 flex items-center justify-start">
                {clientLogoUrl ? (
                  <img
                    src={clientLogoUrl}
                    alt={clientName || 'Aplicación'}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-contain bg-[#f8f9fa]"
                  />
                ) : clientName ? (
                  <div className="w-12 h-12 rounded-xl bg-[#f0f4f9] text-[#1f1f1f] font-semibold text-xl flex items-center justify-center">
                    {clientName.slice(0, 1).toUpperCase()}
                  </div>
                ) : (
                  <LidiniBrandMark className="w-11 h-11" />
                )}
              </div>

              <h1 className="mt-5 text-[28px] sm:text-[32px] md:text-[36px] leading-[1.2] font-normal tracking-[-0.015em] text-[#1f1f1f] text-balance">
                {title}
              </h1>

              {clientName ? (
                <div className="mt-3 space-y-0.5">
                  <p className="text-[15px] md:text-[16px] leading-[1.5] text-[#1f1f1f]">
                    Ir a <span className="font-medium text-[#0b57d0]">{clientName}</span>
                  </p>
                  {clientOrigin && (
                    <p className="text-[12px] text-[#444746] truncate">{clientOrigin}</p>
                  )}
                </div>
              ) : (
                subtitle && (
                  <p className="mt-3 text-[15px] md:text-[16px] leading-[1.5] text-[#1f1f1f]">
                    {subtitle}
                  </p>
                )
              )}
            </div>

            {/* Columna derecha: Lista de cuentas / Formulario / Consentimiento */}
            <div className="md:col-span-7 md:pt-10 min-w-0">{children}</div>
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
                ? 'Ayuda de Lidini Accounts'
                : infoModal === 'privacy'
                  ? 'Política de Privacidad'
                  : 'Condiciones del Servicio'}
            </h2>
            <p className="text-[14px] leading-[1.55] text-[#444746]">
              {infoModal === 'help'
                ? `Estás usando el proveedor de identidad único de Lidini en ${accountsHostname}. Verifica siempre el dominio antes de ingresar tu contraseña o código de verificación.`
                : infoModal === 'privacy'
                  ? 'Lidini protege tus credenciales con sesiones aisladas por subdominio, PKCE S256 y verificación en dos pasos opcional. Solo compartimos con cada aplicación o tienda los datos que apruebes explícitamente.'
                  : 'El acceso mediante Lidini Accounts te permite iniciar sesión de forma segura en paneles de Lidini y aplicaciones autorizadas. Puedes revocar cualquier aplicación conectada en todo momento desde /settings.'}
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
