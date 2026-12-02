import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Spinner } from '../components/ui/spinner';
import {
  IoAlertCircleOutline,
  IoCheckmarkCircle,
  IoEyeOffOutline,
  IoEyeOutline,
  IoLockClosedOutline,
  IoShieldCheckmarkOutline,
  IoStorefrontOutline,
} from '../components/Icons';
import { authRedirectUrl } from '../services/authRedirect';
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

const GoogleLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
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

export const CustomerOAuthAuthorizeView: React.FC = () => {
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
      if (params.responseType !== 'code') {
        setClientError('response_type inválido. Solo se admite response_type=code con PKCE (S256).');
        setLoadingClient(false);
        return;
      }
      if (!params.clientId || !params.redirectUri || !params.codeChallenge) {
        setClientError('Faltan parámetros obligatorios (client_id, redirect_uri o code_challenge).');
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
        setClientInfo({
          store: json.store,
          redirectOrigin: json.redirectOrigin,
          scope: json.scope || params.scope,
          googleEnabled: Boolean(json.googleEnabled),
          googleMode: json.googleMode,
        });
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
          '<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;display:flex;align-items:center;justify-content:center;min-height:90vh;color:#0f172a;text-align:center;padding:20px"><div><p style="font-size:15px;font-weight:600;margin:0 0 6px">Conectando con Google...</p><p style="font-size:13px;color:#64748b;margin:0">Un momento por favor.</p></div></div>';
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

      const onMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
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

  return (
    <div className="min-h-screen bg-[#f5f6f3] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-[0_18px_45px_rgba(15,23,42,0.08)] overflow-hidden">
        <div className="bg-[#164e43] px-6 py-4 text-white flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
            <IoLockClosedOutline className="w-4 h-4 text-emerald-200" />
          </div>
          <p className="text-sm font-bold leading-tight">Continuar con Lidini</p>
        </div>

        <div className="p-6">
          {loadingClient ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Spinner className="w-6 h-6 text-[#164e43]" />
              <p className="text-sm font-medium">Verificando solicitud de la tienda...</p>
            </div>
          ) : clientError || !clientInfo ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-900">
                <IoAlertCircleOutline className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold">No se pudo autorizar esta solicitud</p>
                  <p className="text-xs text-rose-700 mt-1 leading-relaxed">
                    {clientError || 'Parámetros de autorización inválidos.'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Tarjeta de tienda solicitante */}
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                {clientInfo.store.logoUrl ? (
                  <img
                    src={clientInfo.store.logoUrl}
                    alt={clientInfo.store.businessName}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-emerald-100 text-[#164e43] flex items-center justify-center font-bold text-lg shrink-0">
                    <IoStorefrontOutline className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {clientInfo.store.businessName}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{clientInfo.redirectOrigin}</p>
                </div>
              </div>

              {/* Permisos */}
              <div className="rounded-xl border border-slate-200/80 p-3.5 bg-white space-y-2">
                <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <IoShieldCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                  Acceso autorizado para {clientInfo.store.businessName}:
                </p>
                <ul className="text-xs text-slate-600 space-y-1.5 pl-1">
                  <li className="flex items-center gap-2">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Perfil y contacto verificado
                  </li>
                  <li className="flex items-center gap-2">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Direcciones de envío guardadas
                  </li>
                  <li className="flex items-center gap-2">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Historial de pedidos en esta tienda
                  </li>
                </ul>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <IoAlertCircleOutline className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {clientInfo.googleEnabled && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={Boolean(busyAction)}
                    onClick={handleGoogleContinue}
                    className="w-full h-10 bg-white hover:bg-slate-50 border-slate-200 text-slate-800 font-semibold rounded-xl text-sm flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0"
                  >
                    <GoogleLogoSvg className="w-4 h-4 shrink-0" />
                    <span>
                      {busyAction === 'google' ? 'Conectando con Google...' : 'Continuar con Google'}
                    </span>
                  </Button>

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="mx-3 text-[11px] font-medium text-slate-400 whitespace-nowrap">
                      o usa tu correo o WhatsApp
                    </span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>
                </>
              )}

              {/* Selector Iniciar sesión / Crear cuenta */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setFormError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    authMode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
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
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    authMode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>

              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="oauth-identifier" className="text-xs font-semibold text-slate-700">
                    Correo o número de WhatsApp
                  </Label>
                  <Input
                    id="oauth-identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="tucorreo@ejemplo.com o +51 999 888 777"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                    className="h-10 text-sm"
                  />
                </div>

                {authMode === 'register' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="oauth-fullname" className="text-xs font-semibold text-slate-700">
                      Tu nombre completo
                    </Label>
                    <Input
                      id="oauth-fullname"
                      type="text"
                      autoComplete="name"
                      placeholder="Ej. María García"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="h-10 text-sm"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="oauth-password" className="text-xs font-semibold text-slate-700">
                    Contraseña
                  </Label>
                  <div className="relative">
                    <Input
                      id="oauth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                      placeholder={authMode === 'register' ? 'Mínimo 8 caracteres' : '••••••••'}
                      minLength={authMode === 'register' ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="h-10 text-sm pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? (
                        <IoEyeOffOutline className="w-4 h-4" />
                      ) : (
                        <IoEyeOutline className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={Boolean(busyAction)}
                  className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm whitespace-nowrap shrink-0"
                >
                  {busyAction === 'password'
                    ? 'Verificando...'
                    : authMode === 'register'
                      ? 'Crear cuenta y continuar'
                      : `Continuar a ${clientInfo.store.businessName}`}
                </Button>
              </form>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-start">
                <button
                  type="button"
                  onClick={handleCancelAndReturn}
                  className="text-xs text-slate-500 hover:text-slate-800 font-medium"
                >
                  Cancelar y volver a la tienda
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
