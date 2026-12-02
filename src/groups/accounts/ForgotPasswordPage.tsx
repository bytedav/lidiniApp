import React, { useState } from 'react';

interface ForgotPasswordPageProps {
  onNavigate?: (path: string) => void;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({ onNavigate }) => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/idp/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'No se pudo procesar la solicitud.');
        return;
      }
      setSentMessage(
        data.message ||
          'Si el correo está registrado, enviaremos instrucciones para restablecer tu contraseña.'
      );
    } catch {
      setError('Error de conexión al solicitar el restablecimiento.');
    } finally {
      setLoading(false);
    }
  };

  if (sentMessage) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto w-11 h-11 rounded-2xl bg-emerald-50 text-[#164e43] flex items-center justify-center font-bold">
          ✓
        </div>
        <p className="text-sm text-slate-700 leading-relaxed">{sentMessage}</p>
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
          Volver a iniciar sesión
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
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          Correo electrónico registrado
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

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition"
      >
        {loading ? 'Enviando...' : 'Enviar enlace de recuperación'}
      </button>

      <div className="text-center">
        <a
          href="/signin"
          onClick={(e) => {
            if (onNavigate) {
              e.preventDefault();
              onNavigate('/signin');
            }
          }}
          className="text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          Volver a iniciar sesión
        </a>
      </div>
    </form>
  );
};
