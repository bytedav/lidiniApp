import * as React from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { blurActiveEditableElement, isMobileViewport, resolveOverlayZIndex } from '@/src/lib/mobileViewport';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogPortal = DialogPrimitive.Portal;
export const DialogClose = DialogPrimitive.Close;

export const DialogOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    data-slot="dialog-overlay"
    className={cn(
      'fixed inset-0 z-[100] bg-black/45 max-md:bg-slate-950/75 max-md:backdrop-blur-[2px] md:backdrop-blur-xs animate-fade-in',
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = 'DialogOverlay';

export interface DialogContentProps
  extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  showCloseButton?: boolean;
  mobileFullscreen?: boolean;
  overlayClassName?: string;
}

export const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(
  (
    {
      className,
      overlayClassName,
      children,
      showCloseButton = true,
      mobileFullscreen = false,
      onOpenAutoFocus,
      onCloseAutoFocus,
      onPointerDownOutside,
      onInteractOutside,
      onFocusOutside,
      ...props
    },
    ref
  ) => {
    const localRef = React.useRef<React.ComponentRef<typeof DialogPrimitive.Content> | null>(null);
    const overlayZIndex = React.useMemo(() => resolveOverlayZIndex(className), [className]);

    const setRefs = React.useCallback(
      (node: React.ComponentRef<typeof DialogPrimitive.Content> | null) => {
        localRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref]
    );

    React.useEffect(() => {
      if (isMobileViewport()) {
        blurActiveEditableElement(localRef.current);
      }
    }, []);

    return (
      <DialogPortal>
        <DialogOverlay
          className={overlayClassName}
          style={overlayZIndex !== undefined ? { zIndex: overlayZIndex } : undefined}
        />
        <DialogPrimitive.Content
          ref={setRefs}
          data-slot="dialog-content"
          onOpenAutoFocus={(event) => {
            onOpenAutoFocus?.(event);
            if (event.defaultPrevented || !isMobileViewport()) return;
            blurActiveEditableElement(localRef.current);
            const container = localRef.current;
            const active = document.activeElement;
            if (!container || !active || !container.contains(active) || active === container) {
              event.preventDefault();
              container?.focus({ preventScroll: true });
            }
          }}
          onCloseAutoFocus={(event) => {
            onCloseAutoFocus?.(event);
            if (event.defaultPrevented || !isMobileViewport()) return;
            event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            const target = event.target as HTMLElement | null;
            if (target?.closest('[data-slot="save-bar"]')) {
              event.preventDefault();
              return;
            }
            onPointerDownOutside?.(event);
          }}
          onInteractOutside={(event) => {
            const target = event.target as HTMLElement | null;
            if (target?.closest('[data-slot="save-bar"]')) {
              event.preventDefault();
              return;
            }
            onInteractOutside?.(event);
          }}
          onFocusOutside={(event) => {
            const target = event.target as HTMLElement | null;
            if (target?.closest('[data-slot="save-bar"]')) {
              event.preventDefault();
              return;
            }
            onFocusOutside?.(event);
          }}
          className={cn(
            'fixed z-[101] grid gap-3 border border-slate-200 bg-white py-4 px-4 sm:px-5 shadow-2xl focus:outline-none md:left-1/2 md:top-1/2 md:w-[calc(100%-2rem)] md:max-w-[35rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:animate-scale-in',
            mobileFullscreen
              ? 'max-md:inset-0 max-md:w-full max-md:max-w-none max-md:h-[100dvh] max-md:max-h-[100dvh] max-md:overflow-y-auto max-md:rounded-none max-md:border-0 max-md:pt-[max(1.25rem,env(safe-area-inset-top))] max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))]'
              : 'max-md:inset-x-0 max-md:bottom-0 max-md:top-auto max-md:left-0 max-md:translate-x-0 max-md:translate-y-0 max-md:w-full max-md:max-w-none max-md:max-h-[92dvh] max-md:overflow-y-auto max-md:rounded-t-3xl max-md:rounded-b-none max-md:border-x-0 max-md:border-b-0 max-md:border-t max-md:border-slate-200/90 max-md:shadow-[0_-14px_38px_rgba(2,6,23,0.34)] max-md:pb-[max(1rem,env(safe-area-inset-bottom))]',
            className
          )}
          {...props}
        >
          {!mobileFullscreen && (
            <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 md:hidden" />
          )}
          {children}
          {showCloseButton && (
            <DialogPrimitive.Close
              aria-label="Cerrar"
              className={cn(
                'absolute right-2 top-2 md:right-3 md:top-3 inline-flex size-11 md:size-8 items-center justify-center rounded-xl md:rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer select-none',
                mobileFullscreen && 'max-md:top-[max(0.75rem,env(safe-area-inset-top))] max-md:right-3'
              )}
            >
              <X className="size-5 md:size-4" />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    );
  }
);
DialogContent.displayName = 'DialogContent';

export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex flex-col space-y-1 text-left pr-10 md:pr-8', className)}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-2 max-md:[&>button]:h-12 max-md:[&:not(.flex-row)>button]:w-full max-md:[&.flex-row]:flex-wrap max-md:[&.flex-row>button]:min-w-0 max-md:[&.flex-row>button]:max-w-full max-md:[&.flex-row>button]:w-auto max-md:pb-[max(0.25rem,env(safe-area-inset-bottom))]',
        className
      )}
      {...props}
    />
  );
}

export const DialogTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    data-slot="dialog-title"
    className={cn('text-base sm:text-lg font-bold leading-snug tracking-tight text-slate-900', className)}
    {...props}
  />
));
DialogTitle.displayName = 'DialogTitle';

export const DialogDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    data-slot="dialog-description"
    className={cn('text-sm md:text-xs text-slate-500 leading-normal', className)}
    {...props}
  />
));
DialogDescription.displayName = 'DialogDescription';
