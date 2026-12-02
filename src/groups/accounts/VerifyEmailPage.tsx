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
        if (!cancelled) setError('No se pudo conectar. Inténtalo nuevamente.');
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
      <div className="space-y-6">
        <div className="rounded-[8px] bg-[#e6f4ea] px-4 py-3.5 text-[14px] leading-[1.5] text-[#137333]">
          La dirección <strong>{verifiedEmail}</strong> quedó verificada correctamente.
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
            Continuar
          </a>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleManualSubmit} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]"
        >
          {error}
        </div>
      )}

      <div>
        <label htmlFor="verify-email" className="block text-[12px] font-medium text-[#444746] mb-1.5">
          Correo electrónico
        </label>
        <input
          id="verify-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@negocio.com"
          className="w-full h-11 rounded-[6px] border border-[#747775] bg-white px-3.5 text-[14px] text-[#1f1f1f] placeholder:text-[#5f6368] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none transition-colors"
        />
      </div>

      <div>
        <label htmlFor="verify-code" className="block text-[12px] font-medium text-[#444746] mb-1.5">
          Código de verificación
        </label>
        <input
          id="verify-code"
          type="text"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Ingresa el código recibido"
          className="w-full h-11 rounded-[6px] border border-[#747775] bg-white px-3.5 text-[14px] font-mono tabular-nums text-[#1f1f1f] placeholder:text-[#5f6368] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none transition-colors"
        />
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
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
          Volver
        </a>
        <button
          type="submit"
          disabled={loading}
          className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Verificando...' : 'Verificar'}
        </button>
      </div>
    </form>
  );
};
