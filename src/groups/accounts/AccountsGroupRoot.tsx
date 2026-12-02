import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { AccountSettingsPage } from './AccountSettingsPage';
import { AccountsLayout, type AccountsLeftPanelMeta } from './AccountsLayout';
import { AuthorizePage } from './AuthorizePage';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { RegisterPage } from './RegisterPage';
import { ResetPasswordPage } from './ResetPasswordPage';
import { SignInPage } from './SignInPage';
import { VerifyEmailPage } from './VerifyEmailPage';

const CustomerOAuthAuthorizeView = React.lazy(() =>
  import('../../views/CustomerOAuthAuthorizeView').then((m) => ({
    default: m.CustomerOAuthAuthorizeView,
  }))
);

function normalizeAccPath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  return clean || '/';
}

const ROUTE_META: Record<string, AccountsLeftPanelMeta> = {
  '/signin': {
    headerLabel: 'Lidini Accounts',
    title: 'Inicia sesión',
    subtitle: 'Usa tu cuenta de Lidini',
  },
  '/register': {
    headerLabel: 'Lidini Accounts',
    title: 'Crea tu cuenta de Lidini',
    subtitle: 'Ingresa tus datos personales para continuar',
  },
  '/forgot-password': {
    headerLabel: 'Lidini Accounts',
    title: 'Recupera tu cuenta',
    subtitle: 'Ingresa tu correo para enviarte un enlace seguro',
  },
  '/reset-password': {
    headerLabel: 'Lidini Accounts',
    title: 'Cambia tu contraseña',
    subtitle: 'Elige una clave segura de al menos 8 caracteres',
  },
  '/verify-email': {
    headerLabel: 'Lidini Accounts',
    title: 'Verifica tu correo',
    subtitle: 'Confirma tu dirección para proteger tu cuenta',
  },
  '/authorize': {
    headerLabel: 'Acceder con Lidini',
    title: 'Elige una cuenta',
    subtitle: 'Autoriza el acceso a la aplicación solicitante',
  },
  '/oauth/authorize': {
    headerLabel: 'Acceder con Lidini',
    title: 'Elige una cuenta',
    subtitle: 'Conecta tu cuenta para continuar a la tienda',
  },
  '/consent': {
    headerLabel: 'Acceder con Lidini',
    title: 'Autorizar acceso',
    subtitle: 'Revisa los permisos solicitados antes de continuar',
  },
  '/settings': {
    headerLabel: 'Lidini Accounts',
    title: 'Tu cuenta de Lidini',
    subtitle: 'Seguridad, verificación en dos pasos y aplicaciones conectadas',
  },
};

export const AccountsGroupRoot: React.FC = () => {
  const [path, setPath] = useState<string>(() =>
    typeof window !== 'undefined' ? normalizeAccPath(window.location.pathname) : '/signin'
  );
  const [sessionUser, setSessionUser] = useState<{
    email: string;
    fullName?: string | null;
  } | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [dynamicLeftMeta, setDynamicLeftMeta] = useState<AccountsLeftPanelMeta | null>(null);
  const [fullScreenMode, setFullScreenMode] = useState(false);

  const refreshIdpSession = useCallback(async () => {
    try {
      const res = await fetch('/api/idp/session', {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (data?.authenticated && data?.user?.email) {
        setSessionUser({
          email: String(data.user.email),
          fullName: data.user.fullName ? String(data.user.fullName) : null,
        });
      } else {
        setSessionUser(null);
      }
    } catch {
      setSessionUser(null);
    } finally {
      setSessionLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshIdpSession();
    const onPopState = () => {
      setPath(normalizeAccPath(window.location.pathname));
      setDynamicLeftMeta(null);
      setFullScreenMode(false);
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
    setDynamicLeftMeta(null);
    setFullScreenMode(false);
    setPath(nextNorm);
  }, []);

  const effectivePath =
    path === '/' || path === '/auth/callback'
      ? sessionLoaded && sessionUser
        ? '/settings'
        : '/signin'
      : path;

  const baseMeta = ROUTE_META[effectivePath] || {
    headerLabel: 'Lidini Accounts',
    title: 'Página no encontrada',
    subtitle: 'Esta ruta no existe en accounts.lidini.com.',
  };

  const activeMeta = dynamicLeftMeta || baseMeta;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = `${activeMeta.title} · Lidini Accounts`;
    }
  }, [activeMeta.title]);

  const searchClientId =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('client_id') || '').trim()
      : '';
  const isStorefrontCustomerOAuth =
    effectivePath === '/oauth/authorize' ||
    (effectivePath === '/authorize' && searchClientId.startsWith('pk_live_'));

  let content: React.ReactNode;
  if (isStorefrontCustomerOAuth) {
    content = (
      <Suspense
        fallback={
          <div className="py-8 flex items-center gap-3 text-[14px] text-[#444746]">
            <div className="w-5 h-5 rounded-full border-2 border-[#0b57d0] border-t-transparent animate-spin shrink-0" />
            <span>Cargando...</span>
          </div>
        }
      >
        <CustomerOAuthAuthorizeView embedded onLeftMetaChange={setDynamicLeftMeta} />
      </Suspense>
    );
  } else {
    switch (effectivePath) {
      case '/signin':
        content = (
          <SignInPage
            activeSessionUser={sessionUser}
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
            onLeftMetaChange={setDynamicLeftMeta}
            onFullScreenModeChange={setFullScreenMode}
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
            onLeftMetaChange={setDynamicLeftMeta}
          />
        );
        break;
      default:
        content = (
          <div className="space-y-5">
            <p className="text-[14px] text-[#444746]">
              Verifica la dirección o vuelve al inicio de sesión de Lidini Accounts.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => navigate(sessionUser ? '/settings' : '/signin')}
                className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] text-white text-[14px] font-medium transition-colors cursor-pointer"
              >
                {sessionUser ? 'Ir a mi cuenta' : 'Ir a iniciar sesión'}
              </button>
            </div>
          </div>
        );
    }
  }

  if (fullScreenMode && (effectivePath === '/authorize' || effectivePath === '/consent')) {
    return <>{content}</>;
  }

  return (
    <AccountsLayout
      headerLabel={activeMeta.headerLabel}
      title={activeMeta.title}
      subtitle={activeMeta.subtitle}
      clientName={activeMeta.clientName}
      clientLogoUrl={activeMeta.clientLogoUrl}
      clientOrigin={activeMeta.clientOrigin}
      userEmail={sessionUser?.email || null}
      onNavigate={navigate}
    >
      {content}
    </AccountsLayout>
  );
};
