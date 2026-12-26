import { afterEach, describe, expect, it, vi } from 'vitest';
import { jumpToScroll, jumpToTop } from './scroll';

afterEach(() => vi.unstubAllGlobals());

describe('instant scroll helper', () => {
  it('temporarily disables CSS smooth scrolling and restores it', () => {
    const style = { scrollBehavior: 'smooth' };
    const seen: string[] = [];
    const scrollTo = vi.fn(() => seen.push(style.scrollBehavior));
    vi.stubGlobal('document', { documentElement: { style } });
    vi.stubGlobal('window', { scrollTo });

    jumpToScroll(120);
    expect(scrollTo).toHaveBeenCalledWith(0, 120);
    expect(seen).toEqual(['auto']);
    expect(style.scrollBehavior).toBe('smooth');

    jumpToTop();
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
    expect(seen).toEqual(['auto', 'auto']);
    expect(style.scrollBehavior).toBe('smooth');
  });
});
