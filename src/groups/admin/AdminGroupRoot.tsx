import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { AdminShellSkeleton } from '../../components/Skeleton';
import {
  buildOidcLoginRedirectHref,
  getClientPlatformUrls,
} from '../../lib/hostGroup';
import { parseHostHeader } from '../../../lib/hostConfig';
import {
  adminPathFromTab,
  adminTabFromPath,
  getAdminPageTitle,
  type AdminTabId,
} from '../../routing/dashboardRoutes';
import { clearActiveSession } from '../../services/storeService';

const AdminPortalView = React.lazy(() =>
  import('../../views/admin/AdminPortalView').then((m) => ({ default: m.AdminPortalView }))
);

interface OidcSessionCheck {
  authenticated: boolean;
  reauthRequired?: boolean;
  user?: {
    id: string;
    email: string;
    fullName?: string;
    accountRole: string;
  } | null;
  mfaVerified?: boolean;
}

export const AdminGroupRoot: React.FC = () => {
  const [status, setStatus] = useState<'checking' | 'redirecting' | 'forbidden' | 'ready'>('checking');
  const [deniedEmail, setDeniedEmail] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTabId>(() => {
    if (typeof window === 'undefined') return 'resumen';
    return adminTabFromPath(window.location.pathname).tab;
  });

  const urls = getClientPlatformUrls();
  const isPreview =
    typeof window !== 'undefined' && parseHostHeader(window.location.host).isPreview;
  const appPanelHref = isPreview
    ? buildOidcLoginRedirectHref('app', '/dashboard/inicio', false)
    : urls.appUrl;

  const redirectToAdminOidc = useCallback((reauth = true) => {
    if (typeof window === 'undefined') return;
    const currentPath =
      window.location.pathname === '/' ? '/admin' : `${window.location.pathname}${window.location.search}`;
    const loginHref = buildOidcLoginRedirectHref('admin', currentPath, reauth);
    setStatus('redirecting');
    window.location.replace(loginHref);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/oidc/session', {
          credentials: 'include',
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => null)) as OidcSessionCheck | null;
        if (cancelled) return;
        if (!data?.authenticated || data.reauthRequired || !data.mfaVerified) {
          redirectToAdminOidc(Boolean(data?.reauthRequired));
          return;
        }
        if (data.user?.accountRole !== 'super_admin') {
          setDeniedEmail(data.user?.email || null);
          setStatus('forbidden');
          return;
        }
        const canonical = adminPathFromTab(adminTabFromPath(window.location.pathname).tab);
        if (window.location.pathname !== canonical) {
          window.history.replaceState(null, '', canonical);
        }
        document.title = getAdminPageTitle(adminTabFromPath(canonical).tab);
        setStatus('ready');
      } catch {
        if (!cancelled) {
          redirectToAdminOidc(true);
        }
      }
    })();

    const onPopState = () => {
      const parsed = adminTabFromPath(window.location.pathname);
      setActiveTab(parsed.tab);
      document.title = getAdminPageTitle(parsed.tab);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      cancelled = true;
      window.removeEventListener('popstate', onPopState);
    };
  }, [redirectToAdminOidc]);

  if (status === 'checking' || status === 'redirecting') {
    return (
      <div className="min-h-screen bg-[#f5f6f3] flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-3 shadow-sm">
          <div className="mx-auto w-8 h-8 rounded-full border-2 border-[#164e43] border-t-transparent animate-spin" />
          <div className="text-sm font-bold text-slate-900">Panel de administración</div>
          <p className="text-xs text-slate-600">
            {status === 'redirecting'
              ? 'Redirigiendo para verificar tu acceso...'
              : 'Verificando tu sesión...'}
          </p>
        </div>
      </div>
    );
  }

  if (status === 'forbidden') {
    return (
      <div className="min-h-screen bg-[#0f172a] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 text-center text-white space-y-4">
          <div className="text-xs font-bold uppercase tracking-widest text-rose-400">
            Acceso restringido
          </div>
          <h1 className="text-lg font-bold">No tienes permisos de administrador</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            La cuenta {deniedEmail ? <strong>{deniedEmail}</strong> : 'actual'} no tiene permisos
            para ingresar al panel de administración.
          </p>
          <div className="flex gap-2.5 pt-2">
            <a
              href={appPanelHref}
              className="flex-1 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold py-2.5"
            >
              Ir al panel principal
            </a>
            <button
              type="button"
              onClick={() => void clearActiveSession()}
              className="flex-1 rounded-xl border border-slate-600 hover:bg-slate-800 text-xs font-semibold py-2.5"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<AdminShellSkeleton />}>
      <AdminPortalView
        activeTab={activeTab}
        onTabChange={(nextTab) => {
          const canonical = adminPathFromTab(nextTab);
          setActiveTab(nextTab);
          if (window.location.pathname !== canonical) {
            window.history.pushState(null, '', canonical);
          }
          document.title = getAdminPageTitle(nextTab);
        }}
        onNavigateToCatalog={() => {
          window.location.assign(appPanelHref);
        }}
        onNavigateToLogin={() => {
          redirectToAdminOidc(true);
        }}
        onLogout={() => {
          void clearActiveSession();
        }}
      />
    </Suspense>
  );
};
