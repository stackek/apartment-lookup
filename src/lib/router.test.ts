import { describe, expect, it } from 'vitest';
import {
  buildCleanOfferHash,
  buildOfferHash,
  buildSearchHash,
  defaultFilters,
  parseHash,
  parseSearchParams,
  searchFetchKey,
  searchSourceKey
} from './router';
import { customCityId, parseCityId, resolveCityIdFromInput } from './cities';

describe('search URL state', () => {
  it('keeps all search and sort options in the hash', () => {
    const filters = {
      ...defaultFilters(),
      city: 'krakow',
      q: '2 pokoje',
      sort: 'price_desc' as const,
      priceMin: 2500,
      priceMax: 4500,
      areaMin: 30,
      areaMax: 70,
      rooms: [2, 3],
      sources: ['olx'] as ('olx' | 'otodom')[],
      privateOnly: true,
      page: 2
    };
    const hash = buildSearchHash(filters);
    expect(hash).toBe('#/szukaj?city=krakow&q=2+pokoje&sort=price_desc&pmin=2500&pmax=4500&amin=30&amax=70&rooms=2,3&src=olx&own=1&page=2');
    const parsed = parseHash(hash);
    expect(parsed.name).toBe('search');
    if (parsed.name === 'search') expect(parsed.filters).toEqual(filters);
  });

  it('omits default options for clean links', () => {
    const hash = buildSearchHash(defaultFilters());
    expect(hash).toBe('#/szukaj?city=warszawa&sort=price_asc');
    const parsed = parseHash(hash);
    if (parsed.name === 'search') expect(parsed.filters).toEqual(defaultFilters());
  });

  it('sanitizes invalid values and orders ranges', () => {
    const p = parseSearchParams(
      new URLSearchParams('city=atlantis&sort=nope&pmin=5000&pmax=2000&amin=80&amax=30&rooms=9,2,2,4,x&src=otodom,foo&own=true&page=99')
    );
    expect(p.city).toBe('warszawa');
    expect(p.sort).toBe('price_asc');
    expect(p.priceMin).toBe(2000);
    expect(p.priceMax).toBe(5000);
    expect(p.areaMin).toBe(30);
    expect(p.areaMax).toBe(80);
    expect(p.rooms).toEqual([2, 4]);
    expect(p.sources).toEqual(['otodom']);
    expect(p.privateOnly).toBe(true);
    expect(p.page).toBe(5);
  });

  it('disables distance sorting without a city centre', () => {
    const p = parseSearchParams(new URLSearchParams('city=all&sort=distance_asc'));
    expect(p.sort).toBe('district_asc');
  });

  it('keeps custom towns and radius tolerance in the hash', () => {
    const filters = {
      ...defaultFilters(),
      city: customCityId('Myślenice'),
      radiusKm: 12.5,
      sort: 'distance_asc' as const
    };
    const hash = buildSearchHash(filters);
    expect(hash).toContain('city=custom%3AMy%C5%9Blenice');
    expect(hash).toContain('radius=12.5');
    expect(hash).toContain('sort=distance_asc');
    const parsed = parseHash(hash);
    expect(parsed.name).toBe('search');
    if (parsed.name === 'search') expect(parsed.filters).toEqual(filters);
  });

  it('sanitizes radius and custom town input', () => {
    expect(parseCityId('custom:Myślenice')).toBe('custom:Myślenice');
    expect(parseCityId('custom:')).toBeNull();
    expect(resolveCityIdFromInput('  krakow  ')).toBe('krakow');
    expect(resolveCityIdFromInput('nowy sącz')).toBe('custom:Nowy Sącz');
    expect(resolveCityIdFromInput('Cała Polska')).toBe('all');

    const p = parseSearchParams(new URLSearchParams('city=custom:My%C5%9Blenice&radius=12,5'));
    expect(p.city).toBe('custom:Myślenice');
    expect(p.radiusKm).toBe(12.5);
    expect(parseSearchParams(new URLSearchParams('radius=-5')).radiusKm).toBeNull();
    expect(parseSearchParams(new URLSearchParams('radius=0')).radiusKm).toBeNull();
    expect(parseSearchParams(new URLSearchParams('radius=abc')).radiusKm).toBeNull();
    expect(parseSearchParams(new URLSearchParams('radius=999')).radiusKm).toBe(500);
    expect(parseSearchParams(new URLSearchParams('city=all&radius=10')).radiusKm).toBeNull();
    expect(parseSearchParams(new URLSearchParams('city=custom:&radius=10')).city).toBe('warszawa');
  });

  it('empty or unknown hashes fall back to a non-explicit default search', () => {
    const empty = parseHash('');
    expect(empty.name).toBe('search');
    if (empty.name === 'search') {
      expect(empty.explicit).toBe(false);
      expect(empty.filters).toEqual(defaultFilters());
    }
    const unknown = parseHash('#/cokolwiek');
    expect(unknown.name).toBe('search');
  });

  it('routes the Ulubione page and rejects foreign back targets', () => {
    expect(parseHash('#/ulubione')).toEqual({ name: 'favorites' });
    expect(parseHash('#/ulubione/')).toEqual({ name: 'favorites' });

    const fromFavorites = buildOfferHash('olx', '123', 'https://www.olx.pl/d/oferta/x.html', '#/ulubione');
    expect(fromFavorites).toContain(`&back=${encodeURIComponent('#/ulubione')}`);
    const parsed = parseHash(fromFavorites);
    expect(parsed.name).toBe('offer');
    if (parsed.name === 'offer') expect(parsed.back).toBe('#/ulubione');
    expect(buildCleanOfferHash('olx', '123', 'https://www.olx.pl/d/oferta/x.html')).not.toContain('back=');

    const bad = parseHash(
      `#/oferta/olx/123?u=${encodeURIComponent('https://www.olx.pl/d/oferta/x.html')}&back=${encodeURIComponent('https://evil.example')}`
    );
    if (bad.name === 'offer') expect(bad.back).toBeNull();
    expect(buildOfferHash('olx', '123', 'https://www.olx.pl/d/oferta/x.html', '#/cokolwiek')).not.toContain('back=');
  });
});

