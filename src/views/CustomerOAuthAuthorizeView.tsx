import React, { useEffect, useMemo, useState } from 'react';
import {
  AccountsLayout,
  type AccountsLeftPanelMeta,
} from '../groups/accounts/AccountsLayout';
import { authRedirectUrl } from '../services/authRedirect';
import { getClientPlatformUrls } from '../lib/hostGroup';
import { createEphemeralOAuthSupabaseClient } from '../utils/supabase';

interface OAuthClientInfo {
  store: {
    id: string;
    username: string;
    businessName: string;
    logoUrl: string | null;
    currency: string;
  };
  redirectOrigin: string;
  scope: string;
  googleEnabled: boolean;
  googleMode?: 'direct_google' | 'supabase_fallback';
}

const INPUT_CLASS =
  'w-full h-11 rounded-[6px] border border-[#747775] bg-white px-3.5 text-[14px] text-[#1f1f1f] placeholder:text-[#5f6368] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none transition-colors';

const GoogleLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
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
);

function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export const CustomerOAuthAuthorizeView: React.FC<{
  embedded?: boolean;
  onLeftMetaChange?: (meta: AccountsLeftPanelMeta | null) => void;
}> = ({ embedded = false, onLeftMetaChange }) => {
  const params = useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        clientId: '',
        redirectUri: '',
        responseType: '',
        codeChallenge: '',
        codeChallengeMethod: 'S256',
        state: '',
        scope: 'profile addresses orders',
        googleError: '',
      };
    }
    const qs = new URLSearchParams(window.location.search);
    return {
      clientId: (qs.get('client_id') || '').trim(),
      redirectUri: (qs.get('redirect_uri') || '').trim(),
      responseType: (qs.get('response_type') || 'code').trim(),
      codeChallenge: (qs.get('code_challenge') || '').trim(),
      codeChallengeMethod: (qs.get('code_challenge_method') || 'S256').trim(),
      state: (qs.get('state') || '').trim(),
      scope: (qs.get('scope') || 'profile addresses orders').trim(),
      googleError: (qs.get('google_error') || '').trim(),
    };
  }, []);

  const [loadingClient, setLoadingClient] = useState(true);
  const [clientError, setClientError] = useState<string | null>(null);
  const [clientInfo, setClientInfo] = useState<OAuthClientInfo | null>(null);

  const [step, setStep] = useState<'choose' | 'password'>('choose');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busyAction, setBusyAction] = useState<null | 'google' | 'password'>(null);
  const [formError, setFormError] = useState<string | null>(params.googleError || null);

  useEffect(() => {
    let active = true;
    async function loadClient() {
      setLoadingClient(true);
      setClientError(null);
      if (params.responseType !== 'code' || !params.clientId || !params.redirectUri || !params.codeChallenge) {
        setClientError('El enlace de acceso no es válido. Vuelve a la tienda e inténtalo nuevamente.');
        setLoadingClient(false);
        return;
      }
      try {
        const qs = new URLSearchParams({
          client_id: params.clientId,
          redirect_uri: params.redirectUri,
          code_challenge: params.codeChallenge,
          code_challenge_method: params.codeChallengeMethod || 'S256',
          ...(params.state ? { state: params.state } : {}),
          ...(params.scope ? { scope: params.scope } : {}),
        });
        const res = await fetch(`/api/storefront/v1/oauth/client-info?${qs.toString()}`);
        const json = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !json?.success || !json?.store) {
          setClientError(json?.error || 'No se pudo validar la tienda solicitante.');
          setLoadingClient(false);
          return;
        }
        const info: OAuthClientInfo = {
          store: json.store,
          redirectOrigin: json.redirectOrigin,
          scope: json.scope || params.scope,
          googleEnabled: Boolean(json.googleEnabled),
          googleMode: json.googleMode,
        };
        setClientInfo(info);
        if (!info.googleEnabled) {
          setStep('password');
        }
      } catch {
        if (!active) return;
        setClientError('Error de conexión validando la solicitud.');
      } finally {
        if (active) setLoadingClient(false);
      }
    }
    void loadClient();
    return () => {
      active = false;
    };
  }, [params]);

  const leftMeta: AccountsLeftPanelMeta = useMemo(() => {
    if (loadingClient) {
      return {
        headerLabel: 'Acceder con Lidini',
        title: 'Verificando solicitud',
        subtitle: 'Un momento por favor...',
      };
    }
    if (clientError || !clientInfo) {
      return {
        headerLabel: 'Acceder con Lidini',
        title: 'No se pudo continuar',
        subtitle: 'Vuelve a la tienda e inténtalo nuevamente.',
      };
    }
    const title =
      step === 'choose'
        ? 'Elige una cuenta'
        : authMode === 'register'
          ? 'Crea tu cuenta'
          : 'Inicia sesión';
    return {
      headerLabel: 'Acceder con Lidini',
      title,
      clientName: clientInfo.store.businessName,
      clientLogoUrl: clientInfo.store.logoUrl,
      clientOrigin: clientInfo.redirectOrigin,
    };
  }, [authMode, clientError, clientInfo, loadingClient, step]);

  useEffect(() => {
    if (onLeftMetaChange) {
      onLeftMetaChange(leftMeta);
    }
  }, [leftMeta, onLeftMetaChange]);

  const safeRedirectTo = (targetUrl: string) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      if (clientInfo && parsed.origin.toLowerCase() !== clientInfo.redirectOrigin.toLowerCase()) {
        return;
      }
      window.location.assign(parsed.toString());
    } catch {
      // ignore invalid url
    }
  };

  const handleCancelAndReturn = () => {
    if (!clientInfo || !params.redirectUri) return;
    try {
      const url = new URL(params.redirectUri);
      url.searchParams.set('error', 'access_denied');
      if (params.state) url.searchParams.set('state', params.state);
      safeRedirectTo(url.toString());
    } catch {
      // ignore
    }
  };

  const pkcePayload = {
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256' as const,
    ...(params.state ? { state: params.state } : {}),
    scope: params.scope,
  };

  const openGooglePopupSync = (): Window | null => {
    if (typeof window === 'undefined') return null;
    const width = 500;
    const height = 650;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
    const popup = window.open(
      'about:blank',
      'lidini_customer_google_oauth',
      `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes`
    );
    if (popup) {
      try {
        popup.document.title = 'Conectando con Google · Lidini';
        popup.document.body.innerHTML =
          '<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;display:flex;align-items:center;justify-content:center;min-height:90vh;color:#1f1f1f;text-align:center;padding:20px"><div><p style="font-size:15px;font-weight:500;margin:0 0 6px">Conectando con Google...</p><p style="font-size:13px;color:#444746;margin:0">Un momento por favor.</p></div></div>';
      } catch {
        // noop
      }
    }
    return popup;
  };

  const waitForPopupCallback = (
    popup: Window,
    targetAuthUrl: string,
    expectedTypes: string[]
  ): Promise<Record<string, any>> => {
    return new Promise((resolve) => {
      let settled = false;
      let closeGraceTimer: number | null = null;

      const finish = (payload: Record<string, any>) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('message', onMessage);
        window.clearInterval(pollTimer);
        window.clearTimeout(timeoutTimer);
        if (closeGraceTimer !== null) window.clearTimeout(closeGraceTimer);
        resolve(payload);
      };

      const allowedOrigins = new Set<string>([window.location.origin]);
      const platformUrls = getClientPlatformUrls();
      for (const u of [platformUrls.appUrl, platformUrls.accountsUrl, platformUrls.adminUrl]) {
        try {
          allowedOrigins.add(new URL(u).origin);
        } catch {}
      }

      const onMessage = (event: MessageEvent) => {
        if (!allowedOrigins.has(event.origin)) return;
        const msg = event.data as Record<string, any> | null;
        if (!msg || typeof msg !== 'object' || !expectedTypes.includes(String(msg.type || ''))) {
          return;
        }
        finish(msg);
      };

      window.addEventListener('message', onMessage);

      try {
        popup.location.replace(targetAuthUrl);
      } catch {
        finish({ error: 'No se pudo abrir la página de inicio de sesión de Google.' });
        return;
      }

      const pollTimer = window.setInterval(() => {
        if (popup.closed && closeGraceTimer === null) {
          closeGraceTimer = window.setTimeout(() => {
            finish({ _closedWithoutMsg: true });
          }, 500);
        }
      }, 350);

      const timeoutTimer = window.setTimeout(() => {
        try {
          if (!popup.closed) popup.close();
        } catch {
          // noop
        }
        finish({ error: 'Tiempo de espera agotado al conectar con Google. Inténtalo nuevamente.' });
      }, 5 * 60_000);
    });
  };

  const handleGoogleContinue = async () => {
    if (!clientInfo || busyAction) return;
    setFormError(null);
    setBusyAction('google');

    const inIframe = isRunningInIframe();
    const needsPopup = inIframe || clientInfo.googleMode === 'supabase_fallback';
    const popup = needsPopup ? openGooglePopupSync() : null;

    if (needsPopup && !popup) {
      setFormError(
        'Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para continuar.'
      );
      setBusyAction(null);
      return;
    }

    try {
      const res = await fetch('/api/storefront/v1/oauth/authorize/google/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...pkcePayload,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
          isPopup: Boolean(popup),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        if (popup && !popup.closed) popup.close();
        setFormError(json?.error || 'No se pudo iniciar sesión con Google.');
        setBusyAction(null);
        return;
      }

      if (json.mode === 'direct_google' && typeof json.authUrl === 'string') {
        if (!popup) {
          window.location.assign(json.authUrl);
          return;
        }
        const cb = await waitForPopupCallback(popup, json.authUrl, [
          'LIDINI_CUSTOMER_GOOGLE_OAUTH_CALLBACK',
        ]);
        if (cb._closedWithoutMsg) {
          setBusyAction(null);
          return;
        }
        if (cb.error || !cb.redirectTo) {
          setFormError(String(cb.error || 'No se pudo completar el inicio de sesión con Google.'));
          setBusyAction(null);
          return;
        }
        safeRedirectTo(String(cb.redirectTo));
        return;
      }

      if (json.mode === 'supabase_fallback') {
        if (!popup) {
          setFormError('Permite las ventanas emergentes para iniciar sesión con Google.');
          setBusyAction(null);
          return;
        }

        const ephemeralSupabase = createEphemeralOAuthSupabaseClient();
        const redirectTo = authRedirectUrl('oauth');
        const { data, error: oauthErr } = await ephemeralSupabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo,
            skipBrowserRedirect: true,
            queryParams: {
              prompt: 'select_account',
            },
          },
        });
        if (oauthErr || !data?.url) {
          if (!popup.closed) popup.close();
          setFormError(oauthErr?.message || 'No se pudo iniciar sesión con Google.');
          setBusyAction(null);
          return;
        }

        const cb = await waitForPopupCallback(popup, data.url, ['LIDINI_GOOGLE_OAUTH_CALLBACK']);
        if (cb._closedWithoutMsg) {
          setBusyAction(null);
          return;
        }
        if (cb.error || cb.errorCode) {
          const desc = String(cb.errorDescription || cb.error || '').replace(/\+/g, ' ').trim();
          if (cb.error === 'access_denied' || desc.toLowerCase().includes('access_denied')) {
            setFormError('Se canceló el inicio de sesión con Google.');
          } else {
            setFormError(desc || 'No se pudo completar el inicio de sesión con Google.');
          }
          setBusyAction(null);
          return;
        }

        let accessToken = '';
        if (cb.code) {
          const { data: exData, error: exErr } = await ephemeralSupabase.auth.exchangeCodeForSession(
            String(cb.code)
          );
          if (exErr || !exData?.session?.access_token) {
            setFormError(exErr?.message || 'No se pudo validar tu sesión con Google.');
            setBusyAction(null);
            return;
          }
          accessToken = exData.session.access_token;
        } else if (cb.accessToken && cb.refreshToken) {
          const { data: setData, error: setErr } = await ephemeralSupabase.auth.setSession({
            access_token: String(cb.accessToken),
            refresh_token: String(cb.refreshToken),
          });
          if (setErr || !setData?.session?.access_token) {
            setFormError(setErr?.message || 'No se pudo iniciar sesión con Google.');
            setBusyAction(null);
            return;
          }
          accessToken = setData.session.access_token;
        } else {
          const { data: sessData } = await ephemeralSupabase.auth.getSession();
          accessToken = sessData?.session?.access_token || '';
        }

        if (!accessToken) {
          setFormError('No se recibió una sesión válida de Google. Inténtalo nuevamente.');
          setBusyAction(null);
          return;
        }

        const authRes = await fetch('/api/storefront/v1/oauth/authorize/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...pkcePayload,
            supabaseAccessToken: accessToken,
          }),
        });
        const authJson = await authRes.json().catch(() => ({}));
        if (!authRes.ok || !authJson?.success || !authJson?.redirectTo) {
          setFormError(authJson?.error || 'No se pudo autorizar tu cuenta de Google.');
          setBusyAction(null);
          return;
        }

        safeRedirectTo(String(authJson.redirectTo));
        return;
      }

      if (popup && !popup.closed) popup.close();
      setFormError('No se pudo iniciar sesión con Google.');
      setBusyAction(null);
    } catch {
      if (popup && !popup.closed) {
        try {
          popup.close();
        } catch {
          // noop
        }
      }
      setFormError('Error de conexión al iniciar sesión con Google.');
      setBusyAction(null);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientInfo || busyAction) return;
    setFormError(null);

    const cleanId = identifier.trim();
    if (!cleanId) {
      setFormError('Ingresa tu correo electrónico o número de WhatsApp.');
      return;
    }
    if (authMode === 'register' && password.length < 8) {
      setFormError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (!password) {
      setFormError('Ingresa tu contraseña.');
      return;
    }

    setBusyAction('password');
    try {
      const endpoint =
        authMode === 'register'
          ? '/api/storefront/v1/oauth/authorize/password/register'
          : '/api/storefront/v1/oauth/authorize/password/login';

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...pkcePayload,
          identifier: cleanId,
          password,
          ...(authMode === 'register' && fullName.trim() ? { fullName: fullName.trim() } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.redirectTo) {
        setFormError(
          json?.error ||
            (authMode === 'register'
              ? 'No se pudo crear la cuenta.'
              : 'Correo/teléfono o contraseña incorrectos.')
        );
        return;
      }

      safeRedirectTo(json.redirectTo);
    } catch {
      setFormError('Error de conexión al autorizar tu cuenta.');
    } finally {
      setBusyAction(null);
    }
  };

  const innerContent = loadingClient ? (
    <div className="py-5 flex items-center gap-3 text-[14px] text-[#444746]">
      <div className="w-5 h-5 rounded-full border-2 border-[#0b57d0] border-t-transparent animate-spin shrink-0" />
      <span>Verificando solicitud de la tienda...</span>
    </div>
  ) : clientError || !clientInfo ? (
    <div className="rounded-[8px] bg-[#fce8e6] px-4 py-3 text-[13px] leading-[1.5] text-[#b3261e]">
      {clientError || 'Parámetros de autorización inválidos.'}
    </div>
  ) : (
    <div>
      {formError && (
        <div
          role="alert"
          className="mb-4 rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]"
        >
          {formError}
        </div>
      )}

      {clientInfo.googleEnabled && step === 'choose' ? (
        <div>
          {/* Fila 1: Acceso directo con Google */}
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={handleGoogleContinue}
            className="w-full text-left flex items-center gap-3.5 py-3.5 px-2 -mx-2 rounded-lg hover:bg-[#f8f9fa] disabled:opacity-60 border-b border-[#dadce0] transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 flex items-center justify-center shrink-0">
              <GoogleLogoSvg className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium text-[#1f1f1f]">
                {busyAction === 'google' ? 'Conectando con Google...' : 'Continuar con Google'}
              </div>
              <div className="text-[12px] text-[#444746]">
                Usa tu cuenta de Google para continuar a {clientInfo.store.businessName}
              </div>
            </div>
          </button>

          {/* Fila 2: Usar correo o WhatsApp */}
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => {
              setFormError(null);
              setStep('password');
            }}
            className="w-full text-left flex items-center gap-3.5 py-3.5 px-2 -mx-2 rounded-lg hover:bg-[#f8f9fa] disabled:opacity-60 border-b border-[#dadce0] transition-colors cursor-pointer"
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
            <span className="text-[14px] font-medium text-[#1f1f1f]">
              Usar correo o WhatsApp
            </span>
          </button>

          <p className="mt-5 text-[12px] leading-[1.55] text-[#444746]">
            Antes de usar {clientInfo.store.businessName}, revisa su{' '}
            <a
              href={clientInfo.redirectOrigin}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0b57d0] font-medium hover:underline"
            >
              Política de Privacidad
            </a>{' '}
            y{' '}
            <a
              href={clientInfo.redirectOrigin}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0b57d0] font-medium hover:underline"
            >
              Condiciones del Servicio
            </a>
            .
          </p>

          <div className="mt-4 flex justify-start">
            <button
              type="button"
              onClick={handleCancelAndReturn}
              className="text-[13px] font-medium text-[#0b57d0] hover:underline cursor-pointer"
            >
              Cancelar y volver a la tienda
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Pestañas minimalistas Iniciar sesión / Crear cuenta */}
          <div className="flex border-b border-[#dadce0] gap-6">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setFormError(null);
              }}
              className={`pb-2.5 text-[14px] font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                authMode === 'login'
                  ? 'border-[#0b57d0] text-[#0b57d0]'
                  : 'border-transparent text-[#444746] hover:text-[#1f1f1f]'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setFormError(null);
              }}
              className={`pb-2.5 text-[14px] font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                authMode === 'register'
                  ? 'border-[#0b57d0] text-[#0b57d0]'
                  : 'border-transparent text-[#444746] hover:text-[#1f1f1f]'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="oauth-identifier" className="block text-[12px] font-medium text-[#444746] mb-1.5">
                Correo o número de WhatsApp
              </label>
              <input
                id="oauth-identifier"
                type="text"
                autoComplete="username"
                placeholder="tucorreo@ejemplo.com o +51 999 888 777"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                className={INPUT_CLASS}
              />
            </div>

            {authMode === 'register' && (
              <div>
                <label htmlFor="oauth-fullname" className="block text-[12px] font-medium text-[#444746] mb-1.5">
                  Tu nombre completo
                </label>
                <input
                  id="oauth-fullname"
                  type="text"
                  autoComplete="name"
                  placeholder="Ej. María García"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            )}

            <div>
              <label htmlFor="oauth-password" className="block text-[12px] font-medium text-[#444746] mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="oauth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                  placeholder={authMode === 'register' ? 'Mínimo 8 caracteres' : 'Ingresa tu contraseña'}
                  minLength={authMode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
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
            </div>

            <p className="text-[12px] leading-[1.6] text-[#444746] pt-1">
              Al continuar compartes con {clientInfo.store.businessName} tu perfil, direcciones guardadas e historial de pedidos en esta tienda. Revisa su{' '}
              <a
                href={clientInfo.redirectOrigin}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0b57d0] font-medium hover:underline"
              >
                Política de Privacidad
              </a>{' '}
              y{' '}
              <a
                href={clientInfo.redirectOrigin}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0b57d0] font-medium hover:underline"
              >
                Condiciones del Servicio
              </a>
              .
            </p>

            <div className="flex items-center justify-between gap-3 pt-2">
              {clientInfo.googleEnabled ? (
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setStep('choose');
                  }}
                  className="h-10 px-3 -ml-3 rounded-full text-[#0b57d0] hover:bg-[#0b57d0]/[0.06] text-[14px] font-medium transition-colors cursor-pointer"
                >
                  Atrás
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCancelAndReturn}
                  className="h-10 px-3 -ml-3 rounded-full text-[#0b57d0] hover:bg-[#0b57d0]/[0.06] text-[14px] font-medium transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
              )}

              <button
                type="submit"
                disabled={Boolean(busyAction)}
                className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {busyAction === 'password'
                  ? 'Verificando...'
                  : authMode === 'register'
                    ? 'Crear cuenta'
                    : 'Continuar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return innerContent;
  }

  return (
    <AccountsLayout
      headerLabel={leftMeta.headerLabel}
      title={leftMeta.title}
      subtitle={leftMeta.subtitle}
      clientName={leftMeta.clientName}
      clientLogoUrl={leftMeta.clientLogoUrl}
      clientOrigin={leftMeta.clientOrigin}
    >
      {innerContent}
    </AccountsLayout>
  );
};
