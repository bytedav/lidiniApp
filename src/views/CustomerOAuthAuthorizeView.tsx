import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Spinner } from '../components/ui/spinner';
import {
  IoAlertCircleOutline,
  IoArrowBackOutline,
  IoCheckmarkCircle,
  IoLockClosedOutline,
  IoLogoWhatsapp,
  IoMailOutline,
  IoShieldCheckmarkOutline,
  IoStorefrontOutline,
} from '../components/Icons';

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
    };
  }, []);

  const [loadingClient, setLoadingClient] = useState(true);
  const [clientError, setClientError] = useState<string | null>(null);
  const [clientInfo, setClientInfo] = useState<OAuthClientInfo | null>(null);

  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [destination, setDestination] = useState('');
  const [fullName, setFullName] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'destination' | 'verify'>('destination');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [sentInfo, setSentInfo] = useState<string | null>(null);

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

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientInfo || submitting) return;
    setFormError(null);
    setSentInfo(null);
    const cleanDest = destination.trim();
    if (!cleanDest) {
      setFormError(
        channel === 'whatsapp'
          ? 'Ingresa tu número de WhatsApp.'
          : 'Ingresa tu correo electrónico.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/storefront/v1/oauth/authorize/otp-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: params.clientId,
          redirect_uri: params.redirectUri,
          code_challenge: params.codeChallenge,
          code_challenge_method: 'S256',
          state: params.state || undefined,
          scope: params.scope,
          channel,
          destination: cleanDest,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setFormError(json?.error || 'No se pudo enviar el código de verificación.');
        return;
      }
      setSentInfo(`Código enviado a ${json.destination || cleanDest}.`);
      setStep('verify');
    } catch {
      setFormError('Error de conexión enviando el código.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyAndAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientInfo || submitting) return;
    setFormError(null);
    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setFormError('Ingresa el código de 6 dígitos que recibiste.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/storefront/v1/oauth/authorize/otp-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: params.clientId,
          redirect_uri: params.redirectUri,
          code_challenge: params.codeChallenge,
          code_challenge_method: 'S256',
          state: params.state || undefined,
          scope: params.scope,
          channel,
          destination: destination.trim(),
          code: cleanCode,
          ...(fullName.trim() ? { fullName: fullName.trim() } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.redirectTo) {
        setFormError(json?.error || 'Código incorrecto o expirado.');
        return;
      }
      safeRedirectTo(json.redirectTo);
    } catch {
      setFormError('No se pudo completar la autorización.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f6f3] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-[0_18px_45px_rgba(15,23,42,0.08)] overflow-hidden">
        {/* Cabecera Lidini */}
        <div className="bg-[#164e43] px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <IoLockClosedOutline className="w-4 h-4 text-emerald-200" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-emerald-200/90 font-semibold">
                Acceso seguro de comprador
              </p>
              <p className="text-sm font-bold leading-tight">Continuar con Lidini</p>
            </div>
          </div>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-white/10 text-emerald-100">
            OAuth PKCE
          </span>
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
            <div className="space-y-5">
              {/* Tarjeta de tienda solicitante */}
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                {clientInfo.store.logoUrl ? (
                  <img
                    src={clientInfo.store.logoUrl}
                    alt={clientInfo.store.businessName}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-emerald-100 text-[#164e43] flex items-center justify-center font-bold text-lg shrink-0">
                    <IoStorefrontOutline className="w-6 h-6" />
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
                  Esta tienda podrá acceder únicamente a:
                </p>
                <ul className="text-xs text-slate-600 space-y-1.5 pl-1">
                  <li className="flex items-center gap-2">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Tu nombre, teléfono o correo verificado
                  </li>
                  <li className="flex items-center gap-2">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Tus direcciones de envío guardadas en Lidini
                  </li>
                  <li className="flex items-center gap-2">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Tus pedidos realizados en {clientInfo.store.businessName}
                  </li>
                </ul>
              </div>

              {/* Selector canal OTP */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setChannel('whatsapp');
                    setStep('destination');
                    setFormError(null);
                    setSentInfo(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    channel === 'whatsapp'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <IoLogoWhatsapp className="w-4 h-4 text-emerald-600" />
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChannel('email');
                    setStep('destination');
                    setFormError(null);
                    setSentInfo(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    channel === 'email'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <IoMailOutline className="w-4 h-4 text-slate-600" />
                  Correo
                </button>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <IoAlertCircleOutline className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {sentInfo && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  {sentInfo}
                </div>
              )}

              {step === 'destination' ? (
                <form onSubmit={handleSendOtp} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="oauth-dest" className="text-xs font-semibold text-slate-700">
                      {channel === 'whatsapp' ? 'Número de WhatsApp' : 'Correo electrónico'}
                    </Label>
                    <Input
                      id="oauth-dest"
                      type={channel === 'whatsapp' ? 'tel' : 'email'}
                      placeholder={
                        channel === 'whatsapp' ? '+51 999 888 777' : 'tucorreo@ejemplo.com'
                      }
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      required
                      className="h-10 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="oauth-name" className="text-xs font-semibold text-slate-700">
                      Tu nombre (opcional si ya tienes cuenta)
                    </Label>
                    <Input
                      id="oauth-name"
                      type="text"
                      placeholder="Ej. María García"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="h-10 text-sm"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm"
                  >
                    {submitting ? 'Enviando código...' : 'Enviar código de verificación'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyAndAuthorize} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="oauth-code" className="text-xs font-semibold text-slate-700">
                      Código de 6 dígitos
                    </Label>
                    <Input
                      id="oauth-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="000000"
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                      autoFocus
                      className="h-11 text-center text-lg font-mono tracking-[0.35em]"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting || code.length < 6}
                    className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm"
                  >
                    {submitting ? 'Autorizando...' : `Continuar a ${clientInfo.store.businessName}`}
                  </Button>

                  <button
                    type="button"
                    onClick={() => {
                      setStep('destination');
                      setCode('');
                      setFormError(null);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 py-1"
                  >
                    <IoArrowBackOutline className="w-3.5 h-3.5" />
                    Cambiar número o correo
                  </button>
                </form>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleCancelAndReturn}
                  className="text-xs text-slate-500 hover:text-slate-800 font-medium"
                >
                  Cancelar y volver a la tienda
                </button>
                <span className="text-[11px] text-slate-400">Protegido por Lidini</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
