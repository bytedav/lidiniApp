import React, { useState } from 'react';
import { getClientPlatformUrls } from '../../lib/hostGroup';
import { supabase } from '../../utils/supabase';

interface SignInPageProps {
  redirectTo?: string;
  embeddedInAuthorize?: boolean;
  clientBanner?: { name: string; logoUrl?: string | null; redirectOrigin: string } | null;
  onSignedIn?: (user: any) => void;
  onNavigate?: (path: string) => void;
}

export const SignInPage: React.FC<SignInPageProps> = ({
  redirectTo,
  embeddedInAuthorize = false,
  clientBanner,
  onSignedIn,
  onNavigate,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resolveDefaultRedirect = (): string => {
    if (redirectTo) return redirectTo;
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('redirect_to');
      if (q) return q;
    }
    return '/settings';
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const targetRedirect = resolveDefaultRedirect();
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
        return;
      }
      if (targetRedirect.startsWith('http')) {
        window.location.assign(data.redirectTo || targetRedirect);
        return;
      }
      const nextLocal = data.redirectTo && data.redirectTo !== '/' ? data.redirectTo : '/settings';
      if (onNavigate && !nextLocal.startsWith('http')) {
        onNavigate(nextLocal);
      } else {
        window.location.assign(nextLocal);
      }
    } catch {
      setError('No se pudo conectar con el servidor de identidad.');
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
        setError(data?.error || 'Código de autenticación inválido.');
        return;
      }
      if (onSignedIn) {
        onSignedIn(data.user);
        return;
      }
      const targetRedirect = resolveDefaultRedirect();
      if (targetRedirect.startsWith('http')) {
        window.location.assign(targetRedirect);
      } else if (onNavigate) {
        onNavigate(targetRedirect === '/' ? '/settings' : targetRedirect);
      } else {
        window.location.assign('/settings');
      }
    } catch {
      setError('Error validando el código MFA.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const urls = getClientPlatformUrls();
      const currentReturnPath =
        embeddedInAuthorize && typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : resolveDefaultRedirect();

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

      const fallbackReturn = `${urls.accountsUrl.replace(/\/+$/, '')}${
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
            oauthErr?.message ||
            'Google Sign-In requiere configurar GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET.'
        );
        return;
      }
      window.location.assign(oauthData.url);
    } catch {
      setError('No se pudo iniciar la autenticación con Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {clientBanner && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 flex items-center gap-3">
          {clientBanner.logoUrl ? (
            <img
              src={clientBanner.logoUrl}
              alt={clientBanner.name}
              className="w-9 h-9 rounded-lg object-cover border border-slate-200 bg-white"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-[#164e43]/10 text-[#164e43] font-bold flex items-center justify-center text-sm">
              {clientBanner.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs text-slate-500">Solicitado por</div>
            <div className="text-sm font-semibold text-slate-900 truncate">{clientBanner.name}</div>
            <div className="text-[11px] text-slate-500 truncate">{clientBanner.redirectOrigin}</div>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      {challengeToken ? (
        <form onSubmit={handleMfaSubmit} className="space-y-4">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs text-emerald-900">
            Tu cuenta tiene verificación en dos pasos (TOTP) activada. Ingresa el código de 6 dígitos
            de tu aplicación autenticadora.
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Código de autenticación (6 dígitos)
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              required
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="123456"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center text-lg tracking-[0.35em] font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition"
          >
            {loading ? 'Verificando...' : 'Verificar y continuar'}
          </button>
          <button
            type="button"
            onClick={() => {
              setChallengeToken(null);
              setTotpCode('');
              setError(null);
            }}
            className="w-full text-xs text-slate-600 hover:text-slate-900 py-1"
          >
            Volver al inicio de sesión
          </button>
        </form>
      ) : (
        <>
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Correo electrónico
              </label>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@negocio.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#164e43]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">Contraseña</label>
                <a
                  href="/forgot-password"
                  onClick={(e) => {
                    if (onNavigate) {
                      e.preventDefault();
                      onNavigate('/forgot-password');
                    }
                  }}
                  className="text-xs font-medium text-[#164e43] hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </a>
              </div>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#164e43]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition"
            >
              {loading ? 'Ingresando...' : 'Iniciar sesión'}
            </button>
          </form>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-2.5 text-slate-400">o continúa con</span>
            </div>
          </div>

          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleSignIn}
            className="w-full rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 font-medium py-2.5 text-sm flex items-center justify-center gap-2.5 transition"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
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

          {!embeddedInAuthorize && (
            <p className="text-center text-xs text-slate-600">
              ¿Aún no tienes cuenta?{' '}
              <a
                href="/register"
                onClick={(e) => {
                  if (onNavigate) {
                    e.preventDefault();
                    onNavigate('/register');
                  }
                }}
                className="font-semibold text-[#164e43] hover:underline"
              >
                Crear cuenta en Lidini
              </a>
            </p>
          )}
        </>
      )}
    </div>
  );
};
