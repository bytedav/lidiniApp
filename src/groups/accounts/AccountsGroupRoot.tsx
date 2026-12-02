import React, { useCallback, useEffect, useState } from 'react';
import { AccountSettingsPage } from './AccountSettingsPage';
import { AccountsLayout } from './AccountsLayout';
import { AuthorizePage } from './AuthorizePage';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { RegisterPage } from './RegisterPage';
import { ResetPasswordPage } from './ResetPasswordPage';
import { SignInPage } from './SignInPage';
import { VerifyEmailPage } from './VerifyEmailPage';

function normalizeAccPath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  return clean || '/';
}

const ROUTE_META: Record<string, { title: string; subtitle: string }> = {
  '/signin': {
    title: 'Inicia sesión en Lidini',
    subtitle: 'Accede con tu identidad única a todos los servicios y tiendas conectadas.',
  },
  '/register': {
    title: 'Crea tu cuenta Lidini',
    subtitle: 'Una sola cuenta verificada para administrar tus tiendas y aplicaciones.',
  },
  '/forgot-password': {
    title: 'Recuperar contraseña',
    subtitle: 'Te enviaremos un enlace seguro a tu correo para restablecer tu acceso.',
  },
  '/reset-password': {
    title: 'Nueva contraseña',
    subtitle: 'Elige una contraseña segura de al menos 8 caracteres.',
  },
  '/verify-email': {
    title: 'Verificar correo electrónico',
    subtitle: 'Confirma tu dirección para completar la seguridad de tu cuenta.',
  },
  '/authorize': {
    title: 'Autorizar acceso',
    subtitle: 'Controla exactamente qué aplicación y permisos estás aprobando.',
  },
  '/consent': {
    title: 'Permisos de aplicación',
    subtitle: 'Revisa los permisos solicitados antes de continuar.',
  },
  '/settings': {
    title: 'Cuenta y seguridad',
    subtitle: 'Administra tu verificación MFA (TOTP), sesiones activas y apps conectadas.',
  },
};

export const AccountsGroupRoot: React.FC = () => {
  const [path, setPath] = useState<string>(() =>
    typeof window !== 'undefined' ? normalizeAccPath(window.location.pathname) : '/signin'
  );
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);

  const refreshIdpSession = useCallback(async () => {
    try {
      const res = await fetch('/api/idp/session', {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      setSessionEmail(data?.authenticated && data?.user?.email ? String(data.user.email) : null);
    } catch {
      setSessionEmail(null);
    } finally {
      setSessionLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshIdpSession();
    const onPopState = () => {
      setPath(normalizeAccPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [refreshIdpSession]);

  const navigate = useCallback((targetPath: string) => {
    if (typeof window === 'undefined') return;
    if (targetPath.startsWith('http')) {
      window.location.assign(targetPath);
      return;
    }
    const url = new URL(targetPath, window.location.origin);
    const nextNorm = normalizeAccPath(url.pathname);
    window.history.pushState(null, '', `${url.pathname}${url.search}`);
    setPath(nextNorm);
  }, []);

  const effectivePath =
    path === '/' || path === '/auth/callback'
      ? sessionLoaded && sessionEmail
        ? '/settings'
        : '/signin'
      : path;

  const meta = ROUTE_META[effectivePath] || {
    title: 'Página no encontrada',
    subtitle: 'Esta ruta no existe en accounts.lidini.com.',
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = `${meta.title} · Lidini Accounts`;
    }
  }, [meta.title]);

  let content: React.ReactNode;
  switch (effectivePath) {
    case '/signin':
      content = (
        <SignInPage
          onSignedIn={() => {
            void refreshIdpSession();
          }}
          onNavigate={navigate}
        />
      );
      break;
    case '/register':
      content = (
        <RegisterPage
          onRegistered={() => {
            void refreshIdpSession();
          }}
          onNavigate={navigate}
        />
      );
      break;
    case '/forgot-password':
      content = <ForgotPasswordPage onNavigate={navigate} />;
      break;
    case '/reset-password':
      content = <ResetPasswordPage onNavigate={navigate} />;
      break;
    case '/verify-email':
      content = <VerifyEmailPage onNavigate={navigate} />;
      break;
    case '/authorize':
    case '/consent':
      content = (
        <AuthorizePage
          onNavigate={navigate}
          onSessionChanged={() => {
            void refreshIdpSession();
          }}
        />
      );
      break;
    case '/settings':
      content = (
        <AccountSettingsPage
          onNavigate={navigate}
          onSessionChanged={() => {
            void refreshIdpSession();
          }}
        />
      );
      break;
    default:
      content = (
        <div className="space-y-4 text-center">
          <p className="text-xs text-slate-600">
            Verifica la dirección o vuelve al inicio de sesión de Lidini Accounts.
          </p>
          <button
            type="button"
            onClick={() => navigate(sessionEmail ? '/settings' : '/signin')}
            className="w-full rounded-xl bg-[#164e43] text-white font-semibold py-2.5 text-sm"
          >
            {sessionEmail ? 'Ir a mi cuenta' : 'Ir a iniciar sesión'}
          </button>
        </div>
      );
  }

  return (
    <AccountsLayout
      title={meta.title}
      subtitle={meta.subtitle}
      userEmail={sessionEmail}
      onNavigate={navigate}
    >
      {content}
    </AccountsLayout>
  );
};
