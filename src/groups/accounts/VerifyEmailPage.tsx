import React, { useEffect, useState } from 'react';

interface VerifyEmailPageProps {
  onNavigate?: (path: string) => void;
}

export const VerifyEmailPage: React.FC<VerifyEmailPageProps> = ({ onNavigate }) => {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tokenHash = (params.get('token_hash') || '').trim();
    const rawType = (params.get('type') || 'signup').trim();
    const qEmail = (params.get('email') || '').trim();
    const qCode = (params.get('token') || '').trim();
    if (qEmail) setEmail(qEmail);
    if (!tokenHash && !(qEmail && qCode)) return;

    let cancelled = false;
    setLoading(true);
    fetch('/api/idp/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        tokenHash
          ? { tokenHash, type: rawType }
          : { email: qEmail, token: qCode, type: rawType }
      ),
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (cancelled) return;
        if (ok && d?.success) {
          setVerifiedEmail(d.email || qEmail || 'tu correo');
        } else {
          setError(d?.error || 'El enlace de verificación no es válido o expiró.');
        }
      })
      .catch(() => {
        if (!cancelled) setError('Error de red al verificar el correo.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/idp/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          token: code.trim(),
          type: 'signup',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Código de verificación inválido.');
        return;
      }
      setVerifiedEmail(data.email || email.trim());
    } catch {
      setError('No se pudo verificar el código.');
    } finally {
      setLoading(false);
    }
  };

  if (verifiedEmail) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto w-11 h-11 rounded-2xl bg-emerald-50 text-[#164e43] flex items-center justify-center font-bold">
          ✓
        </div>
        <h2 className="text-base font-bold text-slate-900">Correo verificado</h2>
        <p className="text-xs text-slate-600">
          La dirección <strong>{verifiedEmail}</strong> quedó confirmada correctamente.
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
          Continuar a iniciar sesión
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleManualSubmit} className="space-y-4">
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
          Correo electrónico
        </label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@negocio.com"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#164e43]"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          Código de verificación
        </label>
        <input
          type="text"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Ingresa el código recibido"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#164e43]"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition"
      >
        {loading ? 'Verificando...' : 'Verificar correo'}
      </button>
    </form>
  );
};
