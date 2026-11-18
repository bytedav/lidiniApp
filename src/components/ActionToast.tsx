import React, { useEffect, useState } from 'react';
import {
  IoAlertCircleOutline,
  IoCheckmarkCircle,
  IoCloseOutline,
  IoSparklesOutline,
} from './Icons';
import { playNotificationSound } from '../utils/notificationSound';

export type ActionToastVariant = 'success' | 'error' | 'info' | 'pronto';

export interface ActionToastPayload {
  id: number;
  text: string;
  title?: string;
  variant: ActionToastVariant;
  durationMs: number;
  actionLabel?: string;
  onAction?: () => void;
}

type ToastListener = (toast: ActionToastPayload | null) => void;

const listeners = new Set<ToastListener>();
let currentToast: ActionToastPayload | null = null;
let autoHideTimer: number | null = null;
let nextToastId = 1;

function emitToast(toast: ActionToastPayload | null) {
  currentToast = toast;
  listeners.forEach((listener) => listener(toast));
}

export function clearActionToast(): void {
  if (autoHideTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(autoHideTimer);
    autoHideTimer = null;
  }
  emitToast(null);
}

export function notifyAction(
  text: string,
  variant: ActionToastVariant = 'success',
  options?: {
    title?: string;
    durationMs?: number;
    actionLabel?: string;
    onAction?: () => void;
    silent?: boolean;
  }
): void {
  const cleanText = String(text || '').trim();
  if (!cleanText) return;

  if (autoHideTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(autoHideTimer);
    autoHideTimer = null;
  }

  const durationMs =
    options?.durationMs ?? (variant === 'error' ? 5000 : 3200);

  const payload: ActionToastPayload = {
    id: nextToastId++,
    text: cleanText,
    title: options?.title,
    variant,
    durationMs,
    actionLabel: options?.actionLabel,
    onAction: options?.onAction,
  };

  emitToast(payload);
  if (!options?.silent) {
    playNotificationSound(variant);
  }

  if (typeof window !== 'undefined' && durationMs > 0) {
    autoHideTimer = window.setTimeout(() => {
      if (currentToast?.id === payload.id) {
        emitToast(null);
      }
      autoHideTimer = null;
    }, durationMs);
  }
}

export const ActionToastHost: React.FC = () => {
  const [toast, setToast] = useState<ActionToastPayload | null>(currentToast);

  useEffect(() => {
    listeners.add(setToast);
    return () => {
      listeners.delete(setToast);
    };
  }, []);

  if (!toast) return null;

  const isError = toast.variant === 'error';
  const isPronto = toast.variant === 'pronto' || toast.variant === 'info';

  return (
    <div
      key={toast.id}
      role={isError ? 'alert' : 'status'}
      aria-live="polite"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[10050] w-auto max-w-[calc(100vw-2rem)] sm:max-w-md pointer-events-auto animate-fade-in"
    >
      <div className="bg-[#062019] text-white px-4 py-3 rounded-2xl shadow-[0_14px_34px_rgba(6,32,25,0.34)] border border-emerald-500/25 flex items-center gap-3">
        {isError ? (
          <span className="w-5 h-5 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
            <IoAlertCircleOutline className="w-4 h-4" />
          </span>
        ) : isPronto ? (
          <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-[#34d399] flex items-center justify-center shrink-0">
            <IoSparklesOutline className="w-3.5 h-3.5" />
          </span>
        ) : (
          <IoCheckmarkCircle className="w-5 h-5 text-[#22c55e] shrink-0" />
        )}

        <div className="min-w-0 flex-1">
          {toast.title && (
            <div className="text-[12.5px] font-semibold leading-tight text-white">
              {toast.title}
            </div>
          )}
          <div
            className={`text-[13px] font-medium leading-snug ${
              toast.title ? 'text-emerald-100/85 text-[12px] mt-0.5' : 'text-white'
            }`}
          >
            {toast.text}
          </div>
        </div>

        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={() => {
              toast.onAction?.();
              clearActionToast();
            }}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-emerald-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            {toast.actionLabel}
          </button>
        )}

        {isError && (
          <button
            type="button"
            onClick={clearActionToast}
            aria-label="Cerrar notificación"
            className="p-1 -mr-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <IoCloseOutline className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
