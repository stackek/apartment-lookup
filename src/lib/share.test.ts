import { afterEach, describe, expect, it, vi } from 'vitest';
import { isMobileShareClient, shareOrCopyLink } from './share';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

function stubNavigator(overrides: Record<string, unknown> = {}) {
  vi.stubGlobal('navigator', {
    userAgent: IPHONE_UA,
    platform: 'iPhone',
    maxTouchPoints: 5,
    ...overrides
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('mobile native sharing', () => {
  it('detects iPhone, Android and iPadOS clients', () => {
    stubNavigator();
    expect(isMobileShareClient()).toBe(true);
    stubNavigator({ userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36', platform: 'Linux armv8l' });
    expect(isMobileShareClient()).toBe(true);
    stubNavigator({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 5 });
    expect(isMobileShareClient()).toBe(true);
    stubNavigator({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130 Safari/537.36', platform: 'Linux x86_64', maxTouchPoints: 0 });
    expect(isMobileShareClient()).toBe(false);
  });

  it('opens native share sheet on mobile and does not copy', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share, canShare: vi.fn(() => true) });
    const copy = vi.fn(async () => true);
    const data = { title: 'Mieszkanie', text: '3 500 zł/mies.', url: 'https://example.test/#/oferta/olx/1' };

    const result = await shareOrCopyLink(data, copy);
    expect(result).toBe('shared');
    expect(share).toHaveBeenCalledWith(data);
    expect(copy).not.toHaveBeenCalled();
  });

  it('falls back to copying on mobile when Web Share is unavailable or rejected', async () => {
    stubNavigator();
    const copy = vi.fn(async () => true);
    expect(await shareOrCopyLink({ title: 'x', url: 'https://example.test/a' }, copy)).toBe('copied');
    expect(copy).toHaveBeenCalledWith('https://example.test/a');

    stubNavigator({ share: vi.fn().mockRejectedValue(new Error('NotAllowedError')) });
    expect(await shareOrCopyLink({ title: 'x', url: 'https://example.test/b' }, copy)).toBe('copied');
    expect(copy).toHaveBeenLastCalledWith('https://example.test/b');
  });

  it('does not copy when the user cancels the native share sheet', async () => {
    const abort = new DOMException('Share canceled', 'AbortError');
    stubNavigator({ share: vi.fn().mockRejectedValue(abort) });
    const copy = vi.fn(async () => true);
    expect(await shareOrCopyLink({ title: 'x', url: 'https://example.test/a' }, copy)).toBe('cancelled');
    expect(copy).not.toHaveBeenCalled();
  });

  it('copies on desktop even if a share API exists', async () => {
    stubNavigator({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130 Safari/537.36',
      platform: 'Linux x86_64',
      maxTouchPoints: 0,
      share: vi.fn().mockResolvedValue(undefined)
    });
    const copy = vi.fn(async () => true);
    expect(await shareOrCopyLink({ title: 'x', url: 'https://example.test/a' }, copy)).toBe('copied');
    expect(copy).toHaveBeenCalledWith('https://example.test/a');
  });

  it('reports failure when neither share nor copy works', async () => {
    stubNavigator({ share: vi.fn().mockRejectedValue(new Error('blocked')) });
    expect(await shareOrCopyLink({ title: 'x', url: 'https://example.test/a' }, async () => false)).toBe('failed');
  });
});
