import { describe, expect, it } from 'vitest';
import { defaultFilters } from './router';
import { getCity } from './cities';
import { buildOlxSearchUrl } from './olx';
import { buildOtodomSearchUrl } from './otodom';
import { OLX_RADIUS_STEPS, OTODOM_RADIUS_STEPS, radiusSearchScope } from './format';

describe('portal radius search scope', () => {
  it('maps requested radius to the next supported portal bucket and widens above the maximum', () => {
    expect(radiusSearchScope(0, OLX_RADIUS_STEPS)).toBeNull();
    expect(radiusSearchScope(1, OLX_RADIUS_STEPS)).toEqual({ bucket: 2, widen: false });
    expect(radiusSearchScope(12, OLX_RADIUS_STEPS)).toEqual({ bucket: 15, widen: false });
    expect(radiusSearchScope(100, OLX_RADIUS_STEPS)).toEqual({ bucket: 100, widen: false });
    expect(radiusSearchScope(500, OLX_RADIUS_STEPS)).toEqual({ bucket: 100, widen: true });
    expect(radiusSearchScope(12, OTODOM_RADIUS_STEPS)).toEqual({ bucket: 15, widen: false });
    expect(radiusSearchScope(75, OTODOM_RADIUS_STEPS)).toEqual({ bucket: 75, widen: false });
    expect(radiusSearchScope(500, OTODOM_RADIUS_STEPS)).toEqual({ bucket: 75, widen: true });
  });

  it('asks OLX for surrounding area and widens maximal radius to all of Poland', () => {
    const city = getCity('warszawa');
    const nearby = buildOlxSearchUrl({ ...defaultFilters(), radiusKm: 12 }, 1, city);
    expect(nearby.startsWith('https://www.olx.pl/nieruchomosci/mieszkania/wynajem/warszawa/?')).toBe(true);
    expect(new URL(nearby).searchParams.get('search[dist]')).toBe('15');

    const maximal = buildOlxSearchUrl({ ...defaultFilters(), radiusKm: 500 }, 1, city);
    expect(maximal.startsWith('https://www.olx.pl/nieruchomosci/mieszkania/wynajem/?')).toBe(true);
    expect(new URL(maximal).searchParams.get('search[dist]')).toBeNull();
    expect(maximal).not.toContain('/warszawa/');

    const noRadius = buildOlxSearchUrl({ ...defaultFilters() }, 1, city);
    expect(new URL(noRadius).searchParams.get('search[dist]')).toBeNull();
  });

  it('asks Otodom for surrounding area and widens beyond its radius maximum', () => {
    const city = getCity('warszawa');
    const nearby = buildOtodomSearchUrl({ ...defaultFilters(), radiusKm: 12 }, 1, city);
    expect(nearby.startsWith('https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie/mazowieckie/warszawa?')).toBe(true);
    expect(new URL(nearby).searchParams.get('distanceRadius')).toBe('15');

    const large = buildOtodomSearchUrl({ ...defaultFilters(), radiusKm: 80 }, 1, city);
    expect(large.startsWith('https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie?')).toBe(true);
    expect(new URL(large).searchParams.get('distanceRadius')).toBeNull();

    const noRadius = buildOtodomSearchUrl({ ...defaultFilters() }, 1, city);
    expect(new URL(noRadius).searchParams.get('distanceRadius')).toBeNull();
  });
});
