import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Listing } from './types';
import {
  FAVORITE_COOKIE_MAX_AGE_S,
  FAVORITE_COOKIE_PREFIX,
  MAX_FAVORITES,
  clearFavorites,
  favoriteFromListing,
  favoriteKey,
  loadFavorites,
  removeFavorite,
  saveFavorite
} from './favorites';

function installCookieJar() {
  const jar = new Map<string, string>();
  const writes: string[] = [];
  const documentStub = {
    get cookie() {
      return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
    },
    set cookie(input: string) {
      writes.push(input);
      const [pair, ...attrs] = input.split(';').map((part) => part.trim());
      const eq = pair.indexOf('=');
      if (eq < 0) return;
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      const maxAge = attrs.find((attr) => /^Max-Age=/i.test(attr));
      const expires = attrs.find((attr) => /^Expires=/i.test(attr));
      const expired =
        (maxAge && Number(maxAge.split('=')[1]) <= 0) ||
        (expires && Date.parse(expires.slice('Expires='.length)) <= Date.now());
      if (expired) jar.delete(name);
      else jar.set(name, value);
    }
  };
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('location', { protocol: 'https:' });
  return { jar, writes };
}

function sampleListing(overrides: Partial<Listing> = {}): Listing {
  return {
    id: 'olx-123',
    source: 'olx',
    sourceId: '123',
    title: 'Słoneczne 2 pokoje na Mokotowie',
    url: 'https://www.olx.pl/d/oferta/sloneczne-2-pokoje-CID3-ID123.html?utm_source=x',
    offers: [],
    description: '',
    basePrice: 3200,
    currency: 'PLN',
    price: {
      basePrice: 3200,
      total: 3950,
      extras: [],
      variable: [],
      allInclusive: false,
      status: 'itemized',
      notes: [],
      hasStructuredRent: false
    },
    area: 52,
    rooms: 2,
    floor: '3. piętro',
    latitude: null,
    longitude: null,
    geoPrecision: null,
    address: {
      street: 'ul. Puławska',
      city: 'Warszawa',
      district: 'Mokotów',
      region: 'mazowieckie',
      precision: 'exact',
      source: 'structured',
      display: 'ul. Puławska, Mokotów, Warszawa'
    },
    city: 'Warszawa',
    district: 'Mokotów',
    region: 'mazowieckie',
    isPrivate: true,
    contacts: { name: 'Anna', sellerType: 'private', phones: [], emails: [], phoneMasked: false, phoneOnPortal: true },
    images: ['https://ireland.apollo.olxcdn.com/v1/files/abc/image;s=1000x1000'],
    createdAt: null,
    highlights: [],
    enriched: true,
    pricePerM2: 76,
    searchText: '',
    ...overrides
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('favorites cookies', () => {
  it('saves a favourite as a persistent, secure first-party cookie and reloads it', () => {
    const { jar, writes } = installCookieJar();
    const listing = sampleListing();

    const result = saveFavorite(listing);
    expect(result.ok).toBe(true);
    expect(jar.size).toBe(1);
    const cookieName = `${FAVORITE_COOKIE_PREFIX}olx_123`;
    expect(jar.has(cookieName)).toBe(true);
    expect(writes[0]).toContain(`Max-Age=${FAVORITE_COOKIE_MAX_AGE_S}`);
    expect(writes[0]).toContain('Path=/');
    expect(writes[0]).toContain('SameSite=Lax');
    expect(writes[0]).toContain('Secure');

    const loaded = loadFavorites();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({
      source: 'olx',
      sourceId: '123',
      url: 'https://www.olx.pl/d/oferta/sloneczne-2-pokoje-CID3-ID123.html',
      title: listing.title,
      address: listing.address.display,
      totalPrice: 3950,
      area: 52,
      rooms: 2,
      image: listing.images[0]
    });
    expect(favoriteKey(loaded[0].source, loaded[0].sourceId)).toBe('olx:123');
  });

  it('removes one favourite and clears only Klucz favourite cookies', () => {
    installCookieJar();
    saveFavorite(sampleListing());
    saveFavorite(sampleListing({ id: 'otodom-9', source: 'otodom', sourceId: '9', url: 'https://www.otodom.pl/pl/oferta/test' }));
    document.cookie = 'other_app=keep; Path=/';

    expect(removeFavorite('olx', '123')).toBe(true);
    expect(loadFavorites().map((fav) => favoriteKey(fav.source, fav.sourceId))).toEqual(['otodom:9']);

    clearFavorites();
    expect(loadFavorites()).toEqual([]);
    expect(document.cookie).toContain('other_app=keep');
  });

  it('ignores malformed, foreign-URL or unsafe-image cookie records', () => {
    installCookieJar();
    const badUrl = encodeURIComponent(
      JSON.stringify({ v: 1, s: 'olx', i: '1', u: 'https://evil.example/x', t: 'x', a: '', p: 1000, ts: 1 })
    );
    const badImage = encodeURIComponent(
      JSON.stringify({
        v: 1,
        s: 'olx',
        i: '2',
        u: 'https://www.olx.pl/d/oferta/x',
        t: 'x',
        a: '',
        p: 1000,
        img: 'javascript:alert(1)',
        ts: 2
      })
    );
    document.cookie = `${FAVORITE_COOKIE_PREFIX}olx_1=${badUrl}; Path=/`;
    document.cookie = `${FAVORITE_COOKIE_PREFIX}olx_2=not-json; Path=/`;
    document.cookie = `${FAVORITE_COOKIE_PREFIX}olx_3=${badImage}; Path=/`;

    const loaded = loadFavorites();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].sourceId).toBe('2');
    expect(loaded[0].image).toBeNull();
  });

  it('enforces the favourite limit and orders entries newest first', () => {
    installCookieJar();
    for (let i = 0; i < MAX_FAVORITES; i++) {
      const saved = saveFavorite(
        sampleListing({ id: `olx-${i}`, sourceId: String(i) }),
        Date.now()
      );
      expect(saved.ok).toBe(true);
    }
    expect(saveFavorite(sampleListing({ id: 'olx-extra', sourceId: 'extra' }))).toEqual({
      ok: false,
      reason: 'limit'
    });
    expect(removeFavorite('olx', '0')).toBe(true);
    expect(saveFavorite(sampleListing({ id: 'olx-extra', sourceId: 'extra' })).ok).toBe(true);
    const loaded = loadFavorites();
    expect(loaded).toHaveLength(MAX_FAVORITES);
    for (let i = 1; i < loaded.length; i++) expect(loaded[i - 1].savedAt).toBeGreaterThanOrEqual(loaded[i].savedAt);
  });

  it('ignores an oversized image URL so the cookie stays small', () => {
    const { jar } = installCookieJar();
    const longImage = `https://ireland.apollo.olxcdn.com/${'a'.repeat(4000)}`;
    const result = saveFavorite(sampleListing({ images: [longImage] }));
    expect(result.ok).toBe(true);
    expect([...jar.values()][0].length).toBeLessThan(3900);
    expect(loadFavorites()[0].image).toBeNull();
  });

  it('builds a valid snapshot with canonical URL and clamps display fields', () => {
    const favorite = favoriteFromListing(
      sampleListing({
        title: `  ${'Tytuł '.repeat(40)}  `,
        url: 'https://www.olx.pl/d/oferta/x.html?utm_source=tracking#frag'
      }),
      42
    );
    expect(favorite.title.length).toBeLessThanOrEqual(160);
    expect(favorite.url).toBe('https://www.olx.pl/d/oferta/x.html');
    expect(favorite.savedAt).toBe(42);
  });
});
