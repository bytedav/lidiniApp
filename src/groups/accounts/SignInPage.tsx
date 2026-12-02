import React, { useState } from 'react';
import { buildOidcLoginRedirectHref, getClientPlatformUrls } from '../../lib/hostGroup';
import { parseHostHeader } from '../../../lib/hostConfig';
import { supabase } from '../../utils/supabase';

interface SignInPageProps {
  redirectTo?: string;
  embeddedInAuthorize?: boolean;
  activeSessionUser?: { email: string; fullName?: string | null } | null;
  clientBanner?: { name: string; logoUrl?: string | null; redirectOrigin: string } | null;
  onSignedIn?: (user: any) => void;
  onNavigate?: (path: string) => void;
}

const INPUT_CLASS =
  'w-full h-11 rounded-[6px] border border-[#747775] bg-white px-3.5 text-[14px] text-[#1f1f1f] placeholder:text-[#5f6368] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none transition-colors';

export const SignInPage: React.FC<SignInPageProps> = ({
  redirectTo,
  embeddedInAuthorize = false,
  activeSessionUser = null,
  onSignedIn,
  onNavigate,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [useAnotherAccount, setUseAnotherAccount] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const err = new URLSearchParams(window.location.search).get('error');
    if (err === 'google_session_expired') {
      return 'Tu sesión de Google venció. Inténtalo nuevamente.';
    }
    return null;
  });

  const urls = getClientPlatformUrls();
  const isPreviewHost =
    typeof window !== 'undefined' && parseHostHeader(window.location.host).isPreview;
  const workspaceHref = isPreviewHost
    ? buildOidcLoginRedirectHref('app', '/dashboard/inicio', false)
    : urls.appUrl;

  const getExplicitRedirect = (): string => {
    if (redirectTo) return redirectTo;
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('redirect_to');
      if (q) return q;
    }
    return '';
  };

  const navigateAfterAuth = (serverRedirectTo?: string | null) => {
    const explicit = getExplicitRedirect();
    const candidate =
      explicit ||
      (serverRedirectTo && serverRedirectTo !== '/' && serverRedirectTo !== '/settings'
        ? serverRedirectTo
        : '');
    if (candidate) {
      if (candidate.startsWith('http')) {
        window.location.assign(candidate);
        return;
      }
      if (onNavigate && !candidate.startsWith('/api/')) {
        onNavigate(candidate);
        return;
      }
      window.location.assign(candidate);
      return;
    }
    window.location.assign(workspaceHref);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const targetRedirect = getExplicitRedirect();
      const res = await fetch('/api/idp/signin', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          redirect_to: targetRedirect.startsWith('http') ? targetRedirect : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Credenciales inválidas.');
        return;
      }
      if (data.mfaRequired && data.challengeToken) {
        setChallengeToken(String(data.challengeToken));
        setTotpCode('');
        return;
      }
      if (onSignedIn) {
        onSignedIn(data.user);
        if (embeddedInAuthorize) return;
      }
      navigateAfterAuth(data.redirectTo);
    } catch {
      setError('No se pudo conectar. Inténtalo nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/idp/signin/mfa', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken,
          totpCode: totpCode.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'El código de verificación no es válido.');
        return;
      }
      if (onSignedIn) {
        onSignedIn(data.user);
        if (embeddedInAuthorize) return;
      }
      navigateAfterAuth(data.redirectTo);
    } catch {
      setError('No se pudo validar el código de verificación.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const currentReturnPath =
        embeddedInAuthorize && typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : getExplicitRedirect() || workspaceHref;

      const res = await fetch('/api/auth/google/start', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'idp_oidc',
          origin: typeof window !== 'undefined' ? window.location.origin : urls.accountsUrl,
          isPopup: false,
          redirectTo: currentReturnPath,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.mode === 'direct_google' && typeof data?.authUrl === 'string') {
        window.location.assign(data.authUrl);
        return;
      }

      const fallbackReturn = currentReturnPath.startsWith('http')
        ? currentReturnPath
        : `${urls.accountsUrl.replace(/\/+$/, '')}${
            currentReturnPath.startsWith('/') ? currentReturnPath : '/settings'
          }`;
      const { data: oauthData, error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: fallbackReturn,
          skipBrowserRedirect: true,
        },
      });
      if (oauthErr || !oauthData?.url) {
        setError(
          data?.error ||
            'El inicio de sesión con Google no está disponible en este momento.'
        );
        return;
      }
      window.location.assign(oauthData.url);
    } catch {
      setError('No se pudo iniciar sesión con Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  // Selector de cuenta rápido cuando visita /signin con sesión activa
  if (!embeddedInAuthorize && activeSessionUser && !useAnotherAccount && !challengeToken) {
    const displayName =
      (activeSessionUser.fullName || '').trim() ||
      activeSessionUser.email.split('@')[0] ||
      'Tu cuenta';
    const initials = displayName.slice(0, 2).toUpperCase();

    return (
      <div>
        <button
          type="button"
          onClick={() => navigateAfterAuth(null)}
          className="w-full text-left flex items-center gap-3.5 py-3.5 px-2 -mx-2 rounded-lg hover:bg-[#f8f9fa] border-b border-[#dadce0] transition-colors cursor-pointer"
        >
          <div className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-medium text-[#1f1f1f] truncate">{displayName}</div>
            <div className="text-[12px] text-[#444746] truncate">{activeSessionUser.email}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setUseAnotherAccount(true)}
          className="w-full text-left flex items-center gap-3.5 py-3.5 px-2 -mx-2 rounded-lg hover:bg-[#f8f9fa] border-b border-[#dadce0] transition-colors cursor-pointer"
        >
          <div className="w-7 h-7 flex items-center justify-center text-[#444746] shrink-0">
            <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6" aria-hidden="true">
              <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="12" cy="9.25" r="3" stroke="currentColor" strokeWidth="1.6" />
              <path
                d="M6.75 18.25c1.1-2.2 3-3.25 5.25-3.25s4.15 1.05 5.25 3.25"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <span className="text-[14px] font-medium text-[#1f1f1f]">Usar otra cuenta</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]"
        >
          {error}
        </div>
      )}

      {challengeToken ? (
        <form onSubmit={handleMfaSubmit} className="space-y-4">
          <p className="text-[14px] leading-[1.5] text-[#444746]">
            Ingresa el código de 6 dígitos de tu app autenticadora.
          </p>
          <div>
            <label htmlFor="signin-totp" className="block text-[12px] font-medium text-[#444746] mb-1.5">
              Código de verificación (6 dígitos)
            </label>
            <input
              id="signin-totp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              required
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="123456"
              className="w-full h-11 rounded-[6px] border border-[#747775] bg-white px-3.5 text-center text-[17px] tracking-[0.35em] font-mono tabular-nums text-[#1f1f1f] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setChallengeToken(null);
                setTotpCode('');
                setError(null);
              }}
              className="h-10 px-3 -ml-3 rounded-full text-[#0b57d0] hover:bg-[#0b57d0]/[0.06] text-[14px] font-medium transition-colors cursor-pointer"
            >
              Volver
            </button>
            <button
              type="submit"
              disabled={loading}
              className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {loading ? 'Verificando...' : 'Verificar'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="signin-email" className="block text-[12px] font-medium text-[#444746] mb-1.5">
                Correo electrónico
              </label>
              <input
                id="signin-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@negocio.com"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="signin-password" className="block text-[12px] font-medium text-[#444746] mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="signin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Ingresa tu contraseña"
                  className={`${INPUT_CLASS} pr-16`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-2 px-2 text-[12px] font-medium text-[#0b57d0] hover:underline cursor-pointer"
                >
                  {showPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
              <div className="mt-2">
                <a
                  href="/forgot-password"
                  onClick={(e) => {
                    if (onNavigate) {
                      e.preventDefault();
                      onNavigate('/forgot-password');
                    }
                  }}
                  className="text-[13px] font-medium text-[#0b57d0] hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </a>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              {!embeddedInAuthorize ? (
                <a
                  href="/register"
                  onClick={(e) => {
                    if (onNavigate) {
                      e.preventDefault();
                      onNavigate('/register');
                    }
                  }}
                  className="h-10 px-3 -ml-3 rounded-full text-[#0b57d0] hover:bg-[#0b57d0]/[0.06] text-[14px] font-medium inline-flex items-center transition-colors whitespace-nowrap"
                >
                  Crear cuenta
                </a>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={loading}
                className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {loading ? 'Ingresando...' : 'Siguiente'}
              </button>
            </div>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#dadce0]" />
            <span className="mx-3 text-[12px] text-[#5f6368]">o</span>
            <div className="flex-grow border-t border-[#dadce0]" />
          </div>

          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleSignIn}
            className="w-full h-10 px-5 rounded-full border border-[#747775] bg-white hover:bg-[#f8f9fa] disabled:opacity-50 text-[#1f1f1f] text-[14px] font-medium flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{googleLoading ? 'Conectando...' : 'Continuar con Google'}</span>
          </button>
        </>
      )}
    </div>
  );
};
