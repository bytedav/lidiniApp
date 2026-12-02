import React, { useCallback, useEffect, useState } from 'react';
import { getClientPlatformUrls } from '../../lib/hostGroup';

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
}

export const AccountSettingsPage: React.FC<AccountSettingsPageProps> = ({
  onNavigate,
  onSessionChanged,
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
      setNotice('Autenticación en dos pasos (TOTP) activada correctamente.');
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
      setNotice('MFA desactivado.');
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
      <div className="py-10 text-center space-y-2">
        <div className="mx-auto w-7 h-7 rounded-full border-2 border-[#164e43] border-t-transparent animate-spin" />
        <p className="text-xs text-slate-600">Cargando seguridad de tu cuenta...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="text-center text-xs text-rose-700">
        {error || 'Sesión no encontrada.'}
      </div>
    );
  }

  return (
    <div className="space-y-6 text-sm">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      {/* Perfil y accesos rápidos */}
      <section className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-bold text-slate-900 truncate">
              {user.fullName || user.email}
            </div>
            <div className="text-xs text-slate-600 truncate">{user.email}</div>
          </div>
          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[11px] font-semibold uppercase">
            {user.accountRole}
          </span>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <a
            href={urls.appUrl}
            className="px-3 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold"
          >
            Ir al Panel Lidini
          </a>
          {user.accountRole === 'super_admin' && (
            <a
              href={`${urls.adminUrl.replace(/\/+$/, '')}/admin`}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              Ir a Admin SaaS
            </a>
          )}
        </div>
      </section>

      {/* Seguridad MFA */}
      <section className="rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Autenticación en dos pasos (TOTP)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {user.mfaEnabled
                ? 'Tu cuenta está protegida con códigos TOTP de un solo uso.'
                : 'Añade un autenticador (Google Authenticator / 1Password) para proteger tu cuenta.'}
            </p>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
              user.mfaEnabled
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {user.mfaEnabled ? 'Activo' : 'Inactivo'}
          </span>
        </div>

        {!user.mfaEnabled && !mfaQr && (
          <button
            type="button"
            disabled={busyAction === 'enroll'}
            onClick={handleEnrollMfa}
            className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold py-2 text-xs transition"
          >
            {busyAction === 'enroll' ? 'Generando QR...' : 'Activar MFA (TOTP)'}
          </button>
        )}

        {mfaQr && (
          <form onSubmit={handleVerifyMfa} className="space-y-3 pt-1">
            <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <img
                src={mfaQr}
                alt="QR MFA Lidini"
                className="w-36 h-36 rounded-lg bg-white p-1 border border-slate-200"
              />
              {mfaSecret && (
                <code className="text-[11px] text-slate-700 break-all">{mfaSecret}</code>
              )}
            </div>
            <input
              type="text"
              inputMode="numeric"
              required
              value={mfaVerifyCode}
              onChange={(e) => setMfaVerifyCode(e.target.value)}
              placeholder="Código de 6 dígitos"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-center font-mono text-sm tracking-[0.25em]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setMfaQr(null);
                  setMfaSecret(null);
                }}
                className="flex-1 rounded-xl border border-slate-300 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busyAction === 'verify-mfa'}
                className="flex-1 rounded-xl bg-[#164e43] text-white py-2 text-xs font-semibold"
              >
                Confirmar código
              </button>
            </div>
          </form>
        )}

        {user.mfaEnabled && user.accountRole !== 'super_admin' && (
          <form onSubmit={handleDisableMfa} className="flex gap-2 pt-1">
            <input
              type="text"
              inputMode="numeric"
              required
              value={mfaDisableCode}
              onChange={(e) => setMfaDisableCode(e.target.value)}
              placeholder="Código TOTP para desactivar"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono"
            />
            <button
              type="submit"
              disabled={busyAction === 'disable-mfa'}
              className="rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 px-3 py-1.5 text-xs font-semibold"
            >
              Desactivar
            </button>
          </form>
        )}
      </section>

      {/* Aplicaciones conectadas */}
      <section className="rounded-xl border border-slate-200 p-4 space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
          Aplicaciones conectadas ({consents.length})
        </h2>
        {consents.length === 0 ? (
          <p className="text-xs text-slate-500">
            No hay aplicaciones de terceros autorizadas actualmente.
          </p>
        ) : (
          <ul className="space-y-2">
            {consents.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {c.clientName || c.clientId}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    Permisos: {c.scopes.join(', ')}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyAction === `consent:${c.clientId}`}
                  onClick={() => handleRevokeConsent(c.clientId)}
                  className="text-xs font-semibold text-rose-700 hover:underline shrink-0"
                >
                  Revocar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Sesiones activas */}
      <section className="rounded-xl border border-slate-200 p-4 space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
          Sesiones activas ({sessions.length})
        </h2>
        <ul className="space-y-2">
          {sessions.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {s.current ? 'Sesión actual' : 'Otra sesión'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {s.userAgent || 'Navegador web'} ·{' '}
                  {new Date(s.authTime).toLocaleDateString('es-PE')}
                </div>
              </div>
              {!s.current && (
                <button
                  type="button"
                  disabled={busyAction === `sess:${s.id}`}
                  onClick={() => handleRevokeSession(s.id)}
                  className="text-xs font-semibold text-rose-700 hover:underline shrink-0"
                >
                  Cerrar
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <button
        type="button"
        disabled={busyAction === 'signout'}
        onClick={handleSignOutAll}
        className="w-full rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold py-2.5 text-xs transition"
      >
        {busyAction === 'signout' ? 'Cerrando sesión...' : 'Cerrar sesión en Lidini Accounts'}
      </button>
    </div>
  );
};
