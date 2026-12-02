import React, { useState } from 'react';
import { buildOidcLoginRedirectHref, getClientPlatformUrls } from '../../lib/hostGroup';
import { parseHostHeader } from '../../../lib/hostConfig';

interface RegisterPageProps {
  onRegistered?: () => void;
  onNavigate?: (path: string) => void;
}

const INPUT_CLASS =
  'w-full h-11 rounded-[6px] border border-[#747775] bg-white px-3.5 text-[14px] text-[#1f1f1f] placeholder:text-[#5f6368] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none transition-colors';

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
      if (data.redirectTo && typeof data.redirectTo === 'string') {
        if (data.redirectTo.startsWith('http')) {
          window.location.assign(data.redirectTo);
          return;
        }
        if (data.redirectTo.startsWith('/') && !data.redirectTo.startsWith('//')) {
          if (onNavigate && !data.redirectTo.startsWith('/api/')) {
            onNavigate(data.redirectTo);
          } else {
            window.location.assign(data.redirectTo);
          }
          return;
        }
      }
      if (redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')) {
        if (onNavigate && !redirectTo.startsWith('/api/')) {
          onNavigate(redirectTo);
        } else {
          window.location.assign(redirectTo);
        }
        return;
      }
      const urls = getClientPlatformUrls();
      const isPreview =
        typeof window !== 'undefined' && parseHostHeader(window.location.host).isPreview;
      window.location.assign(
        isPreview ? buildOidcLoginRedirectHref('app', '/dashboard/inicio', false) : urls.appUrl
      );
    } catch {
      setError('No se pudo conectar. Inténtalo nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  if (needsEmailConfirm) {
    return (
      <div className="space-y-6">
        <div className="rounded-[8px] bg-[#e6f4ea] px-4 py-3.5 text-[14px] leading-[1.5] text-[#137333]">
          Enviamos un enlace de verificación a <strong>{email}</strong>. Ábrelo para activar tu cuenta de Lidini.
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
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {error && (
        <div
          role="alert"
          className="rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]"
        >
          {error}
        </div>
      )}

      <div>
        <label htmlFor="reg-fullname" className="block text-[12px] font-medium text-[#444746] mb-1.5">
          Nombre completo
        </label>
        <input
          id="reg-fullname"
          type="text"
          required
          minLength={2}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="María Paredes"
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label htmlFor="reg-email" className="block text-[12px] font-medium text-[#444746] mb-1.5">
          Correo electrónico
        </label>
        <input
          id="reg-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@negocio.com"
          className={INPUT_CLASS}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="reg-pw" className="block text-[12px] font-medium text-[#444746] mb-1.5">
            Contraseña
          </label>
          <input
            id="reg-pw"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="reg-pw2" className="block text-[12px] font-medium text-[#444746] mb-1.5">
            Confirmar contraseña
          </label>
          <input
            id="reg-pw2"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repite la contraseña"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-3">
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
          Ya tengo cuenta
        </a>
        <button
          type="submit"
          disabled={loading}
          className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Creando cuenta...' : 'Siguiente'}
        </button>
      </div>
    </form>
  );
};
