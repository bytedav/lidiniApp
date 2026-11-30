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
import { preloadActiveRouteChunk } from './utils/bootPreload';
import { initMobileKeyboardViewport } from './lib/mobileViewport';

initMobileKeyboardViewport();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    let notifiedNeedRefresh = false;
    registerSW({
      immediate: true,
      onNeedRefresh() {
        if (notifiedNeedRefresh) return;
        notifiedNeedRefresh = true;
        window.dispatchEvent(new CustomEvent('lidini:update-ready', { detail: { buildId: 'sw-pending' } }));
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        let lastCheckAt = Date.now();
        const SW_CHECK_INTERVAL_MS = 300_000;
        const checkSw = () => {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
          if (Date.now() - lastCheckAt < SW_CHECK_INTERVAL_MS) return;
          lastCheckAt = Date.now();
          registration.update().catch(() => {});
        };
        window.setInterval(() => {
          if (document.visibilityState === 'visible') checkSw();
        }, SW_CHECK_INTERVAL_MS);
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

preloadActiveRouteChunk(window.location.pathname);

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
