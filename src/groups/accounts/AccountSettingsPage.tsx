import React, { useCallback, useEffect, useState } from 'react';
import { getClientPlatformUrls } from '../../lib/hostGroup';
import type { AccountsLeftPanelMeta } from './AccountsLayout';

interface SettingsUser {
  id: string;
  email: string;
  fullName?: string | null;
  accountRole: string;
  mfaEnabled: boolean;
  mfaVerifiedAt?: string | null;
  emailVerifiedAt?: string | null;
}

interface IdpSessionEntry {
  id: string;
  current: boolean;
  userAgent?: string | null;
  authTime: string;
  mfaVerifiedAt?: string | null;
  expiresAt: string;
}

interface UserConsentEntry {
  id: string;
  clientId: string;
  storeId?: string | null;
  scopes: string[];
  clientName?: string;
  clientLogoUrl?: string | null;
}

interface AccountSettingsPageProps {
  onNavigate?: (path: string) => void;
  onSessionChanged?: () => void;
  onLeftMetaChange?: (meta: AccountsLeftPanelMeta | null) => void;
}

export const AccountSettingsPage: React.FC<AccountSettingsPageProps> = ({
  onNavigate,
  onSessionChanged,
  onLeftMetaChange,
}) => {
  const [user, setUser] = useState<SettingsUser | null>(null);
  const [sessions, setSessions] = useState<IdpSessionEntry[]>([]);
  const [consents, setConsents] = useState<UserConsentEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [mfaQr, setMfaQr] = useState<string | null>(null);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const urls = getClientPlatformUrls();

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/idp/settings', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.status === 401) {
        if (onNavigate) {
          onNavigate('/signin');
        } else {
          window.location.assign('/signin');
        }
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'No se pudo cargar la configuración de tu cuenta.');
        return;
      }
      setUser(data.user);
      setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      setConsents(Array.isArray(data.consents) ? data.consents : []);
    } catch {
      setError('Error de conexión con accounts.lidini.com.');
    } finally {
      setLoading(false);
    }
  }, [onNavigate]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (!onLeftMetaChange || !user) return;
    onLeftMetaChange({
      headerLabel: 'Lidini Accounts',
      title: user.fullName || 'Tu cuenta de Lidini',
      subtitle: `${user.email} · ${user.accountRole}`,
    });
  }, [onLeftMetaChange, user]);

  const handleEnrollMfa = async () => {
    setError(null);
    setNotice(null);
    setBusyAction('enroll');
    try {
      const res = await fetch('/api/idp/mfa/enroll', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'No se pudo iniciar la configuración TOTP.');
        return;
      }
      setMfaQr(String(data.qrDataUrl));
      setMfaSecret(String(data.secret));
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusyAction('verify-mfa');
    try {
      const res = await fetch('/api/idp/mfa/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: mfaVerifyCode.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Código TOTP inválido.');
        return;
      }
      setMfaQr(null);
      setMfaSecret(null);
      setMfaVerifyCode('');
      setNotice('Autenticación en dos pasos (TOTP) activada.');
      onSessionChanged?.();
      await loadSettings();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusyAction('disable-mfa');
    try {
      const res = await fetch('/api/idp/mfa/disable', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: mfaDisableCode.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'No se pudo desactivar MFA.');
        return;
      }
      setMfaDisableCode('');
      setNotice('Autenticación en dos pasos desactivada.');
      onSessionChanged?.();
      await loadSettings();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setBusyAction(`sess:${sessionId}`);
    try {
      await fetch(`/api/idp/sessions/${encodeURIComponent(sessionId)}/revoke`, {
        method: 'POST',
        credentials: 'include',
      });
      onSessionChanged?.();
      await loadSettings();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeConsent = async (clientId: string) => {
    setBusyAction(`consent:${clientId}`);
    try {
      await fetch(`/api/idp/consents/${encodeURIComponent(clientId)}/revoke`, {
        method: 'POST',
        credentials: 'include',
      });
      setNotice('Acceso de aplicación revocado.');
      await loadSettings();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOutAll = async () => {
    setBusyAction('signout');
    try {
      await fetch('/api/idp/signout', {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      onSessionChanged?.();
      if (onNavigate) {
        onNavigate('/signin');
      } else {
        window.location.assign('/signin');
      }
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) {
    return (
      <div className="py-8 flex items-center gap-3 text-[14px] text-[#444746]">
        <div className="w-5 h-5 rounded-full border-2 border-[#0b57d0] border-t-transparent animate-spin shrink-0" />
        <span>Cargando configuración de tu cuenta...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="rounded-[8px] bg-[#fce8e6] px-4 py-3 text-[13px] text-[#b3261e]">
        {error || 'Sesión no encontrada.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[8px] bg-[#e6f4ea] px-3.5 py-2.5 text-[13px] text-[#137333]">
          {notice}
        </div>
      )}

      {/* Accesos rápidos */}
      <div className="flex flex-wrap items-center gap-3 pb-5 border-b border-[#dadce0]">
        <a
          href={urls.appUrl}
          className="h-10 px-5 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] text-white text-[14px] font-medium inline-flex items-center transition-colors whitespace-nowrap"
        >
          Ir al Panel Lidini
        </a>
        {user.accountRole === 'super_admin' && (
          <a
            href={`${urls.adminUrl.replace(/\/+$/, '')}/admin`}
            className="h-10 px-5 rounded-full border border-[#747775] bg-white hover:bg-[#f8f9fa] text-[#1f1f1f] text-[14px] font-medium inline-flex items-center transition-colors whitespace-nowrap"
          >
            Panel Admin SaaS
          </a>
        )}
        <button
          type="button"
          disabled={busyAction === 'signout'}
          onClick={handleSignOutAll}
          className="h-10 px-4 rounded-full text-[#b3261e] hover:bg-[#fce8e6]/60 text-[14px] font-medium transition-colors whitespace-nowrap cursor-pointer"
        >
          {busyAction === 'signout' ? 'Cerrando...' : 'Cerrar sesión'}
        </button>
      </div>

      {/* Verificación en dos pasos (TOTP) */}
      <section className="pb-5 border-b border-[#dadce0] space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-medium text-[#1f1f1f]">
              Verificación en dos pasos (TOTP)
            </h2>
            <p className="text-[13px] text-[#444746] mt-0.5">
              {user.mfaEnabled
                ? 'Activa · Tu cuenta solicita código de un solo uso.'
                : 'Inactiva · Protege tu identidad con Google Authenticator o 1Password.'}
            </p>
          </div>
          {!user.mfaEnabled && !mfaQr && (
            <button
              type="button"
              disabled={busyAction === 'enroll'}
              onClick={handleEnrollMfa}
              className="h-9 px-4 rounded-full border border-[#747775] hover:bg-[#f8f9fa] text-[13px] font-medium text-[#0b57d0] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {busyAction === 'enroll' ? 'Generando...' : 'Activar'}
            </button>
          )}
        </div>

        {mfaQr && (
          <form onSubmit={handleVerifyMfa} className="space-y-4 pt-2">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <img
                src={mfaQr}
                alt="QR MFA Lidini"
                className="w-32 h-32 rounded-lg bg-white p-1 border border-[#dadce0] shrink-0"
              />
              {mfaSecret && (
                <div className="space-y-1 min-w-0">
                  <div className="text-[12px] text-[#444746]">Clave manual</div>
                  <code className="block text-[12px] font-mono text-[#1f1f1f] break-all">
                    {mfaSecret}
                  </code>
                </div>
              )}
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <input
                type="text"
                inputMode="numeric"
                required
                value={mfaVerifyCode}
                onChange={(e) => setMfaVerifyCode(e.target.value)}
                placeholder="Código de 6 dígitos"
                className="flex-1 h-11 rounded-[4px] border border-[#747775] px-3.5 text-center font-mono text-[15px] tracking-[0.25em] focus:border-[#0b57d0] focus:outline-none"
              />
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setMfaQr(null);
                    setMfaSecret(null);
                  }}
                  className="h-10 px-4 rounded-full text-[13px] font-medium text-[#444746] hover:bg-black/5 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyAction === 'verify-mfa'}
                  className="h-10 px-5 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] text-white text-[13px] font-medium cursor-pointer"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </form>
        )}

        {user.mfaEnabled && user.accountRole !== 'super_admin' && (
          <form onSubmit={handleDisableMfa} className="flex items-center gap-2.5 pt-1">
            <input
              type="text"
              inputMode="numeric"
              required
              value={mfaDisableCode}
              onChange={(e) => setMfaDisableCode(e.target.value)}
              placeholder="Código TOTP para desactivar"
              className="flex-1 h-10 rounded-[4px] border border-[#747775] px-3 text-[13px] font-mono focus:border-[#0b57d0] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction === 'disable-mfa'}
              className="h-10 px-4 rounded-full text-[13px] font-medium text-[#b3261e] hover:bg-[#fce8e6]/60 cursor-pointer"
            >
              Desactivar
            </button>
          </form>
        )}
      </section>

      {/* Aplicaciones conectadas */}
      <section className="pb-5 border-b border-[#dadce0] space-y-2.5">
        <h2 className="text-[15px] font-medium text-[#1f1f1f]">
          Aplicaciones conectadas ({consents.length})
        </h2>
        {consents.length === 0 ? (
          <p className="text-[13px] text-[#444746]">
            No hay aplicaciones de terceros autorizadas actualmente.
          </p>
        ) : (
          <ul className="divide-y divide-[#dadce0]">
            {consents.map((c) => (
              <li key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[#1f1f1f] truncate">
                    {c.clientName || c.clientId}
                  </div>
                  <div className="text-[12px] text-[#444746] truncate">
                    Permisos: {c.scopes.join(', ')}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyAction === `consent:${c.clientId}`}
                  onClick={() => handleRevokeConsent(c.clientId)}
                  className="text-[13px] font-medium text-[#b3261e] hover:underline shrink-0 cursor-pointer"
                >
                  Revocar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Sesiones activas */}
      <section className="space-y-2.5">
        <h2 className="text-[15px] font-medium text-[#1f1f1f]">
          Tus dispositivos ({sessions.length})
        </h2>
        <ul className="divide-y divide-[#dadce0]">
          {sessions.map((s) => (
            <li key={s.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-[#1f1f1f] truncate">
                  {s.current ? 'Sesión actual' : 'Sesión web'}
                </div>
                <div className="text-[12px] text-[#444746] truncate">
                  {s.userAgent || 'Navegador web'} ·{' '}
                  {new Date(s.authTime).toLocaleDateString('es-PE')}
                </div>
              </div>
              {!s.current && (
                <button
                  type="button"
                  disabled={busyAction === `sess:${s.id}`}
                  onClick={() => handleRevokeSession(s.id)}
                  className="text-[13px] font-medium text-[#b3261e] hover:underline shrink-0 cursor-pointer"
                >
                  Cerrar
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
