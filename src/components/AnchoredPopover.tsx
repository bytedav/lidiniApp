import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type PopoverPlacement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

interface AnchoredPopoverProps {
  open: boolean;
  anchorEl?: HTMLElement | null;
  anchorRef?: React.RefObject<HTMLElement | null>;
  onClose?: () => void;
  placement?: PopoverPlacement;
  offset?: number;
  viewportPadding?: number;
  zIndex?: number;
  matchAnchorWidth?: boolean;
  className?: string;
  children: React.ReactNode;
}

interface PopoverCoords {
  top: number;
  left: number;
  maxHeight: number;
  minWidth?: number;
  ready: boolean;
}

export const AnchoredPopover: React.FC<AnchoredPopoverProps> = ({
  open,
  anchorEl,
  anchorRef,
  onClose,
  placement = 'bottom-start',
  offset = 6,
  viewportPadding = 10,
  zIndex = 130,
  matchAnchorWidth = false,
  className = '',
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<PopoverCoords>({
    top: -9999,
    left: -9999,
    maxHeight: 480,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!open) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const updatePosition = () => {
      const trigger = anchorEl ?? anchorRef?.current ?? null;
      const panel = panelRef.current;
      if (!trigger || !panel || typeof window === 'undefined') return;

      const tRect = trigger.getBoundingClientRect();
      if (tRect.width === 0 && tRect.height === 0) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxViewportWidth = Math.max(180, vw - viewportPadding * 2);

      // Measure natural panel dimensions without letting previous maxHeight restrict width
      const pWidth = Math.min(
        maxViewportWidth,
        Math.max(panel.offsetWidth || 0, matchAnchorWidth ? tRect.width : 0)
      );
      const pHeight = Math.max(panel.scrollHeight || panel.offsetHeight || 120, 40);

      // Horizontal clamp inside viewport
      const wantsEnd = placement.endsWith('-end');
      const rawLeft = wantsEnd ? tRect.right - pWidth : tRect.left;
      const left = Math.max(
        viewportPadding,
        Math.min(vw - pWidth - viewportPadding, rawLeft)
      );

      // Vertical flip & clamp inside viewport
      const wantsTop = placement.startsWith('top');
      const spaceBelow = vh - tRect.bottom - offset - viewportPadding;
      const spaceAbove = tRect.top - offset - viewportPadding;

      let placeAbove = wantsTop;
      if (wantsTop) {
        if (spaceAbove < pHeight && spaceBelow > spaceAbove) {
          placeAbove = false;
        }
      } else {
        if (spaceBelow < pHeight && spaceAbove > spaceBelow) {
          placeAbove = true;
        }
      }

      let top: number;
      let maxHeight: number;
      if (placeAbove) {
        maxHeight = Math.max(140, spaceAbove);
        const effectiveH = Math.min(pHeight, maxHeight);
        top = Math.max(viewportPadding, tRect.top - offset - effectiveH);
      } else {
        top = Math.max(viewportPadding, tRect.bottom + offset);
        maxHeight = Math.max(140, vh - top - viewportPadding);
      }

      setCoords({
        top: Math.round(top),
        left: Math.round(left),
        maxHeight: Math.round(maxHeight),
        minWidth: matchAnchorWidth ? Math.round(tRect.width) : undefined,
        ready: true,
      });
    };

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && panelRef.current) {
      ro = new ResizeObserver(updatePosition);
      ro.observe(panelRef.current);
    }

    const onScrollOrResize = (e?: Event) => {
      // Do not recompute/jump if user is scrolling inside the popover itself
      if (e?.type === 'scroll' && panelRef.current && e.target instanceof Node) {
        if (panelRef.current.contains(e.target)) return;
      }
      updatePosition();
    };

    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, anchorEl, anchorRef, placement, offset, viewportPadding, matchAnchorWidth]);

  useLayoutEffect(() => {
    if (!open || !onClose) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      const trigger = anchorEl ?? anchorRef?.current ?? null;
      if (trigger?.contains(target)) return;
      // If another nested popover portal is clicked inside, do not close parent prematurely
      const closestPortal = target.closest?.('[data-popover-portal="true"]');
      if (closestPortal && panelRef.current?.contains(closestPortal)) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, anchorEl, anchorRef, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={panelRef}
      data-popover-portal="true"
      data-orders-portal="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: coords.top,
        left: coords.left,
        maxHeight: coords.maxHeight,
        minWidth: coords.minWidth,
        maxWidth: `calc(100vw - ${viewportPadding * 2}px)`,
        zIndex,
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className={`overflow-y-auto overscroll-contain ${className}`}
    >
      {children}
    </div>,
    document.body
  );
};
