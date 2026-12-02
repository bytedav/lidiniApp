import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useTheme } from '../context/ThemeContext';

interface WelcomeNotificationProps {
  storeId: string;
  suppressInitial?: boolean;
}

const STEPS = [
  'Elige los productos que quieras',
  'Revisa y completa tu pedido',
  '¡Listo! Generamos tu pedido para que el comercio lo reciba por WhatsApp',
];

const seenStoresInMemory = new Set<string>();

function getStorageKey(storeId: string): string {
  return `lidini_welcome_dismissed_${storeId}`;
}

function hasSeenWelcome(storeId: string): boolean {
  if (!storeId) return true;
  if (seenStoresInMemory.has(storeId)) return true;
  const key = getStorageKey(storeId);
  try {
    if (localStorage.getItem(key) === '1') return true;
  } catch {
    // ignore storage access errors
  }
  try {
    if (sessionStorage.getItem(key) === '1') return true;
  } catch {
    // ignore storage access errors
  }
  return false;
}

function markWelcomeSeen(storeId: string): void {
  if (!storeId) return;
  seenStoresInMemory.add(storeId);
  const key = getStorageKey(storeId);
  try {
    localStorage.setItem(key, '1');
  } catch {
    // ignore storage access errors
  }
  try {
    sessionStorage.setItem(key, '1');
  } catch {
    // ignore storage access errors
  }
}

export const WelcomeNotification: React.FC<WelcomeNotificationProps> = React.memo(({
  storeId,
  suppressInitial = false,
}) => {
  const { isDarkMode, primaryColor } = useTheme();

  const [isOpen, setIsOpen] = useState<boolean>(() => {
    if (suppressInitial || !storeId) return false;
    return !hasSeenWelcome(storeId);
  });

  useEffect(() => {
    if (!storeId || suppressInitial) {
      setIsOpen(false);
      return;
    }
    setIsOpen(!hasSeenWelcome(storeId));
    // Intentionally depend only on storeId so closing a product modal never re-triggers the popup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  useEffect(() => {
    if (suppressInitial && isOpen) {
      setIsOpen(false);
    }
  }, [suppressInitial, isOpen]);

  useEffect(() => {
    if (!isOpen || !storeId) return;
    const timer = window.setTimeout(() => {
      markWelcomeSeen(storeId);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [isOpen, storeId]);

  const handleClose = () => {
    markWelcomeSeen(storeId);
    setIsOpen(false);
  };

  const baseBg = isDarkMode ? '#1f1f1f' : '#ffffff';
  const tintAlpha = isDarkMode ? 0.16 : 0.11;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent
        className="w-full max-w-[calc(100%-2rem)] sm:max-w-[440px] rounded-2xl p-6 sm:p-7 shadow-2xl border"
        style={{
          backgroundImage: `linear-gradient(0deg, rgba(var(--brand-primary-rgb), ${tintAlpha}), rgba(var(--brand-primary-rgb), ${tintAlpha}))`,
          backgroundColor: baseBg,
          borderColor: `rgba(var(--brand-primary-rgb), 0.55)`,
        }}
      >
        <DialogHeader className="gap-1.5 pr-14 text-left">
          <DialogTitle className="text-2xl sm:text-[26px] font-bold text-slate-900 dark:text-white leading-tight">
            Hola
          </DialogTitle>
          <DialogDescription className="text-base sm:text-[17px] text-slate-700 dark:text-neutral-300">
            Haz tu pedido en simples pasos:
          </DialogDescription>
        </DialogHeader>

        <ol className="space-y-4 pt-1">
          {STEPS.map((text, index) => (
            <li key={index} className="flex items-start gap-3.5">
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm sm:text-base font-bold shrink-0 mt-0.5 shadow-xs"
                style={{ backgroundColor: primaryColor }}
              >
                {index + 1}
              </span>
              <span className="text-[15px] sm:text-[17px] font-medium text-slate-800 dark:text-neutral-100 leading-snug pt-0.5">
                {text}
              </span>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
});

