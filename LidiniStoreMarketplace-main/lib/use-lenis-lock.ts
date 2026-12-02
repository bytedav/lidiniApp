import { useEffect, useRef } from 'react';
import { useLenis } from 'lenis/react';

const activeModalLocks = new Set<symbol>();

/**
 * Synchronizes modal/panel open state with the root Lenis smooth-scroll instance
 * using reference-counted locks so overlapping or hand-off modals keep background
 * scroll disabled until the last active modal closes.
 */
export function useLenisModalLock(isOpen: boolean): void {
  const lenis = useLenis();
  const lockTokenRef = useRef<symbol | null>(null);

  if (lockTokenRef.current === null) {
    lockTokenRef.current = Symbol('lenis-modal-lock');
  }

  useEffect(() => {
    const token = lockTokenRef.current!;

    if (isOpen) {
      activeModalLocks.add(token);
      lenis?.stop();
    } else {
      activeModalLocks.delete(token);
      if (activeModalLocks.size === 0) {
        lenis?.start();
      }
    }

    return () => {
      if (activeModalLocks.delete(token) && activeModalLocks.size === 0) {
        lenis?.start();
      }
    };
  }, [isOpen, lenis]);
}