describe('offer share links', () => {
  const url = 'https://www.otodom.pl/pl/oferta/panorama-warszawy-z-24-pietra-basen-i-sauna-wola-lucka-city-ID4EtPI';
  const back = '#/szukaj?city=warszawa&sort=price_asc';

  it('encodes the canonical offer URL and optional back link', () => {
    const hash = buildOfferHash('otodom', '68753146', url, back);
    expect(hash.startsWith('#/oferta/otodom/68753146?u=')).toBe(true);
    expect(hash).toContain('&back=');
    const parsed = parseHash(hash);
    expect(parsed).toEqual({ name: 'offer', source: 'otodom', id: '68753146', url, back });
  });

  it('clean share link contains no back/search state', () => {
    const hash = buildCleanOfferHash('otodom', '68753146', url);
    expect(hash).not.toContain('back=');
    expect(hash).not.toContain('szukaj');
    const parsed = parseHash(hash);
    expect(parsed.name).toBe('offer');
    if (parsed.name === 'offer') expect(parsed.back).toBeNull();
  });

  it('rejects foreign or non-https offer URLs and non-search back links', () => {
    const bad = parseHash(`#/oferta/olx/123?u=${encodeURIComponent('https://evil.example/x')}&back=${encodeURIComponent('https://evil.example')}`);
    expect(bad.name).toBe('offer');
    if (bad.name === 'offer') {
      expect(bad.url).toBeNull();
      expect(bad.back).toBeNull();
    }
    const http = parseHash(`#/oferta/olx/123?u=${encodeURIComponent('http://www.olx.pl/d/oferta/x.html')}`);
    if (http.name === 'offer') expect(http.url).toBeNull();
  });
});

describe('fetch keys', () => {
  it('ignores privateOnly but changes with radius because portal search scope changes', () => {
    const base = defaultFilters();
    const privateOnly = { ...base, privateOnly: true };
    const radius = { ...base, radiusKm: 15 };
    expect(searchFetchKey(base)).toBe(searchFetchKey(privateOnly));
    expect(searchSourceKey(base)).toBe(searchSourceKey(privateOnly));
    expect(searchFetchKey(base)).not.toBe(searchFetchKey(radius));
    expect(searchSourceKey(base)).not.toBe(searchSourceKey(radius));
    expect(searchFetchKey({ ...base, city: 'all', radiusKm: 15 })).toBe(searchFetchKey({ ...base, city: 'all', radiusKm: null }));
  });

  it('changes with query, sort, filters and page', () => {
    const base = defaultFilters();
    expect(searchFetchKey({ ...base, q: 'balkon' })).not.toBe(searchFetchKey(base));
    expect(searchFetchKey({ ...base, sort: 'newest' })).not.toBe(searchFetchKey(base));
    expect(searchFetchKey({ ...base, page: 2 })).not.toBe(searchFetchKey(base));
    expect(searchSourceKey({ ...base, page: 2 })).toBe(searchSourceKey(base));
  });
});
