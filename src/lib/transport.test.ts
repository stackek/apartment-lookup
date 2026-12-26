import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchOlxHtml, isMobileOlxClient, olxMobileUrl } from './transport';

const VALID_HTML = '<script>window.__PRERENDERED_STATE__ = "{}";</script>';

function okFetch() {
  return vi.fn(async (_input: string, _init?: RequestInit) => ({ ok: true, status: 200, text: async () => VALID_HTML }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('OLX mobile transport', () => {
  it('rewrites www.olx.pl URLs to m.olx.pl and keeps path and query', () => {
    expect(olxMobileUrl('https://www.olx.pl/d/oferta/x.html?search%5Border%5D=asc')).toBe(
      'https://m.olx.pl/d/oferta/x.html?search%5Border%5D=asc'
    );
    expect(olxMobileUrl('https://m.olx.pl/d/oferta/x.html')).toBeNull();
    expect(olxMobileUrl('https://example.com/x')).toBeNull();
  });

  it('detects iPhone Safari as a mobile OLX client', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5
    });
    expect(isMobileOlxClient()).toBe(true);
  });

  it('fetches m.olx.pl directly on iPhone instead of www redirect', async () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5
    });
    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchOlxHtml('https://www.olx.pl/nieruchomosci/mieszkania/wynajem/warszawa/');
    expect(res.relayId).toBe('direct');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://m.olx.pl/nieruchomosci/mieszkania/wynajem/warszawa/');
  });

  it('keeps www.olx.pl direct fetch on desktop', async () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36',
      platform: 'Linux x86_64',
      maxTouchPoints: 0
    });
    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);

    await fetchOlxHtml('https://www.olx.pl/nieruchomosci/mieszkania/wynajem/warszawa/');
    expect(fetchMock.mock.calls[0][0]).toBe('https://www.olx.pl/nieruchomosci/mieszkania/wynajem/warszawa/');
  });

  it('falls back to direct m.olx.pl when desktop direct request is blocked', async () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36',
      platform: 'Linux x86_64',
      maxTouchPoints: 0
    });
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => VALID_HTML });
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchOlxHtml('https://www.olx.pl/nieruchomosci/mieszkania/wynajem/warszawa/');
    expect(res.relayId).toBe('direct');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe('https://m.olx.pl/nieruchomosci/mieszkania/wynajem/warszawa/');
  });
});
