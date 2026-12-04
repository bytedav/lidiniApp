import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Spinner } from '../components/ui/spinner';
import {
  IoAlertCircleOutline,
  IoArrowBackOutline,
  IoCheckmarkCircle,
  IoEyeOffOutline,
  IoEyeOutline,
  IoLockClosedOutline,
  IoLogoWhatsapp,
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

type AuthMode = 'login' | 'register' | 'reset';

const COUNTRY_CODES: Array<{ code: string; label: string; short: string }> = [
  { code: '+51', short: 'PE +51', label: 'Perú (+51)' },
  { code: '+52', short: 'MX +52', label: 'México (+52)' },
  { code: '+57', short: 'CO +57', label: 'Colombia (+57)' },
  { code: '+54', short: 'AR +54', label: 'Argentina (+54)' },
  { code: '+56', short: 'CL +56', label: 'Chile (+56)' },
  { code: '+593', short: 'EC +593', label: 'Ecuador (+593)' },
  { code: '+591', short: 'BO +591', label: 'Bolivia (+591)' },
  { code: '+58', short: 'VE +58', label: 'Venezuela (+58)' },
  { code: '+595', short: 'PY +595', label: 'Paraguay (+595)' },
  { code: '+598', short: 'UY +598', label: 'Uruguay (+598)' },
  { code: '+507', short: 'PA +507', label: 'Panamá (+507)' },
  { code: '+506', short: 'CR +506', label: 'Costa Rica (+506)' },
  { code: '+34', short: 'ES +34', label: 'España (+34)' },
  { code: '+1', short: 'US +1', label: 'EE.UU. / Canadá (+1)' },
];

function buildE164Phone(countryCode: string, rawNational: string): string {
  const trimmed = rawNational.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (trimmed.startsWith('+')) {
    return `+${digits}`;
  }
  const dialDigits = countryCode.replace(/\D/g, '');
  if (dialDigits && digits.startsWith(dialDigits) && digits.length >= dialDigits.length + 8) {
    return `+${digits}`;
  }
  return `+${dialDigits}${digits}`;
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

  const [mode, setMode] = useState<AuthMode>('login');
  const [countryCode, setCountryCode] = useState('+51');
  const [nationalPhone, setNationalPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [registerStep, setRegisterStep] = useState<'form' | 'otp'>('form');
  const [resetStep, setResetStep] = useState<'form' | 'otp'>('form');
  const [otpCode, setOtpCode] = useState('');
  const [sentPhoneDisplay, setSentPhoneDisplay] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [suggestReset, setSuggestReset] = useState(false);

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

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setFormError(null);
    setSuggestReset(false);
    setOtpCode('');
    setSentPhoneDisplay(null);
    setRegisterStep('form');
    setResetStep('form');
    setShowPassword(false);
  };

  const baseOAuthPayload = () => ({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256' as const,
    state: params.state || undefined,
    scope: params.scope,
  });

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientInfo || submitting) return;
    setFormError(null);
    setSuggestReset(false);

    const fullPhone = buildE164Phone(countryCode, nationalPhone);
    if (!fullPhone || nationalPhone.replace(/\D/g, '').length < 7) {
      setFormError('Ingresa un número de WhatsApp válido.');
      return;
    }
    if (!password) {
      setFormError('Ingresa tu contraseña.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/storefront/v1/oauth/authorize/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...baseOAuthPayload(),
          phone: fullPhone,
          password,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.redirectTo) {
        if (json?.code === 'PASSWORD_NOT_SET') {
          setSuggestReset(true);
        }
        setFormError(json?.error || 'Número de WhatsApp o contraseña incorrectos.');
        return;
      }
      safeRedirectTo(json.redirectTo);
    } catch {
      setFormError('Error de conexión iniciando sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  const sendRegisterOtp = async () => {
    if (!clientInfo || submitting) return;
    setFormError(null);
    setSuggestReset(false);

    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setFormError('Ingresa tu nombre completo.');
      return;
    }
    const fullPhone = buildE164Phone(countryCode, nationalPhone);
    if (!fullPhone || nationalPhone.replace(/\D/g, '').length < 7) {
      setFormError('Ingresa un número de WhatsApp válido.');
      return;
    }
    if (password.length < 8) {
      setFormError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/storefront/v1/oauth/authorize/register-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...baseOAuthPayload(),
          fullName: cleanName,
          phone: fullPhone,
          password,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        if (res.status === 409 || json?.code === 'ACCOUNT_ALREADY_EXISTS') {
          setSuggestReset(true);
        }
        setFormError(json?.error || 'No se pudo enviar el código de verificación por WhatsApp.');
        return;
      }
      setSentPhoneDisplay(json.destination || fullPhone);
      setOtpCode('');
      setRegisterStep('otp');
    } catch {
      setFormError('Error de conexión enviando el código por WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendRegisterOtp();
  };

  const handleRegisterVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientInfo || submitting) return;
    setFormError(null);

    const fullPhone = sentPhoneDisplay || buildE164Phone(countryCode, nationalPhone);
    const cleanCode = otpCode.trim();
    if (!/^\d{5}$/.test(cleanCode)) {
      setFormError('Ingresa el código de 5 dígitos enviado a tu WhatsApp.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/storefront/v1/oauth/authorize/register-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...baseOAuthPayload(),
          phone: fullPhone,
          code: cleanCode,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.redirectTo) {
        setFormError(json?.error || 'Código incorrecto o expirado.');
        return;
      }
      safeRedirectTo(json.redirectTo);
    } catch {
      setFormError('No se pudo completar el registro.');
    } finally {
      setSubmitting(false);
    }
  };

  const sendPasswordResetOtp = async () => {
    if (!clientInfo || submitting) return;
    setFormError(null);

    const fullPhone = buildE164Phone(countryCode, nationalPhone);
    if (!fullPhone || nationalPhone.replace(/\D/g, '').length < 7) {
      setFormError('Ingresa un número de WhatsApp válido.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/storefront/v1/oauth/authorize/password-reset-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...baseOAuthPayload(),
          phone: fullPhone,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setFormError(json?.error || 'No se pudo enviar el código de recuperación.');
        return;
      }
      setSentPhoneDisplay(json.destination || fullPhone);
      setOtpCode('');
      setResetStep('otp');
    } catch {
      setFormError('Error de conexión enviando el código.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendPasswordResetOtp();
  };

  const handleResetVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientInfo || submitting) return;
    setFormError(null);

    const fullPhone = sentPhoneDisplay || buildE164Phone(countryCode, nationalPhone);
    const cleanCode = otpCode.trim();
    if (!/^\d{5}$/.test(cleanCode)) {
      setFormError('Ingresa el código de 5 dígitos enviado a tu WhatsApp.');
      return;
    }
    if (newPassword.length < 8) {
      setFormError('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/storefront/v1/oauth/authorize/password-reset-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...baseOAuthPayload(),
          phone: fullPhone,
          code: cleanCode,
          newPassword,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.redirectTo) {
        setFormError(json?.error || 'Código incorrecto o expirado.');
        return;
      }
      safeRedirectTo(json.redirectTo);
    } catch {
      setFormError('No se pudo restablecer la contraseña.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderPhoneInput = (inputId: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={inputId} className="text-xs font-semibold text-slate-700">
        Número de WhatsApp
      </Label>
      <div className="flex gap-2">
        <select
          aria-label="Código de país"
          value={countryCode}
          onChange={(e) => setCountryCode(e.target.value)}
          className="h-10 rounded-xl md:rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#164e43]/15 focus:border-[#164e43] shrink-0"
        >
          {COUNTRY_CODES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.short}
            </option>
          ))}
        </select>
        <div className="relative flex-1 min-w-0">
          <IoLogoWhatsapp className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            id={inputId}
            name="whatsapp_phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="999 888 777"
            value={nationalPhone}
            onChange={(e) => setNationalPhone(e.target.value.replace(/[^\d+\s-]/g, ''))}
            required
            className="h-10 md:h-10 text-sm md:text-sm pl-10 md:pl-10"
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f5f6f3] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-[0_18px_45px_rgba(15,23,42,0.08)] overflow-hidden">
        {/* Cabecera Lidini */}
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
                  Acceso autorizado para {clientInfo.store.businessName}:
                </p>
                <ul className="text-xs text-slate-600 space-y-1.5 pl-1">
                  <li className="flex items-center gap-2">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Perfil y WhatsApp verificado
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

              {/* Tabs Iniciar sesión / Crear cuenta */}
              {mode !== 'reset' ? (
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                      mode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Crear cuenta
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <p className="text-xs font-bold text-slate-800">Recuperar contraseña</p>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="inline-flex items-center gap-1 text-xs text-[#164e43] hover:underline font-medium"
                  >
                    <IoArrowBackOutline className="w-3.5 h-3.5" />
                    Volver a iniciar sesión
                  </button>
                </div>
              )}

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
                  <div className="flex items-start gap-2">
                    <IoAlertCircleOutline className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                  {suggestReset && (
                    <div className="flex flex-wrap gap-3 pl-6">
                      {mode === 'register' && (
                        <button
                          type="button"
                          onClick={() => switchMode('login')}
                          className="font-semibold text-[#164e43] hover:underline"
                        >
                          Ir a Iniciar sesión
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="font-semibold text-[#164e43] hover:underline"
                      >
                        Crear o recuperar contraseña
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Modo: Iniciar sesión (WhatsApp + Contraseña, sin OTP) */}
              {mode === 'login' && (
                <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                  {renderPhoneInput('oauth-login-phone')}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="oauth-login-password" className="text-xs font-semibold text-slate-700">
                        Contraseña
                      </Label>
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-xs text-[#164e43] hover:underline font-medium"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    </div>
                    <div className="relative">
                      <Input
                        id="oauth-login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Ingresa tu contraseña"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className="h-10 md:h-10 text-sm md:text-sm pr-10 md:pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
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
                    disabled={submitting}
                    className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm"
                  >
                    {submitting ? 'Ingresando...' : `Continuar a ${clientInfo.store.businessName}`}
                  </Button>
                </form>
              )}

              {/* Modo: Crear cuenta (Datos + OTP 5 dígitos por WhatsApp del negocio) */}
              {mode === 'register' && registerStep === 'form' && (
                <form onSubmit={handleRegisterSendSubmit} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="oauth-register-name" className="text-xs font-semibold text-slate-700">
                      Tu nombre completo
                    </Label>
                    <Input
                      id="oauth-register-name"
                      name="full_name"
                      type="text"
                      autoComplete="name"
                      placeholder="Ej. María García"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      className="h-10 md:h-10 text-sm md:text-sm"
                    />
                  </div>

                  {renderPhoneInput('oauth-register-phone')}

                  <div className="space-y-1.5">
                    <Label htmlFor="oauth-register-password" className="text-xs font-semibold text-slate-700">
                      Crea una contraseña
                    </Label>
                    <div className="relative">
                      <Input
                        id="oauth-register-password"
                        name="new_password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Mínimo 8 caracteres"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        minLength={8}
                        className="h-10 md:h-10 text-sm md:text-sm pr-10 md:pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                      >
                        {showPassword ? (
                          <IoEyeOffOutline className="w-4 h-4" />
                        ) : (
                          <IoEyeOutline className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Te enviaremos un código de 5 dígitos al WhatsApp ingresado desde{' '}
                    <span className="font-semibold text-slate-700">{clientInfo.store.businessName}</span>{' '}
                    para confirmar tu cuenta.
                  </p>

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm"
                  >
                    {submitting ? 'Enviando código...' : 'Enviar código por WhatsApp'}
                  </Button>
                </form>
              )}

              {mode === 'register' && registerStep === 'otp' && (
                <form onSubmit={handleRegisterVerifySubmit} className="space-y-3.5">
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    Enviamos un código de 5 dígitos por WhatsApp a{' '}
                    <span className="font-semibold">{sentPhoneDisplay}</span>.
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="oauth-register-otp" className="text-xs font-semibold text-slate-700">
                      Código de 5 dígitos
                    </Label>
                    <Input
                      id="oauth-register-otp"
                      name="otp_code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={5}
                      placeholder="00000"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                      required
                      autoFocus
                      className="h-11 md:h-11 text-center text-lg font-mono tracking-[0.4em]"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting || otpCode.length < 5}
                    className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm"
                  >
                    {submitting
                      ? 'Verificando...'
                      : `Confirmar y continuar a ${clientInfo.store.businessName}`}
                  </Button>

                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRegisterStep('form');
                        setOtpCode('');
                        setFormError(null);
                      }}
                      className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
                    >
                      <IoArrowBackOutline className="w-3.5 h-3.5" />
                      Cambiar datos
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void sendRegisterOtp()}
                      className="font-medium text-[#164e43] hover:underline disabled:opacity-50"
                    >
                      Reenviar código
                    </button>
                  </div>
                </form>
              )}

              {/* Modo: Recuperar contraseña (OTP 5 dígitos + Nueva contraseña) */}
              {mode === 'reset' && resetStep === 'form' && (
                <form onSubmit={handleResetSendSubmit} className="space-y-3.5">
                  {renderPhoneInput('oauth-reset-phone')}

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Te enviaremos un código de 5 dígitos por WhatsApp para crear una nueva contraseña.
                  </p>

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm"
                  >
                    {submitting ? 'Enviando código...' : 'Enviar código de recuperación'}
                  </Button>
                </form>
              )}

              {mode === 'reset' && resetStep === 'otp' && (
                <form onSubmit={handleResetVerifySubmit} className="space-y-3.5">
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    Enviamos un código de 5 dígitos por WhatsApp a{' '}
                    <span className="font-semibold">{sentPhoneDisplay}</span>.
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="oauth-reset-otp" className="text-xs font-semibold text-slate-700">
                      Código de 5 dígitos
                    </Label>
                    <Input
                      id="oauth-reset-otp"
                      name="otp_code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={5}
                      placeholder="00000"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                      required
                      autoFocus
                      className="h-11 md:h-11 text-center text-lg font-mono tracking-[0.4em]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="oauth-reset-password" className="text-xs font-semibold text-slate-700">
                      Nueva contraseña
                    </Label>
                    <div className="relative">
                      <Input
                        id="oauth-reset-password"
                        name="new_password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Mínimo 8 caracteres"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                        minLength={8}
                        className="h-10 md:h-10 text-sm md:text-sm pr-10 md:pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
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
                    disabled={submitting || otpCode.length < 5 || newPassword.length < 8}
                    className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm"
                  >
                    {submitting
                      ? 'Actualizando...'
                      : `Guardar y continuar a ${clientInfo.store.businessName}`}
                  </Button>

                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setResetStep('form');
                        setOtpCode('');
                        setFormError(null);
                      }}
                      className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
                    >
                      <IoArrowBackOutline className="w-3.5 h-3.5" />
                      Cambiar número
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void sendPasswordResetOtp()}
                      className="font-medium text-[#164e43] hover:underline disabled:opacity-50"
                    >
                      Reenviar código
                    </button>
                  </div>
                </form>
              )}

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
