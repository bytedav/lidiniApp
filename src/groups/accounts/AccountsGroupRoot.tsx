import React, { Suspense, useCallback, useEffect, useState } from 'react';
import {
  isAuthRedirect,
  processAuthRedirect,
  type AuthRedirectOutcome,
} from '../../services/authRedirect';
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
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (clean === '/login') return '/signin';
  if (clean === '/signup') return '/register';
  return clean;
}

const ROUTE_META: Record<string, AccountsLeftPanelMeta> = {
  '/signin': {
    headerLabel: 'Lidini',
    title: 'Inicia sesión',
    subtitle: 'Ingresa a tu cuenta',
  },
  '/register': {
    headerLabel: 'Lidini',
    title: 'Crea tu cuenta',
    subtitle: 'Ingresa tus datos para continuar',
  },
  '/forgot-password': {
    headerLabel: 'Lidini',
    title: 'Recupera tu cuenta',
    subtitle: 'Ingresa tu correo para enviarte un enlace seguro',
  },
  '/reset-password': {
    headerLabel: 'Lidini',
    title: 'Cambia tu contraseña',
    subtitle: 'Elige una contraseña de al menos 8 caracteres',
  },
  '/verify-email': {
    headerLabel: 'Lidini',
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
    headerLabel: 'Lidini',
    title: 'Tu cuenta',
    subtitle: 'Seguridad y aplicaciones conectadas',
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

  const initialNormPath =
    typeof window !== 'undefined' ? normalizeAccPath(window.location.pathname) : '/signin';
  const initialHasAuthRedirect =
    typeof window !== 'undefined' &&
    isAuthRedirect() &&
    (initialNormPath.startsWith('/auth/') ||
      initialNormPath === '/' ||
      initialNormPath === '/authorize' ||
      initialNormPath === '/consent');
  const [authRedirectBusy, setAuthRedirectBusy] = useState<boolean>(initialHasAuthRedirect);
  const [authRedirectOutcome, setAuthRedirectOutcome] = useState<AuthRedirectOutcome | null>(null);
  const [sessionSyncVersion, setSessionSyncVersion] = useState(0);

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
    if (!initialHasAuthRedirect) {
      void refreshIdpSession();
      return;
    }
    let active = true;
    void processAuthRedirect()
      .then(async (outcome) => {
        if (!active) return;
        if (outcome?.hasSession && outcome.accessToken) {
          await fetch('/api/idp/session/exchange-supabase', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accessToken: outcome.accessToken }),
          }).catch(() => {});
        }
        if (!active) return;
        setAuthRedirectOutcome(outcome);
        setAuthRedirectBusy(false);
        setSessionSyncVersion((v) => v + 1);
        await refreshIdpSession();
      })
      .catch(() => {
        if (!active) return;
        setAuthRedirectBusy(false);
        void refreshIdpSession();
      });
    return () => {
      active = false;
    };
  }, [initialHasAuthRedirect, refreshIdpSession]);

  useEffect(() => {
    const onPopState = () => {
      setPath(normalizeAccPath(window.location.pathname));
      setDynamicLeftMeta(null);
      setFullScreenMode(false);
      setAuthRedirectOutcome(null);
      setAuthRedirectBusy(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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
    setAuthRedirectOutcome(null);
    setAuthRedirectBusy(false);
    setPath(nextNorm);
  }, []);

  const showingAuthRedirect =
    (authRedirectBusy || authRedirectOutcome !== null) &&
    (path.startsWith('/auth/') || path === '/');

  const effectivePath =
    path === '/' || path === '/auth/callback'
      ? sessionLoaded && sessionUser
        ? '/settings'
        : '/signin'
      : path;

  const baseMeta: AccountsLeftPanelMeta = showingAuthRedirect
    ? authRedirectBusy
      ? {
          headerLabel: 'Lidini',
          title: 'Verificando enlace',
          subtitle: 'Un momento por favor...',
        }
      : authRedirectOutcome && !authRedirectOutcome.ok
        ? {
            headerLabel: 'Lidini',
            title: 'Enlace no válido',
            subtitle: 'Los enlaces vencen rápido y solo se pueden usar una vez.',
          }
        : authRedirectOutcome?.needsPassword
          ? ROUTE_META['/reset-password']
          : {
              headerLabel: 'Lidini',
              title: authRedirectOutcome?.flow === 'email_change' ? 'Correo actualizado' : '¡Correo confirmado!',
              subtitle: 'Tu cuenta está lista para continuar.',
            }
    : ROUTE_META[effectivePath] || {
        headerLabel: 'Lidini',
        title: 'Página no encontrada',
        subtitle: 'La página que buscas no existe o fue movida.',
      };

  const activeMeta = dynamicLeftMeta || baseMeta;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = `${activeMeta.title} · Lidini`;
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
  if (showingAuthRedirect) {
    if (authRedirectBusy) {
      content = (
        <div className="py-8 flex items-center gap-3 text-[14px] text-[#444746]">
          <div className="w-5 h-5 rounded-full border-2 border-[#0b57d0] border-t-transparent animate-spin shrink-0" />
          <span>Verificando tu enlace...</span>
        </div>
      );
    } else if (authRedirectOutcome && !authRedirectOutcome.ok) {
      content = (
        <div className="space-y-5">
          <div
            role="alert"
            className="rounded-[8px] bg-[#fce8e6] px-4 py-3 text-[14px] leading-[1.5] text-[#b3261e]"
          >
            {authRedirectOutcome.message || 'Este enlace venció o ya no es válido. Solicita uno nuevo.'}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => navigate('/signin')}
              className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] text-white text-[14px] font-medium transition-colors cursor-pointer"
            >
              Volver a iniciar sesión
            </button>
          </div>
        </div>
      );
    } else if (authRedirectOutcome?.needsPassword) {
      content = (
        <ResetPasswordPage
          hasRecoverySession={authRedirectOutcome.hasSession}
          onNavigate={navigate}
        />
      );
    } else {
      content = (
        <div className="space-y-6">
          <div className="rounded-[8px] bg-[#e6f4ea] px-4 py-3.5 text-[14px] leading-[1.5] text-[#137333]">
            {authRedirectOutcome?.message || 'Tu correo quedó confirmado correctamente.'}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => navigate('/signin')}
              className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] text-white text-[14px] font-medium transition-colors cursor-pointer"
            >
              Continuar
            </button>
          </div>
        </div>
      );
    }
  } else if (isStorefrontCustomerOAuth) {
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
            deferLoad={authRedirectBusy}
            sessionSyncVersion={sessionSyncVersion}
            externalError={
              authRedirectOutcome && !authRedirectOutcome.ok ? authRedirectOutcome.message : null
            }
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
              Verifica la dirección o vuelve al inicio de sesión.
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

  if (!showingAuthRedirect && fullScreenMode && (effectivePath === '/authorize' || effectivePath === '/consent')) {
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

