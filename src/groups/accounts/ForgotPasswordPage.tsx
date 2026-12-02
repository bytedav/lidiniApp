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
      <div className="space-y-6">
        <div className="rounded-[8px] bg-[#e6f4ea] px-4 py-3.5 text-[14px] leading-[1.5] text-[#137333]">
          {sentMessage}
        </div>
        <div className="flex justify-end">
          <a
            href="/signin"
            onClick={(e) => {
              if (onNavigate) {
                e.preventDefault();
                onNavigate('/signin');
              }
            }}
            className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] text-white text-[14px] font-medium inline-flex items-center justify-center transition-colors whitespace-nowrap"
          >
            Volver a iniciar sesión
          </a>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]"
        >
          {error}
        </div>
      )}

      <div>
        <label htmlFor="forgot-email" className="block text-[12px] font-medium text-[#444746] mb-1.5">
          Correo electrónico registrado
        </label>
        <input
          id="forgot-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@negocio.com"
          className="w-full h-[52px] rounded-[4px] border border-[#747775] bg-white px-3.5 text-[15px] text-[#1f1f1f] placeholder:text-[#5f6368] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none transition-colors"
        />
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <a
          href="/signin"
          onClick={(e) => {
            if (onNavigate) {
              e.preventDefault();
              onNavigate('/signin');
            }
          }}
          className="h-10 px-3 -ml-3 rounded-full text-[#0b57d0] hover:bg-[#0b57d0]/[0.06] text-[14px] font-medium inline-flex items-center transition-colors whitespace-nowrap"
        >
          Volver a iniciar sesión
        </a>
        <button
          type="submit"
          disabled={loading}
          className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Enviando...' : 'Enviar enlace'}
        </button>
      </div>
    </form>
  );
};
