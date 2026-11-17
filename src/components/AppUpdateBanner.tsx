import React, { useEffect, useRef, useState } from 'react';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';

const SESSION_APPLIED_KEY = 'lidini_applied_build_id';
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

function isUserActivelyEditing(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

async function applyLatestBuildAndReload(targetBuildId: string) {
  try {
    sessionStorage.setItem(SESSION_APPLIED_KEY, targetBuildId);
  } catch {}

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      await reg?.update().catch(() => {});
    }
  } catch {}

  window.location.reload();
}

export const AppUpdateBanner: React.FC = () => {
  const { hasUnsavedChanges } = useUnsavedChanges();
  const [updateState, setUpdateState] = useState<'idle' | 'applying' | 'prompt'>('idle');
  const [dismissed, setDismissed] = useState(false);
  const pendingBuildIdRef = useRef<string>('');
  const checkingRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const triggerUpdate = (nextBuildId: string) => {
      if (!nextBuildId) return;
      try {
        if (sessionStorage.getItem(SESSION_APPLIED_KEY) === nextBuildId) {
          return;
        }
      } catch {}

      pendingBuildIdRef.current = nextBuildId;

      // Si hay cambios sin guardar o el usuario está escribiendo, mostrar aviso sin perder datos
      if (hasUnsavedChanges() || isUserActivelyEditing()) {
        setDismissed(false);
        setUpdateState('prompt');
        return;
      }

      setUpdateState('applying');
      window.setTimeout(() => {
        void applyLatestBuildAndReload(nextBuildId);
      }, 900);
    };

    const checkVersion = async () => {
      if (checkingRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      checkingRef.current = true;
      try {
        const res = await fetch(`/api/app-version?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (!data?.buildId) return;

        // Solo auto-recargar entre builds de producción distintos
        if (
          import.meta.env.PROD &&
          CURRENT_BUILD_ID !== 'dev' &&
          data.env === 'production' &&
          data.buildId !== CURRENT_BUILD_ID
        ) {
          triggerUpdate(String(data.buildId));
        }
      } catch {
        // Silencioso si no hay red
      } finally {
        checkingRef.current = false;
      }
    };

    const onSwUpdateEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ buildId?: string }>)?.detail;
      const targetId = detail?.buildId || `sw-${Date.now().toString(36)}`;
      if (import.meta.env.PROD) {
        triggerUpdate(targetId);
      }
    };

    window.addEventListener('lidini:update-ready', onSwUpdateEvent);

    let initialTimer: number | undefined;
    let pollTimer: number | undefined;

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkVersion();
      }
    };

    if (import.meta.env.PROD) {
      initialTimer = window.setTimeout(() => {
        void checkVersion();
      }, 3000);

      pollTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void checkVersion();
        }
      }, 45_000);

      window.addEventListener('focus', onFocusOrVisible);
      window.addEventListener('online', onFocusOrVisible);
      document.addEventListener('visibilitychange', onFocusOrVisible);
    }

    return () => {
      window.removeEventListener('lidini:update-ready', onSwUpdateEvent);
      window.clearTimeout(initialTimer);
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', onFocusOrVisible);
      window.removeEventListener('online', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [hasUnsavedChanges]);

  if (updateState === 'idle' || (updateState === 'prompt' && dismissed)) {
    return null;
  }

  if (updateState === 'applying') {
    return (
      <div
        role="status"
        className="fixed bottom-22 md:bottom-4 right-3 md:right-4 z-[10040] max-w-[calc(100vw-1.5rem)] flex items-center gap-2.5 rounded-xl bg-[#1b4d3e] text-white px-4 py-2.5 text-xs font-semibold shadow-xl border border-emerald-700"
      >
        <span className="h-3.5 w-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin shrink-0" />
        <span>Actualizando a la última versión...</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="fixed bottom-22 md:bottom-4 left-3 right-3 sm:left-auto sm:right-4 z-[10040] max-w-[calc(100vw-1.5rem)] sm:max-w-sm rounded-xl bg-white text-slate-900 px-4 py-3 text-xs shadow-2xl border border-emerald-200 flex items-center gap-3"
    >
      <div className="flex-1 min-w-0">
        <p className="font-bold text-slate-900">Nueva mejora disponible</p>
        <p className="text-slate-600 mt-0.5 leading-snug">
          Actualiza cuando guardes tus cambios para recibir las últimas funciones.
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => void applyLatestBuildAndReload(pendingBuildIdRef.current || `manual-${Date.now()}`)}
          className="px-3 py-1.5 rounded-lg bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold cursor-pointer transition-colors"
        >
          Actualizar
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Cerrar aviso de actualización"
          className="px-2 py-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          ✕
        </button>
      </div>
    </div>
  );
};
