/**
 * Jump instantly even when CSS `html { scroll-behavior: smooth }` is active.
 * iOS Safari can otherwise keep animating while the route view swaps, landing mid/bottom page.
 */
export function jumpToScroll(top: number): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const root = document.documentElement;
  const previous = root.style.scrollBehavior;
  root.style.scrollBehavior = 'auto';
  try {
    window.scrollTo(0, top);
  } finally {
    root.style.scrollBehavior = previous;
  }
}

export function jumpToTop(): void {
  jumpToScroll(0);
}
