import React, { useEffect, useRef, useState } from 'react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Spinner } from './ui/spinner';

const SESSION_DISMISSED_KEY = 'lidini_dismissed_build_id';
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

async function applyLatestBuildAndReload() {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            navigator.serviceWorker.removeEventListener('controllerchange', finish);
            resolve();
          };
          navigator.serviceWorker.addEventListener('controllerchange', finish);
          reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
          window.setTimeout(finish, 1500);
        });
      }
      await reg?.update().catch(() => {});
    }
  } catch {}

  window.location.reload();
}

export const AppUpdateBanner: React.FC = () => {
  const [updateState, setUpdateState] = useState<'idle' | 'applying' | 'prompt'>('idle');
  const [dismissed, setDismissed] = useState(false);
  const pendingBuildIdRef = useRef<string>('');
  const checkingRef = useRef(false);
  const lastCheckedAtRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const notifyUpdateAvailable = (nextBuildId: string) => {
      if (!nextBuildId) return;
      try {
        if (sessionStorage.getItem(SESSION_DISMISSED_KEY) === nextBuildId) {
          return;
        }
      } catch {}

      pendingBuildIdRef.current = nextBuildId;
      setDismissed(false);
      setUpdateState((prev) => (prev === 'applying' ? prev : 'prompt'));
    };

    const checkVersion = async (force = false) => {
      if (checkingRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (!force && now - lastCheckedAtRef.current < 60_000) return;
      lastCheckedAtRef.current = now;
      checkingRef.current = true;
      try {
        const res = await fetch(`/api/app-version?t=${now}`, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (!data?.buildId) return;

        if (
          import.meta.env.PROD &&
          CURRENT_BUILD_ID !== 'dev' &&
          data.env === 'production' &&
          data.buildId !== CURRENT_BUILD_ID
        ) {
          notifyUpdateAvailable(String(data.buildId));
        }
      } catch {
        // Silencioso si no hay red
      } finally {
        checkingRef.current = false;
      }
    };

    const onSwUpdateEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ buildId?: string }>)?.detail;
      const targetId = detail?.buildId || 'sw-pending';
      if (import.meta.env.PROD) {
        notifyUpdateAvailable(targetId);
      }
    };

    window.addEventListener('lidini:update-ready', onSwUpdateEvent);

    let initialTimer: number | undefined;
    let pollTimer: number | undefined;

    const onVisibleOrOnline = () => {
      if (document.visibilityState === 'visible') {
        void checkVersion(false);
      }
    };

    if (import.meta.env.PROD) {
      initialTimer = window.setTimeout(() => {
        void checkVersion(true);
      }, 10_000);

      pollTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void checkVersion(false);
        }
      }, 300_000);

      window.addEventListener('online', onVisibleOrOnline);
      document.addEventListener('visibilitychange', onVisibleOrOnline);
    }

    return () => {
      window.removeEventListener('lidini:update-ready', onSwUpdateEvent);
      window.clearTimeout(initialTimer);
      window.clearInterval(pollTimer);
      window.removeEventListener('online', onVisibleOrOnline);
      document.removeEventListener('visibilitychange', onVisibleOrOnline);
    };
  }, []);

  if (updateState === 'idle' || (updateState === 'prompt' && dismissed)) {
    return null;
  }

  if (updateState === 'applying') {
    return (
      <div
        role="status"
        className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-4 right-3 md:right-4 z-[10040] max-w-[calc(100vw-1.5rem)] flex items-center gap-2.5 rounded-xl bg-[#1b4d3e] text-white px-4 py-2.5 text-xs font-semibold shadow-xl border border-emerald-700"
      >
        <Spinner className="size-3.5 text-white shrink-0" />
        <span>Actualizando a la última versión...</span>
      </div>
    );
  }

  return (
    <Card
      role="status"
      className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-4 left-3 right-3 sm:left-auto sm:right-4 z-[10040] max-w-[calc(100vw-1.5rem)] sm:max-w-sm rounded-xl bg-white text-slate-900 px-4 py-3 text-xs shadow-2xl border-emerald-200 flex flex-row items-center gap-3"
    >
      <div className="flex-1 min-w-0">
        <p className="font-bold text-slate-900">Nueva mejora disponible</p>
        <p className="text-slate-600 mt-0.5 leading-snug">
          Actualiza cuando estés listo para recibir las últimas funciones.
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <Button
          type="button"
          size="xs"
          onClick={() => {
            setUpdateState('applying');
            void applyLatestBuildAndReload();
          }}
          className="relative px-3 py-2 md:py-1.5 h-auto min-h-9 md:min-h-7 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold after:content-[''] after:absolute after:-inset-y-1 after:-inset-x-0.5 md:after:hidden"
        >
          Actualizar
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => {
            try {
              if (pendingBuildIdRef.current) {
                sessionStorage.setItem(SESSION_DISMISSED_KEY, pendingBuildIdRef.current);
              }
            } catch {}
            setDismissed(true);
          }}
          aria-label="Cerrar aviso de actualización"
          className="relative size-9 md:size-7 text-slate-400 hover:text-slate-600 after:content-[''] after:absolute after:-inset-1 md:after:hidden"
        >
          ✕
        </Button>
      </div>
    </Card>
  );
};

