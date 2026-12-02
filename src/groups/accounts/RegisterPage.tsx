import React, { useState } from 'react';

interface RegisterPageProps {
  onRegistered?: () => void;
  onNavigate?: (path: string) => void;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({ onRegistered, onNavigate }) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      const redirectTo =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('redirect_to') || undefined
          : undefined;
      const res = await fetch('/api/idp/register', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          redirect_to: redirectTo,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'No se pudo completar el registro.');
        return;
      }
      if (data.needsEmailConfirmation) {
        setNeedsEmailConfirm(true);
        return;
      }
      onRegistered?.();
      if (data.redirectTo && String(data.redirectTo).startsWith('http')) {
        window.location.assign(data.redirectTo);
        return;
      }
      if (onNavigate) {
        onNavigate('/settings');
      } else {
        window.location.assign('/settings');
      }
    } catch {
      setError('No se pudo conectar con Lidini Accounts.');
    } finally {
      setLoading(false);
    }
  };

  if (needsEmailConfirm) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-50 text-[#164e43] flex items-center justify-center text-xl font-bold">
          ✉
        </div>
        <h2 className="text-base font-bold text-slate-900">Confirma tu correo electrónico</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Enviamos un enlace de verificación a <strong>{email}</strong>. Ábrelo para activar tu
          identidad en Lidini.
        </p>
        <a
          href="/signin"
          onClick={(e) => {
            if (onNavigate) {
              e.preventDefault();
              onNavigate('/signin');
            }
          }}
          className="inline-block w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white font-semibold py-2.5 text-sm transition"
        >
          Ir a iniciar sesión
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nombre completo</label>
        <input
          type="text"
          required
          minLength={2}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="María Paredes"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#164e43]"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          Correo electrónico
        </label>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@negocio.com"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#164e43]"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Contraseña</label>
        <input
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mínimo 8 caracteres"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#164e43]"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          Confirmar contraseña
        </label>
        <input
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Repite tu contraseña"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#164e43]"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition"
      >
        {loading ? 'Creando cuenta...' : 'Crear cuenta en Lidini'}
      </button>

      <p className="text-center text-xs text-slate-600">
        ¿Ya tienes una cuenta?{' '}
        <a
          href="/signin"
          onClick={(e) => {
            if (onNavigate) {
              e.preventDefault();
              onNavigate('/signin');
            }
          }}
          className="font-semibold text-[#164e43] hover:underline"
        >
          Inicia sesión
        </a>
      </p>
    </form>
  );
};
