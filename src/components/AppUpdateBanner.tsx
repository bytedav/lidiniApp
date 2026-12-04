import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Spinner } from './ui/spinner';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';

const SESSION_DISMISSED_VISIT_KEY = 'lidini_update_banner_dismissed_visit';
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';
const AUTO_HIDE_TIMEOUT_MS = 15_000;

function isEditingFormOrModalActive(): boolean {
  if (typeof document === 'undefined') return false;
  if (
    document.querySelector(
      '[data-product-drawer="true"], [role="dialog"], [role="alertdialog"], [data-slot="dialog-content"], [data-slot="sheet-content"]'
    )
  ) {
    return true;
  }
  const active = document.activeElement as HTMLElement | null;
  if (active) {
    const tag = active.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
      if (active.closest('form') || !active.closest('[data-update-banner="true"]')) {
        return true;
      }
    }
  }
  return false;
}

function isDismissedForThisVisit(): boolean {
  try {
    return sessionStorage.getItem(SESSION_DISMISSED_VISIT_KEY) === '1';
  } catch {
    return false;
  }
}

function markDismissedForThisVisit(): void {
  try {
    sessionStorage.setItem(SESSION_DISMISSED_VISIT_KEY, '1');
  } catch {}
}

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
  const { requestLeave, isAnyFormDirty } = useUnsavedChanges();
  const [updateState, setUpdateState] = useState<'idle' | 'applying' | 'prompt'>('idle');
  const [dismissed, setDismissed] = useState<boolean>(() => isDismissedForThisVisit());
  const [isUiBusy, setIsUiBusy] = useState<boolean>(() => isEditingFormOrModalActive());
  const [isInteracting, setIsInteracting] = useState(false);
  const pendingBuildIdRef = useRef<string>('');
  const checkingRef = useRef(false);
  const lastCheckedAtRef = useRef<number>(0);

  const dismissUntilNextVisit = useCallback(() => {
    markDismissedForThisVisit();
    setDismissed(true);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const notifyUpdateAvailable = (nextBuildId: string) => {
      if (!nextBuildId || isDismissedForThisVisit()) return;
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

  // Ocultar mientras exista un formulario abierto/enfocado o un modal en pantalla
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (updateState !== 'prompt' || dismissed) return;

    const syncBusyState = () => {
      setIsUiBusy(isEditingFormOrModalActive());
    };
    syncBusyState();

    const observer = new MutationObserver(syncBusyState);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-product-drawer', 'role', 'data-state'],
    });
    document.addEventListener('focusin', syncBusyState);
    document.addEventListener('focusout', syncBusyState);

    return () => {
      observer.disconnect();
      document.removeEventListener('focusin', syncBusyState);
      document.removeEventListener('focusout', syncBusyState);
    };
  }, [updateState, dismissed]);

  const shouldSuppressPrompt = isAnyFormDirty || isUiBusy;
  const isPromptVisible = updateState === 'prompt' && !dismissed && !shouldSuppressPrompt;

  // Desaparecer automáticamente después de un tiempo cuando está visible (si el usuario no interactúa)
  useEffect(() => {
    if (!isPromptVisible || isInteracting) return;
    const timer = window.setTimeout(() => {
      dismissUntilNextVisit();
    }, AUTO_HIDE_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [isPromptVisible, isInteracting, dismissUntilNextVisit]);

  if (updateState === 'idle') {
    return null;
  }

  if (updateState === 'applying') {
    return (
      <div
        role="status"
        data-update-banner="true"
        className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)] flex items-center gap-2.5 rounded-xl bg-[#1b4d3e] text-white px-4 py-2.5 text-xs font-semibold shadow-xl border border-emerald-700"
      >
        <Spinner className="size-3.5 text-white shrink-0" />
        <span>Actualizando a la última versión...</span>
      </div>
    );
  }

  if (!isPromptVisible) {
    return null;
  }

  return (
    <Card
      role="status"
      data-update-banner="true"
      onMouseEnter={() => setIsInteracting(true)}
      onMouseLeave={() => setIsInteracting(false)}
      onFocusCapture={() => setIsInteracting(true)}
      onBlurCapture={() => setIsInteracting(false)}
      className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1.5rem)] max-w-sm rounded-xl bg-white text-slate-900 px-3.5 py-2.5 text-xs shadow-xl border-emerald-200 flex flex-row items-center gap-2.5 animate-fade-in"
    >
      <div className="flex-1 min-w-0">
        <p className="font-bold text-slate-900 leading-tight">Nueva mejora disponible</p>
        <p className="text-slate-600 mt-0.5 leading-snug">
          Actualiza cuando estés listo para recibir las últimas funciones.
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Button
          type="button"
          size="xs"
          onClick={() => {
            requestLeave(() => {
              setUpdateState('applying');
              void applyLatestBuildAndReload();
            });
          }}
          className="px-3 py-1.5 h-auto min-h-8 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg"
        >
          Actualizar
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={dismissUntilNextVisit}
          title="Ocultar hasta la próxima visita"
          aria-label="Cerrar aviso de actualización hasta la próxima visita"
          className="size-8 text-slate-400 hover:text-slate-600 rounded-lg"
        >
          ✕
        </Button>
      </div>
    </Card>
  );
};
