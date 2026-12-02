import React, { useCallback, useEffect, useState } from 'react';
import type { AccountsLeftPanelMeta } from './AccountsLayout';
import {
  ConsentView,
  type AuthorizeClientSummary,
  type ManageableStoreSummary,
} from './ConsentView';
import { SignInPage } from './SignInPage';
import { McpOAuthConsentCard } from '../../components/McpOAuthConsentCard';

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
  deferLoad?: boolean;
  sessionSyncVersion?: number;
  externalError?: string | null;
  onNavigate?: (path: string) => void;
  onSessionChanged?: () => void;
  onLeftMetaChange?: (meta: AccountsLeftPanelMeta | null) => void;
  onFullScreenModeChange?: (fullScreen: boolean) => void;
}

export const AuthorizePage: React.FC<AuthorizePageProps> = ({
  deferLoad = false,
  sessionSyncVersion = 0,
  externalError = null,
  onNavigate,
  onSessionChanged,
  onLeftMetaChange,
  onFullScreenModeChange,
}) => {
  const [ctx, setCtx] = useState<AuthorizeContextPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(externalError);

  // Estado para registro rápido de MFA dentro de /authorize (super_admin sin MFA)
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaQr, setMfaQr] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  // Estado para reautenticación reciente en flujos super_admin
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthTotp, setReauthTotp] = useState('');
  const [reauthBusy, setReauthBusy] = useState(false);

  useEffect(() => {
    if (externalError) {
      setError(externalError);
    }
  }, [externalError]);

  const loadContext = useCallback(async () => {
    if (deferLoad) {
      setLoading(true);
      return;
    }
    setLoading(true);
    setError(externalError || null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
    try {
      const qs = typeof window !== 'undefined' ? window.location.search : '';
      const res = await fetch(`/api/idp/authorize/context${qs}`, {
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as AuthorizeContextPayload | null;
      if (!res.ok || !data?.success) {
        setCtx(data);
        setError(data?.error || 'La solicitud de acceso no es válida.');
        return;
      }
      if (data.autoApprove && data.redirectTo) {
        window.location.replace(data.redirectTo);
        return;
      }
      setCtx(data);
    } catch {
      setError('No se pudo verificar la solicitud de acceso. Intenta nuevamente.');
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }, [deferLoad, externalError]);

  useEffect(() => {
    void loadContext();
  }, [loadContext, sessionSyncVersion]);

  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const searchClientId = (searchParams?.get('client_id') || '').trim();
  const isFirstPartyQueryClient =
    searchClientId === 'lidini-app' || searchClientId === 'lidini-admin';

  const searchHintsMcp =
    !isFirstPartyQueryClient &&
    Boolean(
      searchParams &&
        (/(?:^|\s)(?:mcp|store):/.test(searchParams.get('scope') || '') ||
          (searchParams.get('resource') || '').toLowerCase().includes('/mcp'))
    );

  const isMcpConsentActive = Boolean(
    !loading &&
      ctx?.client &&
      !ctx.client.firstParty &&
      ctx?.user &&
      ctx.requiresConsent &&
      !ctx.selectAccountOnly &&
      (ctx.needsStore ||
        (ctx.requestedScopes || []).some(
          (s) => s.startsWith('mcp:') || s.startsWith('store:')
        ))
  );

  useEffect(() => {
    if (!onFullScreenModeChange) return;
    onFullScreenModeChange(Boolean((loading && searchHintsMcp) || isMcpConsentActive));
    return () => {
      onFullScreenModeChange(false);
    };
  }, [isMcpConsentActive, loading, onFullScreenModeChange, searchHintsMcp]);

  useEffect(() => {
    if (!onLeftMetaChange) return;
    if (loading) {
      onLeftMetaChange({
        headerLabel: 'Acceder con Lidini',
        title: 'Verificando solicitud',
        subtitle: 'Un momento por favor...',
      });
      return;
    }
    if (!ctx?.success) {
      onLeftMetaChange({
        headerLabel: 'Acceder con Lidini',
        title: 'No se pudo continuar',
        subtitle: 'Revisa los detalles de la solicitud.',
      });
      return;
    }
    const clientBase = {
      headerLabel: 'Acceder con Lidini',
      clientName: ctx.client?.name || null,
      clientLogoUrl: ctx.client?.logoUrl || null,
      clientOrigin: ctx.client?.redirectOrigin || null,
    };
    if (ctx.requiresMfaSetup) {
      onLeftMetaChange({ ...clientBase, title: 'Protege tu cuenta' });
    } else if (ctx.requiresReauth) {
      onLeftMetaChange({ ...clientBase, title: 'Confirma tu identidad' });
    } else if (ctx.requiresLogin) {
      onLeftMetaChange({ ...clientBase, title: 'Inicia sesión' });
    } else if (ctx.selectAccountOnly) {
      onLeftMetaChange({ ...clientBase, title: 'Elige una cuenta' });
    } else {
      onLeftMetaChange({ ...clientBase, title: 'Autorizar acceso' });
    }
  }, [ctx, loading, onLeftMetaChange]);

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
        setError(data?.error || 'No se pudo iniciar la configuración.');
        return;
      }
      setMfaSecret(String(data.secret));
      setMfaQr(String(data.qrDataUrl));
    } catch {
      setError('No se pudo iniciar la configuración.');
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
        setError(data?.error || 'El código de verificación no es válido.');
        return;
      }
      setMfaSecret(null);
      setMfaQr(null);
      setMfaCode('');
      onSessionChanged?.();
      await loadContext();
    } catch {
      setError('No se pudo activar la verificación en dos pasos.');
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
      setError('No se pudo verificar tu identidad.');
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
    if (searchHintsMcp) {
      return (
        <McpOAuthConsentCard
          loading
          loadingLabel="Verificando solicitud..."
          clientName=""
          redirectTarget=""
          requestedScopes={[]}
        />
      );
    }
    return (
      <div className="py-5 flex items-center gap-3 text-[14px] text-[#444746]">
        <div className="w-5 h-5 rounded-full border-2 border-[#0b57d0] border-t-transparent animate-spin shrink-0" />
        <span>Verificando solicitud...</span>
      </div>
    );
  }

  if (error && !ctx?.requiresLogin && !ctx?.requiresMfaSetup && !ctx?.requiresReauth) {
    return (
      <div className="space-y-4">
        <div
          role="alert"
          className="rounded-[8px] bg-[#fce8e6] px-4 py-3 text-[13px] leading-[1.5] text-[#b3261e]"
        >
          {error}
        </div>
        {ctx?.user?.email && (
          <button
            type="button"
            onClick={handleSwitchAccount}
            className="w-full text-left flex items-center gap-3 py-3 px-2 -mx-2 rounded-lg hover:bg-[#f8f9fa] border-b border-[#dadce0] transition-colors cursor-pointer"
          >
            <span className="text-[14px] font-medium text-[#1f1f1f]">
              Cerrar sesión ({ctx.user.email}) y usar otra cuenta
            </span>
          </button>
        )}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void loadContext()}
            className="h-10 px-4 rounded-full border border-[#dadce0] text-[#1f1f1f] hover:bg-[#f8f9fa] text-[14px] font-medium transition-colors cursor-pointer"
          >
            Reintentar
          </button>
          <a
            href="/signin"
            onClick={(e) => {
              if (onNavigate) {
                e.preventDefault();
                onNavigate('/signin');
              }
            }}
            className="h-10 px-5 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] text-white text-[14px] font-medium inline-flex items-center transition-colors"
          >
            Volver al inicio
          </a>
        </div>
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
      <div className="space-y-5">
        <p className="text-[14px] leading-[1.5] text-[#444746]">
          <strong>{ctx.client?.name || 'Admin'}</strong> requiere activar la verificación en dos pasos antes de ingresar.
        </p>

        {error && (
          <div className="rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]">
            {error}
          </div>
        )}

        {!mfaQr ? (
          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={mfaBusy}
              onClick={handleStartInlineMfaEnroll}
              className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors cursor-pointer"
            >
              {mfaBusy ? 'Preparando...' : 'Configurar verificación en dos pasos'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleVerifyInlineMfa} className="space-y-5">
            <div className="flex flex-col sm:flex-row items-center gap-4 pb-4 border-b border-[#dadce0]">
              <img
                src={mfaQr}
                alt="Código QR"
                className="w-36 h-36 rounded-lg bg-white p-1 border border-[#dadce0] shrink-0"
              />
              {mfaSecret && (
                <div className="space-y-1 min-w-0">
                  <div className="text-[12px] font-medium text-[#444746]">Clave manual</div>
                  <code className="block text-[12px] font-mono text-[#1f1f1f] break-all">
                    {mfaSecret}
                  </code>
                </div>
              )}
            </div>
            <div>
              <label htmlFor="auth-mfa-code" className="block text-[12px] font-medium text-[#444746] mb-1.5">
                Código de 6 dígitos
              </label>
              <input
                id="auth-mfa-code"
                type="text"
                inputMode="numeric"
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456"
                className="w-full h-11 rounded-[6px] border border-[#747775] bg-white px-3.5 text-center font-mono tabular-nums text-[18px] tracking-[0.3em] text-[#1f1f1f] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={mfaBusy}
                className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors cursor-pointer"
              >
                {mfaBusy ? 'Activando...' : 'Activar y continuar'}
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  if (ctx?.requiresReauth && ctx.user) {
    return (
      <form onSubmit={handleReauthSubmit} className="space-y-3.5">
        <p className="text-[14px] leading-[1.5] text-[#444746]">
          Confirma tu contraseña y el código de verificación para <strong>{ctx.user.email}</strong>.
        </p>

        {error && (
          <div className="rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="reauth-pw" className="block text-[12px] font-medium text-[#444746] mb-1.5">
            Contraseña
          </label>
          <input
            id="reauth-pw"
            type="password"
            required
            autoComplete="current-password"
            value={reauthPassword}
            onChange={(e) => setReauthPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full h-11 rounded-[6px] border border-[#747775] bg-white px-3.5 text-[14px] text-[#1f1f1f] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="reauth-totp" className="block text-[12px] font-medium text-[#444746] mb-1.5">
            Código de verificación (6 dígitos)
          </label>
          <input
            id="reauth-totp"
            type="text"
            inputMode="numeric"
            required
            value={reauthTotp}
            onChange={(e) => setReauthTotp(e.target.value)}
            placeholder="123456"
            className="w-full h-11 rounded-[6px] border border-[#747775] bg-white px-3.5 text-center font-mono tabular-nums text-[18px] tracking-[0.3em] text-[#1f1f1f] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleSwitchAccount}
            className="h-10 px-3 -ml-3 rounded-full text-[#0b57d0] hover:bg-[#0b57d0]/[0.06] text-[14px] font-medium transition-colors cursor-pointer"
          >
            Usar otra cuenta
          </button>
          <button
            type="submit"
            disabled={reauthBusy}
            className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors cursor-pointer"
          >
            {reauthBusy ? 'Verificando...' : 'Continuar'}
          </button>
        </div>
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
