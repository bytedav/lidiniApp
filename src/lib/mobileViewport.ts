const EDITABLE_SELECTOR =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"]), textarea, select, [contenteditable="true"]';

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.innerWidth < 768 ||
    Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  );
}

export function isEditableElement(el: EventTarget | Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  return el.matches(EDITABLE_SELECTOR) || el.isContentEditable;
}

export function blurActiveEditableElement(excludeContainer?: HTMLElement | null): void {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  if (!isEditableElement(active)) return;
  if (excludeContainer && excludeContainer.contains(active)) return;
  active.blur();
}

export function resolveOverlayZIndex(className?: string): number | undefined {
  if (!className) return undefined;
  const matches = [...className.matchAll(/(?:^|\s)(?:[a-z-]+:)*z-\[(\d+)\](?=\s|$)/g)];
  if (matches.length === 0) return undefined;
  const value = Number(matches[matches.length - 1][1]);
  if (!Number.isFinite(value)) return undefined;
  return value > 1 ? value - 1 : value;
}

export function initMobileKeyboardViewport(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const root = document.documentElement;
  let lastWidth = window.innerWidth;
  let maxPortraitOrCurrentHeight = window.innerHeight;
  let scrollTimer: number | null = null;

  const updateViewportMetrics = () => {
    const vv = window.visualViewport;
    const currentWidth = vv ? Math.round(vv.width) : window.innerWidth;
    const isDesktopLayout = window.innerWidth >= 768;

    if (isDesktopLayout) {
      root.style.setProperty('--kb-offset', '0px');
      root.style.setProperty('--vvh', '100dvh');
      delete root.dataset.keyboardOpen;
      lastWidth = currentWidth;
      maxPortraitOrCurrentHeight = window.innerHeight;
      return;
    }

    const layoutHeight = root.clientHeight || window.innerHeight;
    const vvHeight = vv ? vv.height : window.innerHeight;
    const vvOffsetTop = vv ? vv.offsetTop : 0;

    if (Math.abs(currentWidth - lastWidth) > 40) {
      lastWidth = currentWidth;
      maxPortraitOrCurrentHeight = Math.max(layoutHeight, vvHeight);
    } else if (layoutHeight > maxPortraitOrCurrentHeight || vvHeight > maxPortraitOrCurrentHeight) {
      maxPortraitOrCurrentHeight = Math.max(layoutHeight, vvHeight);
    }

    const rawKbOffset = layoutHeight - (vvHeight + vvOffsetTop);
    const kbOffset = rawKbOffset > 100 ? Math.round(rawKbOffset) : 0;
    const activeIsEditable = isEditableElement(document.activeElement);
    const heightDrop = maxPortraitOrCurrentHeight - vvHeight;
    const keyboardOpen = kbOffset > 0 || (activeIsEditable && heightDrop > 120);

    root.style.setProperty('--vvh', `${Math.round(vvHeight)}px`);
    root.style.setProperty('--kb-offset', `${kbOffset}px`);

    if (keyboardOpen) {
      root.dataset.keyboardOpen = 'true';
    } else {
      delete root.dataset.keyboardOpen;
    }
  };

  const handleFocusIn = (event: FocusEvent) => {
    updateViewportMetrics();
    const target = event.target;
    if (!isMobileViewport() || !isEditableElement(target)) return;

    if (scrollTimer !== null) {
      window.clearTimeout(scrollTimer);
    }
    scrollTimer = window.setTimeout(() => {
      updateViewportMetrics();
      if (!document.contains(target) || document.activeElement !== target) return;
      const vv = window.visualViewport;
      const visibleBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const rect = target.getBoundingClientRect();
      if (rect.bottom > visibleBottom - 12 || rect.top < 12) {
        target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }, 240);
  };

  const handleFocusOut = () => {
    window.setTimeout(updateViewportMetrics, 80);
  };

  updateViewportMetrics();

  window.visualViewport?.addEventListener('resize', updateViewportMetrics);
  window.visualViewport?.addEventListener('scroll', updateViewportMetrics);
  window.addEventListener('resize', updateViewportMetrics);
  document.addEventListener('focusin', handleFocusIn, true);
  document.addEventListener('focusout', handleFocusOut, true);

  return () => {
    if (scrollTimer !== null) window.clearTimeout(scrollTimer);
    window.visualViewport?.removeEventListener('resize', updateViewportMetrics);
    window.visualViewport?.removeEventListener('scroll', updateViewportMetrics);
    window.removeEventListener('resize', updateViewportMetrics);
    document.removeEventListener('focusin', handleFocusIn, true);
    document.removeEventListener('focusout', handleFocusOut, true);
  };
}
