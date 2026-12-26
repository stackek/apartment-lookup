import { afterEach, describe, expect, it, vi } from 'vitest';
import type { City, Listing } from './types';
import { defaultFilters } from './router';
import { customCityId, getCity } from './cities';
import { getDemoListings } from './demo';
import { runSearch } from './aggregate';
import {
  activeFilterChips,
  applyFiltersAndSort,
  clearFilterOptions,
  countActiveFilters,
  mergeCrossListed
} from './listing-utils';
import { isLikelyApartment } from './text';

function sample(overrides: Partial<Listing> & { key: string }): Listing {
  const total = overrides.price?.total ?? 3000;
  const base: Listing = {
    id: `olx-${overrides.key}`,
    source: 'olx',
    sourceId: overrides.key,
    title: 'Mieszkanie 2 pokoje',
    url: `https://www.olx.pl/d/oferta/${overrides.key}.html`,
    offers: [{ source: 'olx', id: overrides.key, url: `https://www.olx.pl/d/oferta/${overrides.key}.html` }],
    description: 'Ładne mieszkanie z balkonem.',
    basePrice: 3000,
    currency: 'PLN',
    price: { basePrice: 3000, total: 3000, extras: [], variable: [], allInclusive: false, status: 'base-only', notes: [], hasStructuredRent: false },
    area: 50,
    rooms: 2,
    floor: '2. piętro',
    latitude: 52.23,
    longitude: 21.01,
    geoPrecision: 'exact',
    address: { street: 'ul. Testowa 1', city: 'Warszawa', district: 'Śródmieście', region: 'mazowieckie', precision: 'exact', source: 'description', display: 'ul. Testowa 1, Śródmieście, Warszawa' },
    city: 'Warszawa',
    district: 'Śródmieście',
    region: 'mazowieckie',
    isPrivate: true,
    contacts: { name: 'Anna', sellerType: 'private', phones: [], emails: [], phoneMasked: false, phoneOnPortal: true },
    images: [],
    createdAt: '2026-12-01T10:00:00Z',
    highlights: [],
    enriched: true,
    pricePerM2: 60,
    searchText: 'mieszkanie 2 pokoje balkon warszawa śródmieście ul testowa'
  };
  const merged = { ...base, ...overrides };
  merged.searchText = `${merged.title} ${base.searchText}`.toLowerCase();
  return merged;
}

