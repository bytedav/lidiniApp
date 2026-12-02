import React, { useCallback, useEffect, useState } from 'react';
import {
  ConsentView,
  type AuthorizeClientSummary,
  type ManageableStoreSummary,
} from './ConsentView';
import { SignInPage } from './SignInPage';

interface AuthorizeContextPayload {
  success: boolean;
  authenticated?: boolean;
  requiresLogin?: boolean;
  requiresMfaSetup?: boolean;
  requiresReauth?: boolean;
  requiresConsent?: boolean;
  selectAccountOnly?: boolean;
  autoApprove?: boolean;
  redirectTo?: string;
  client?: AuthorizeClientSummary;
  requestedScopes?: string[];
  needsStore?: boolean;
  stores?: ManageableStoreSummary[];
  user?: {
    id: string;
    email: string;
    fullName?: string | null;
    accountRole: string;
    mfaEnabled?: boolean;
  };
  error?: string;
}

interface AuthorizePageProps {
  onNavigate?: (path: string) => void;
  onSessionChanged?: () => void;
}

export const AuthorizePage: React.FC<AuthorizePageProps> = ({
  onNavigate,
  onSessionChanged,
}) => {
  const [ctx, setCtx] = useState<AuthorizeContextPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Estado para registro rápido de MFA dentro de /authorize (super_admin sin MFA)
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaQr, setMfaQr] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  // Estado para reautenticación reciente en flujos super_admin
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthTotp, setReauthTotp] = useState('');
  const [reauthBusy, setReauthBusy] = useState(false);

  const loadContext = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = typeof window !== 'undefined' ? window.location.search : '';
      const res = await fetch(`/api/idp/authorize/context${qs}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as AuthorizeContextPayload | null;
      if (!res.ok || !data?.success) {
        setCtx(data);
        setError(data?.error || 'La solicitud de autorización OIDC no es válida.');
        return;
      }
      if (data.autoApprove && data.redirectTo) {
        window.location.replace(data.redirectTo);
        return;
      }
      setCtx(data);
    } catch {
      setError('No se pudo cargar el contexto de autorización.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const handleStartInlineMfaEnroll = async () => {
    setError(null);
    setMfaBusy(true);
    try {
      const res = await fetch('/api/idp/mfa/enroll', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'No se pudo generar el código QR MFA.');
        return;
      }
      setMfaSecret(String(data.secret));
      setMfaQr(String(data.qrDataUrl));
    } catch {
      setError('Error generando el secreto TOTP.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleVerifyInlineMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMfaBusy(true);
    try {
      const res = await fetch('/api/idp/mfa/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: mfaCode.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Código TOTP inválido.');
        return;
      }
      setMfaSecret(null);
      setMfaQr(null);
      setMfaCode('');
      onSessionChanged?.();
      await loadContext();
    } catch {
      setError('No se pudo activar MFA.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleReauthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ctx?.user?.email) return;
    setError(null);
    setReauthBusy(true);
    try {
      const res = await fetch('/api/idp/signin', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: ctx.user.email,
          password: reauthPassword,
          totpCode: reauthTotp.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || data.mfaRequired) {
        setError(
          data?.error || 'Verifica tu contraseña y el código de 6 dígitos de tu autenticador.'
        );
        return;
      }
      setReauthPassword('');
      setReauthTotp('');
      onSessionChanged?.();
      await loadContext();
    } catch {
      setError('No se pudo completar la reautenticación.');
    } finally {
      setReauthBusy(false);
    }
  };

  const handleSwitchAccount = async () => {
    await fetch('/api/idp/signout', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    }).catch(() => {});
    onSessionChanged?.();
    await loadContext();
  };

  if (loading) {
    return (
      <div className="py-10 text-center space-y-3">
        <div className="mx-auto w-8 h-8 rounded-full border-2 border-[#164e43] border-t-transparent animate-spin" />
        <p className="text-xs text-slate-600">Validando solicitud OAuth 2.1 / PKCE...</p>
      </div>
    );
  }

  if (error && !ctx?.requiresLogin && !ctx?.requiresMfaSetup && !ctx?.requiresReauth) {
    return (
      <div className="space-y-4">
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 leading-relaxed"
        >
          {error}
        </div>
        {ctx?.user?.email && (
          <button
            type="button"
            onClick={handleSwitchAccount}
            className="w-full rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold py-2.5 text-sm transition"
          >
            Cerrar sesión ({ctx.user.email}) y usar otra cuenta
          </button>
        )}
        <a
          href="/signin"
          onClick={(e) => {
            if (onNavigate) {
              e.preventDefault();
              onNavigate('/signin');
            }
          }}
          className="block text-center text-xs font-semibold text-[#164e43] hover:underline"
        >
          Ir a Lidini Accounts
        </a>
      </div>
    );
  }

  if (ctx?.requiresLogin) {
    return (
      <SignInPage
        embeddedInAuthorize
        clientBanner={ctx.client || null}
        onSignedIn={() => {
          onSessionChanged?.();
          void loadContext();
        }}
        onNavigate={onNavigate}
      />
    );
  }

  if (ctx?.requiresMfaSetup) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 leading-relaxed">
          El panel <strong>{ctx.client?.name || 'Admin'}</strong> exige verificación en dos pasos
          (TOTP) activa en tu cuenta antes de continuar.
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        {!mfaQr ? (
          <button
            type="button"
            disabled={mfaBusy}
            onClick={handleStartInlineMfaEnroll}
            className="w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition"
          >
            {mfaBusy ? 'Preparando...' : 'Configurar autenticador TOTP ahora'}
          </button>
        ) : (
          <form onSubmit={handleVerifyInlineMfa} className="space-y-4">
            <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <img
                src={mfaQr}
                alt="QR TOTP MFA"
                className="w-40 h-40 rounded-lg bg-white p-1.5 border border-slate-200"
              />
              {mfaSecret && (
                <div className="text-[11px] font-mono text-slate-600 break-all text-center">
                  Clave manual: {mfaSecret}
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Código de 6 dígitos generado
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center font-mono text-base tracking-[0.3em] focus:outline-none focus:ring-2 focus:ring-[#164e43]"
              />
            </div>
            <button
              type="submit"
              disabled={mfaBusy}
              className="w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition"
            >
              {mfaBusy ? 'Activando...' : 'Activar MFA y continuar'}
            </button>
          </form>
        )}
      </div>
    );
  }

  if (ctx?.requiresReauth && ctx.user) {
    return (
      <form onSubmit={handleReauthSubmit} className="space-y-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-900 leading-relaxed">
          Por seguridad, el acceso a <strong>{ctx.client?.name || 'Admin'}</strong> requiere
          reautenticación reciente con contraseña y MFA para <strong>{ctx.user.email}</strong>.
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Contraseña</label>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={reauthPassword}
            onChange={(e) => setReauthPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#164e43]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Código MFA (6 dígitos)
          </label>
          <input
            type="text"
            inputMode="numeric"
            required
            value={reauthTotp}
            onChange={(e) => setReauthTotp(e.target.value)}
            placeholder="123456"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center font-mono text-base tracking-[0.3em] focus:outline-none focus:ring-2 focus:ring-[#164e43]"
          />
        </div>

        <button
          type="submit"
          disabled={reauthBusy}
          className="w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition"
        >
          {reauthBusy ? 'Verificando...' : 'Confirmar identidad'}
        </button>

        <button
          type="button"
          onClick={handleSwitchAccount}
          className="w-full text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          Cambiar de cuenta
        </button>
      </form>
    );
  }

  if (ctx?.client && ctx?.user && (ctx.requiresConsent || ctx.selectAccountOnly)) {
    return (
      <ConsentView
        client={ctx.client}
        user={ctx.user}
        requestedScopes={ctx.requestedScopes || []}
        needsStore={Boolean(ctx.needsStore)}
        stores={ctx.stores || []}
        selectAccountOnly={Boolean(ctx.selectAccountOnly)}
        onDecisionSuccess={(redirectTarget) => window.location.replace(redirectTarget)}
        onSwitchAccount={handleSwitchAccount}
      />
    );
  }

  return null;
};
