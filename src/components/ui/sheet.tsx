import * as React from 'react';
import { Dialog as SheetPrimitive } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { blurActiveEditableElement, isMobileViewport, resolveOverlayZIndex } from '@/src/lib/mobileViewport';

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;
export const SheetPortal = SheetPrimitive.Portal;

export const SheetOverlay = React.forwardRef<
  React.ComponentRef<typeof SheetPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    ref={ref}
    data-slot="sheet-overlay"
    className={cn(
      'fixed inset-0 z-[100] bg-black/40 max-md:bg-slate-950/75 max-md:backdrop-blur-[2px] md:backdrop-blur-xs animate-fade-in',
      className
    )}
    {...props}
  />
));
SheetOverlay.displayName = 'SheetOverlay';

export interface SheetContentProps
  extends React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content> {
  side?: 'top' | 'right' | 'bottom' | 'left';
  showCloseButton?: boolean;
  overlayClassName?: string;
}

const sideClasses: Record<NonNullable<SheetContentProps['side']>, string> = {
  right: 'inset-y-0 right-0 h-dvh w-full sm:max-w-[30rem] md:max-w-[35rem] border-l',
  left: 'inset-y-0 left-0 h-dvh w-full sm:max-w-[30rem] md:max-w-[35rem] border-r',
  top: 'inset-x-0 top-0 w-full border-b',
  bottom:
    'inset-x-0 bottom-0 w-full rounded-t-3xl border-t border-slate-200/90 max-h-[92dvh] shadow-[0_-14px_38px_rgba(2,6,23,0.34)]',
};

export const SheetContent = React.forwardRef<
  React.ComponentRef<typeof SheetPrimitive.Content>,
  SheetContentProps
>(({ side = 'right', className, overlayClassName, children, showCloseButton = true, onOpenAutoFocus, onCloseAutoFocus, onPointerDownOutside, onInteractOutside, onFocusOutside, ...props }, ref) => {
  const localRef = React.useRef<React.ComponentRef<typeof SheetPrimitive.Content> | null>(null);
  const overlayZIndex = React.useMemo(() => resolveOverlayZIndex(className), [className]);

  const setRefs = React.useCallback(
    (node: React.ComponentRef<typeof SheetPrimitive.Content> | null) => {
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
    <SheetPortal>
      <SheetOverlay
        className={overlayClassName}
        style={overlayZIndex !== undefined ? { zIndex: overlayZIndex } : undefined}
      />
      <SheetPrimitive.Content
        ref={setRefs}
        data-slot="sheet-content"
        data-side={side}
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
          'fixed z-[101] flex flex-col bg-white shadow-2xl border-slate-200 focus:outline-none',
          sideClasses[side],
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close
            aria-label="Cerrar"
            className="absolute right-2 top-[max(0.5rem,env(safe-area-inset-top))] md:right-3 md:top-3 inline-flex size-11 md:size-8 items-center justify-center rounded-xl md:rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer select-none"
          >
            <X className="size-5 md:size-4" />
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  );
});
SheetContent.displayName = 'SheetContent';

export function SheetHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn(
        'flex flex-col space-y-0.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 pl-4 pr-14 md:py-2.5 md:px-4 md:pr-12 border-b border-slate-200',
        className
      )}
      {...props}
    />
  );
}

export function SheetFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn(
        'flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] px-4 md:py-2.5 border-t border-slate-200 mt-auto max-md:[&>button]:h-12 max-md:[&>button]:w-full',
        className
      )}
      {...props}
    />
  );
}

export const SheetTitle = React.forwardRef<
  React.ComponentRef<typeof SheetPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    data-slot="sheet-title"
    className={cn('text-base sm:text-lg font-bold text-slate-900', className)}
    {...props}
  />
));
SheetTitle.displayName = 'SheetTitle';

export const SheetDescription = React.forwardRef<
  React.ComponentRef<typeof SheetPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    data-slot="sheet-description"
    className={cn('text-sm md:text-xs text-slate-500', className)}
    {...props}
  />
));
SheetDescription.displayName = 'SheetDescription';
