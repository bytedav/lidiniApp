import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../utils/supabase';

interface ResetPasswordPageProps {
  hasRecoverySession?: boolean;
  onNavigate?: (path: string) => void;
}

function extractRecoveryAccessToken(): string {
  if (typeof window === 'undefined') return '';
  const hash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hash);
  const queryParams = new URLSearchParams(window.location.search);
  return (
    hashParams.get('access_token') ||
    queryParams.get('access_token') ||
    queryParams.get('token') ||
    ''
  ).trim();
}

export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({
  hasRecoverySession = false,
  onNavigate,
}) => {
  const accessToken = useMemo(() => extractRecoveryAccessToken(), []);
  const [hasClientSession, setHasClientSession] = useState(hasRecoverySession);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (accessToken || hasRecoverySession) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active && data?.session) {
        setHasClientSession(true);
      }
    });
    return () => {
      active = false;
    };
  }, [accessToken, hasRecoverySession]);

  const canReset = Boolean(accessToken || hasRecoverySession || hasClientSession);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!canReset) {
      setError('Este enlace venció o ya no es válido. Solicita uno nuevo.');
      return;
    }
    if (newPassword.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setLoading(true);
    try {
      if (accessToken) {
        const res = await fetch('/api/idp/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken, newPassword }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          setError(data?.error || 'No se pudo actualizar la contraseña.');
          return;
        }
      } else {
        const { error: updateErr } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (updateErr) {
          setError('Este enlace venció o ya no es válido. Solicita uno nuevo.');
          return;
        }
        await supabase.auth.signOut().catch(() => {});
      }
      setDone(true);
    } catch {
      setError('No se pudo conectar. Inténtalo nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-6">
        <div className="rounded-[8px] bg-[#e6f4ea] px-4 py-3.5 text-[14px] leading-[1.5] text-[#137333]">
          Contraseña actualizada. Ya puedes iniciar sesión con tu nueva contraseña.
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
            Ir a iniciar sesión
          </a>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {!canReset && (
        <div className="rounded-[8px] bg-[#fef7e0] px-3.5 py-2.5 text-[13px] text-[#8a5300]">
          Abre este enlace directamente desde tu correo para cambiar tu contraseña.
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]"
        >
          {error}
        </div>
      )}

      <div>
        <label htmlFor="reset-pw" className="block text-[12px] font-medium text-[#444746] mb-1.5">
          Nueva contraseña
        </label>
        <input
          id="reset-pw"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Mínimo 8 caracteres"
          className="w-full h-[52px] rounded-[4px] border border-[#747775] bg-white px-3.5 text-[15px] text-[#1f1f1f] placeholder:text-[#5f6368] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none transition-colors"
        />
      </div>

      <div>
        <label htmlFor="reset-pw2" className="block text-[12px] font-medium text-[#444746] mb-1.5">
          Confirmar nueva contraseña
        </label>
        <input
          id="reset-pw2"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Repite tu nueva contraseña"
          className="w-full h-[52px] rounded-[4px] border border-[#747775] bg-white px-3.5 text-[15px] text-[#1f1f1f] placeholder:text-[#5f6368] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none transition-colors"
        />
      </div>

      <div className="flex items-center justify-end pt-2">
        <button
          type="submit"
          disabled={loading || !canReset}
          className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Guardando...' : 'Guardar contraseña'}
        </button>
      </div>
    </form>
  );
};