describe('truly sorting and filtering', () => {
  const warszawa = getCity('warszawa');
  const listings = [
    sample({ key: 'a', title: 'Tanio', price: { basePrice: 2000, total: 2500, extras: [], variable: [], allInclusive: false, status: 'itemized', notes: [], hasStructuredRent: false }, basePrice: 2000, area: 50, rooms: 2, latitude: 52.3, longitude: 21.1, createdAt: '2026-12-01T10:00:00Z', district: 'Białołęka' }),
    sample({ key: 'b', title: 'Drożej ale większe', price: { basePrice: 3000, total: 3100, extras: [], variable: [], allInclusive: false, status: 'itemized', notes: [], hasStructuredRent: false }, basePrice: 3000, area: 80, rooms: 4, latitude: 52.2297, longitude: 21.0122, createdAt: '2026-12-05T10:00:00Z', district: 'Śródmieście', isPrivate: false }),
    sample({ key: 'c', title: 'Najnowsze', price: { basePrice: 2500, total: 2500, extras: [], variable: [], allInclusive: true, status: 'inclusive', notes: [], hasStructuredRent: false }, basePrice: 2500, area: 40, rooms: 1, latitude: 52.25, longitude: 21.05, createdAt: '2026-12-10T10:00:00Z', district: 'Praga-Południe' })
  ];

  it('sorts by true total price (not the list price)', () => {
    expect(applyFiltersAndSort(listings, { ...defaultFilters(), sort: 'price_asc' }).map((l) => l.id)).toEqual(['olx-a', 'olx-c', 'olx-b']);
    expect(applyFiltersAndSort(listings, { ...defaultFilters(), sort: 'price_desc' }).map((l) => l.id)).toEqual(['olx-b', 'olx-a', 'olx-c']);
  });

  it('sorts by price per m², area, distance, district and date', () => {
    // ppm: a=50, b=38.75, c=62.5
    expect(applyFiltersAndSort(listings, { ...defaultFilters(), sort: 'ppm_asc' }).map((l) => l.id)).toEqual(['olx-b', 'olx-a', 'olx-c']);
    expect(applyFiltersAndSort(listings, { ...defaultFilters(), sort: 'area_desc' }).map((l) => l.id)).toEqual(['olx-b', 'olx-a', 'olx-c']);
    expect(applyFiltersAndSort(listings, { ...defaultFilters(), sort: 'area_asc' }).map((l) => l.id)).toEqual(['olx-c', 'olx-a', 'olx-b']);
    expect(applyFiltersAndSort(listings, { ...defaultFilters(), sort: 'distance_asc', city: 'warszawa' }).map((l) => l.id)).toEqual(['olx-b', 'olx-c', 'olx-a']);
    expect(applyFiltersAndSort(listings, { ...defaultFilters(), sort: 'district_asc' }).map((l) => l.id)).toEqual(['olx-a', 'olx-c', 'olx-b']);
    expect(applyFiltersAndSort(listings, { ...defaultFilters(), sort: 'newest' }).map((l) => l.id)).toEqual(['olx-c', 'olx-b', 'olx-a']);
    expect(warszawa.center).not.toBeNull();
  });

  it('filters by true monthly total, rooms (4+), area, keyword, owner and sources', () => {
    const f = { ...defaultFilters(), priceMin: 2500, priceMax: 3200, rooms: [4], areaMin: 70, privateOnly: false };
    expect(applyFiltersAndSort(listings, f).map((l) => l.id)).toEqual(['olx-b']);
    const direct = { ...defaultFilters(), privateOnly: true };
    expect(applyFiltersAndSort(listings, direct).map((l) => l.id)).toEqual(['olx-a', 'olx-c']);
    const keyword = { ...defaultFilters(), q: 'balkon nowe' };
    expect(applyFiltersAndSort(listings, keyword)).toEqual([]);
    const newest = { ...defaultFilters(), q: 'najnowsze' };
    expect(applyFiltersAndSort(listings, newest).map((l) => l.id)).toEqual(['olx-c']);
  });

  it('filters demo data by city like live data (but keeps everything for city=all)', () => {
    const demo = getDemoListings();
    const waw = applyFiltersAndSort(demo, { ...defaultFilters(), city: 'warszawa' });
    expect(waw.length).toBeGreaterThan(0);
    expect(waw.every((l) => l.city === 'Warszawa')).toBe(true);
    const all = applyFiltersAndSort(demo, { ...defaultFilters(), city: 'all' });
    expect(all.length).toBeGreaterThan(waw.length);
    expect(new Set(all.map((l) => l.city)).size).toBeGreaterThan(2);
  });

  it('filters by radius around the selected city and combines it with other filters', () => {
    const price = (total: number, basePrice: number): Listing['price'] => ({
      basePrice,
      total,
      extras: [],
      variable: [],
      allInclusive: false,
      status: 'base-only',
      notes: [],
      hasStructuredRent: false
    });
    const inRadius = [
      sample({ key: 'center', latitude: 52.2297, longitude: 21.0122, price: price(2000, 2000), basePrice: 2000 }),
      sample({ key: 'near', latitude: 52.25, longitude: 21.05, price: price(2500, 2500), basePrice: 2500 }),
      sample({ key: 'far', latitude: 52.3, longitude: 21.1, price: price(3000, 3000), basePrice: 3000 }),
      sample({ key: 'no-geo', latitude: null, longitude: null, price: price(2100, 2100), basePrice: 2100 })
    ];
    const fiveKm = applyFiltersAndSort(inRadius, { ...defaultFilters(), city: 'warszawa', radiusKm: 5 });
    expect(fiveKm.map((l) => l.id)).toEqual(['olx-center', 'olx-near']);
    const twelveKm = applyFiltersAndSort(inRadius, { ...defaultFilters(), city: 'warszawa', radiusKm: 12 });
    expect(twelveKm.map((l) => l.id)).toEqual(['olx-center', 'olx-near', 'olx-far']);
    // radius AND other criteria: priceMin 2600 leaves only the far listing within 12 km, none within 5 km
    expect(twelveKm.length).toBe(3);
    expect(applyFiltersAndSort(inRadius, { ...defaultFilters(), city: 'warszawa', radiusKm: 12, priceMin: 2600 }).map((l) => l.id)).toEqual(['olx-far']);
    expect(applyFiltersAndSort(inRadius, { ...defaultFilters(), city: 'warszawa', radiusKm: 5, priceMin: 2600 })).toEqual([]);
  });

  it('supports a custom town name and radius around its resolved centre', () => {
    const customId = customCityId('Testowo');
    const near = sample({ key: 't-near', city: 'Testowo', latitude: 52.1, longitude: 21.0 });
    const far = sample({ key: 't-far', city: 'Testowo', latitude: 52.2, longitude: 21.0 });
    const byName = applyFiltersAndSort([near, far], { ...defaultFilters(), city: customId });
    expect(byName.map((l) => l.id).sort()).toEqual(['olx-t-far', 'olx-t-near']);
    const resolved: City = { ...getCity(customId), center: { lat: 52.1, lon: 21.0 } };
    const circled = applyFiltersAndSort([near, far], { ...defaultFilters(), city: customId, radiusKm: 5 }, resolved);
    expect(circled.map((l) => l.id)).toEqual(['olx-t-near']);
    // without a resolved centre the circle cannot vouch for any listing with coordinates
    expect(applyFiltersAndSort([near, far], { ...defaultFilters(), city: customId, radiusKm: 5 })).toEqual([]);
  });

  it('radius keeps nearby offers beyond the selected city and city-only offers that match it', () => {
    const otherCityNearby = sample({
      key: 'other-city',
      city: 'Pruszków',
      district: null,
      latitude: 52.24,
      longitude: 21.02,
      address: {
        street: null,
        city: 'Pruszków',
        district: null,
        region: 'mazowieckie',
        precision: 'area',
        source: 'area',
        display: 'Pruszków'
      }
    });
    const cityOnly = sample({
      key: 'city-only',
      city: 'Warszawa',
      district: null,
      latitude: null,
      longitude: null,
      geoPrecision: null,
      address: {
        street: null,
        city: 'Warszawa',
        district: null,
        region: 'mazowieckie',
        precision: 'area',
        source: 'area',
        display: 'Warszawa'
      }
    });
    const cityOnlyOther = sample({
      key: 'city-only-other',
      city: 'Kraków',
      district: null,
      latitude: null,
      longitude: null,
      geoPrecision: null,
      address: {
        street: null,
        city: 'Kraków',
        district: null,
        region: 'małopolskie',
        precision: 'area',
        source: 'area',
        display: 'Kraków'
      }
    });
    const streetNoGeo = sample({
      key: 'street-no-geo',
      latitude: null,
      longitude: null,
      geoPrecision: null,
      address: {
        street: 'ul. Testowa',
        city: 'Warszawa',
        district: 'Śródmieście',
        region: 'mazowieckie',
        precision: 'approx',
        source: 'description',
        display: 'ul. Testowa, Śródmieście, Warszawa'
      }
    });
    const result = applyFiltersAndSort(
      [otherCityNearby, cityOnly, cityOnlyOther, streetNoGeo],
      { ...defaultFilters(), city: 'warszawa', radiusKm: 5 }
    );
    expect(result.map((l) => l.id).sort()).toEqual(['olx-city-only', 'olx-other-city']);
  });

  it('builds active filter chips and clears only filter options', () => {
    const f = { ...defaultFilters(), city: 'krakow', q: 'balkon', sort: 'newest' as const, priceMin: 2000, priceMax: 4000, areaMin: 30, rooms: [2, 3], sources: ['olx'] as ('olx' | 'otodom')[], privateOnly: true, page: 2 };
    expect(countActiveFilters(f)).toBe(5);
    expect(activeFilterChips(f).map((c) => c.key)).toEqual(['price', 'area', 'rooms', 'sources', 'privateOnly']);
    const cleared = clearFilterOptions(f);
    expect(cleared.city).toBe('krakow');
    expect(cleared.q).toBe('balkon');
    expect(cleared.sort).toBe('newest');
    expect(cleared.priceMin).toBeNull();
    expect(cleared.rooms).toEqual([]);
    expect(cleared.sources).toEqual(['olx', 'otodom']);
    expect(cleared.privateOnly).toBe(false);
    expect(cleared.radiusKm).toBeNull();
    expect(cleared.page).toBe(1);
  });

  it('counts and clears the radius filter chip', () => {
    const f = { ...defaultFilters(), city: 'warszawa', radiusKm: 8 };
    expect(countActiveFilters(f)).toBe(1);
    const chips = activeFilterChips(f);
    expect(chips.map((c) => c.key)).toEqual(['radius']);
    expect(chips[0].label).toContain('8 km');
    expect(chips[0].label).toContain('Warszawa');
    const removed = chips[0].remove(f);
    expect(removed.radiusKm).toBeNull();
    expect(removed.city).toBe('warszawa');
    expect(clearFilterOptions(f).radiusKm).toBeNull();
  });
});

