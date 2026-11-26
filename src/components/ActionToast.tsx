import React from 'react';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, Sparkles, X } from 'lucide-react';
import { Button } from './ui/button';
import { Toaster } from './ui/sonner';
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

const ACTIVE_TOAST_ID = 'lidini-action-toast';

export function clearActionToast(): void {
  toast.dismiss(ACTIVE_TOAST_ID);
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

  const durationMs =
    options?.durationMs ?? (variant === 'error' ? 5000 : 3200);

  if (!options?.silent) {
    playNotificationSound(variant);
  }

  const isError = variant === 'error';
  const isPronto = variant === 'pronto' || variant === 'info';

  toast.custom(
    (t) => (
      <div
        role={isError ? 'alert' : 'status'}
        aria-live="polite"
        className="bg-[#062019] text-white px-4 py-3 rounded-2xl shadow-[0_14px_34px_rgba(6,32,25,0.34)] border border-emerald-500/25 flex items-center gap-3 pointer-events-auto"
      >
        {isError ? (
          <span className="w-5 h-5 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
            <AlertCircle className="w-4 h-4" />
          </span>
        ) : isPronto ? (
          <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-[#34d399] flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
        ) : (
          <CheckCircle2 className="w-5 h-5 text-[#22c55e] shrink-0" />
        )}

        <div className="min-w-0 flex-1">
          {options?.title && (
            <div className="text-[12.5px] font-semibold leading-tight text-white">
              {options.title}
            </div>
          )}
          <div
            className={`text-[13px] font-medium leading-snug ${
              options?.title ? 'text-emerald-100/85 text-[12px] mt-0.5' : 'text-white'
            }`}
          >
            {cleanText}
          </div>
        </div>

        {options?.actionLabel && options?.onAction && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              options.onAction?.();
              toast.dismiss(t);
            }}
            className="h-auto px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-emerald-200 hover:text-emerald-100 text-xs font-semibold shrink-0"
          >
            {options.actionLabel}
          </Button>
        )}

        {isError && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => toast.dismiss(t)}
            aria-label="Cerrar notificación"
            className="h-7 w-7 p-1 -mr-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </Button>
        )}
      </div>
    ),
    {
      id: ACTIVE_TOAST_ID,
      duration: durationMs > 0 ? durationMs : Infinity,
    }
  );
}

export const ActionToastHost: React.FC = () => {
  return <Toaster />;
};
