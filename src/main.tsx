import './services/authRedirect';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import App from './App.tsx';
import '@fontsource-variable/inter';
import './index.css';
import { UnsavedChangesProvider } from './hooks/useUnsavedChanges';
import { queryClient } from './lib/queryClient';
import { TooltipProvider } from './components/ui/tooltip';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    let controllerReloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (controllerReloaded) return;
      controllerReloaded = true;
      window.dispatchEvent(new CustomEvent('lidini:update-ready', { detail: { buildId: `sw-${Date.now().toString(36)}` } }));
    });

    registerSW({
      immediate: true,
      onNeedRefresh() {
        window.dispatchEvent(new CustomEvent('lidini:update-ready', { detail: { buildId: `sw-need-${Date.now().toString(36)}` } }));
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        const checkSw = () => {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
          registration.update().catch(() => {});
        };
        window.setInterval(() => {
          if (document.visibilityState === 'visible') checkSw();
        }, 60_000);
        window.addEventListener('focus', checkSw);
        window.addEventListener('online', checkSw);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkSw();
        });
      },
    });
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then(async (regs) => {
        await Promise.all(
          regs.map((r) => {
            const scriptUrl =
              r.active?.scriptURL || r.waiting?.scriptURL || r.installing?.scriptURL || '';
            if (scriptUrl.endsWith('/sw-push.js')) {
              return r.update().catch(() => {});
            }
            return r.unregister().catch(() => {});
          })
        );
        return navigator.serviceWorker.register('/sw-push.js', { scope: '/' }).catch(() => {});
      })
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={250}>
        <UnsavedChangesProvider>
          <App />
        </UnsavedChangesProvider>
      </TooltipProvider>
    </MotionConfig>
  </QueryClientProvider>
);