describe('cross-listing dedupe', () => {
  it('merges the same flat from OLX and Otodom and keeps both original links', () => {
    const demo = getDemoListings();
    const result = mergeCrossListed(demo);
    expect(result.mergedCount).toBe(1);
    expect(result.listings.length).toBe(demo.length - 1);
    const merged = result.listings.find((l) => l.offers.length > 1);
    expect(merged).toBeTruthy();
    expect(merged!.offers.map((o) => o.source).sort()).toEqual(['olx', 'otodom']);
    expect(new Set(merged!.offers.map((o) => `${o.source}:${o.id}`)).size).toBe(2);
  });

  it('never merges two offers from the same source', () => {
    const a = getDemoListings()[0];
    const result = mergeCrossListed([a, { ...a }]);
    expect(result.mergedCount).toBe(0);
    expect(result.listings.length).toBe(2);
  });
});

describe('apartment guard', () => {
  it('rejects storage, parking, rooms, hostels, short-term and per-person ads', () => {
    expect(isLikelyApartment('Magazyn/Schowek/ komórka lokatorska/ powierzchnia 3,5 m²', 3.5)).toBe(false);
    expect(isLikelyApartment('Miejsce postojowe w garażu', 15)).toBe(false);
    expect(isLikelyApartment('Przytulny, umeblowany pokój w spokojnej okolicy', 20, 1200)).toBe(false);
    expect(isLikelyApartment('Wynajmę pokoje przy Rondzie ONZ', 45, 1200)).toBe(false);
    expect(isLikelyApartment('Аренда жилья Варшава Долгосрочно и Краткосрочно', 40, 1000)).toBe(false);
    expect(isLikelyApartment('Apartament japoński Bemowo | noc, weekend, studio', 30, 2000)).toBe(false);
    expect(isLikelyApartment('Duże mieszkanie pracownicze 95 m2', 95, 700)).toBe(false);
    expect(isLikelyApartment('Szukam współlokatora', 50, 2000)).toBe(false);
  });

  it('keeps normal apartment listings', () => {
    expect(isLikelyApartment('Kawalerka pet-friendly - Trojańska 16', 26, 1690)).toBe(true);
    expect(isLikelyApartment('Mieszkanie 2 pokoje z komórką lokatorską', 48, 3200)).toBe(true);
    expect(isLikelyApartment('2 pokoje | 47,6 m² | Białołęka | Balkon', 47.6, 2500)).toBe(true);
    expect(isLikelyApartment('Nowe 2 pokoje z balkonem, Wola', 43, 2900)).toBe(true);
  });
});

describe('demo fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns demo data with a clear flag when every source is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const out = await runSearch(defaultFilters());
    expect(out.isDemo).toBe(true);
    expect(out.warnings[0]).toContain('dane demonstracyjne');
    expect(out.sourceStatus.some((s) => s.source === 'demo' && s.state === 'ok')).toBe(true);
    expect(out.candidates.length).toBeGreaterThan(10);
    expect(out.candidates.every((l) => l.isDemo)).toBe(true);
    expect(out.candidates.some((l) => l.offers.length === 2)).toBe(true);
    expect(out.hasMore).toBe(false);
  });
});
