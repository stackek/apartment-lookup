import { afterEach, describe, expect, it, vi } from 'vitest';
import { geocodedTownFromNominatim, geocodePolishTown } from './geocode';
import { customCityId, getCity, resolveCity } from './cities';
import { buildOlxSearchUrl } from './olx';
import { buildOtodomSearchUrl } from './otodom';
import { defaultFilters } from './router';

const MYSLENICE_RESPONSE = [
  {
    place_id: 184610901,
    lat: '49.8346080',
    lon: '19.9384283',
    name: 'Myślenice',
    display_name: 'Myślenice, gmina Myślenice, powiat myślenicki, województwo małopolskie, Polska',
    address: {
      town: 'Myślenice',
      municipality: 'gmina Myślenice',
      county: 'powiat myślenicki',
      state: 'województwo małopolskie',
      country: 'Polska',
      country_code: 'pl'
    }
  }
];

describe('custom town geocoding', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('derives centre and portal paths from a Nominatim response', () => {
    const town = geocodedTownFromNominatim(MYSLENICE_RESPONSE, 'Myślenice');
    expect(town).toEqual({
      label: 'Myślenice',
      lat: 49.834608,
      lon: 19.9384283,
      olxPath: 'myslenice',
      otodomPath: 'malopolskie/myslenicki/myslenice/myslenice'
    });
    expect(geocodedTownFromNominatim([], 'Myślenice')).toBeNull();
    expect(geocodedTownFromNominatim([{ lat: 'x', lon: 'y' }], 'Myślenice')).toBeNull();
  });

  it('resolves a custom city through Nominatim and caches the result', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => MYSLENICE_RESPONSE });
    vi.stubGlobal('fetch', fetchMock);

    const city = await resolveCity(customCityId('Myślenice'));
    expect(city.isCustom).toBe(true);
    expect(city.center).toEqual({ lat: 49.834608, lon: 19.9384283 });
    expect(city.olxPath).toBe('myslenice');
    expect(city.otodomPath).toBe('malopolskie/myslenicki/myslenice/myslenice');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, opts] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).toContain('nominatim.openstreetmap.org/search');
    expect(String(calledUrl)).toContain('q=My%C5%9Blenice');
    expect(opts).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });

    await resolveCity(customCityId('Myślenice'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('builds portal search URLs for a resolved custom town', () => {
    const filters = { ...defaultFilters(), city: customCityId('Myślenice') };
    const town = geocodedTownFromNominatim(MYSLENICE_RESPONSE, 'Myślenice')!;
    const resolved = {
      ...getCity(customCityId('Myślenice')),
      center: { lat: town.lat, lon: town.lon },
      olxPath: town.olxPath,
      otodomPath: town.otodomPath
    };
    expect(buildOlxSearchUrl(filters, 1, resolved)).toContain('/nieruchomosci/mieszkania/wynajem/myslenice/');
    const oto = buildOtodomSearchUrl(filters, 1, resolved);
    expect(oto.startsWith('https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie/malopolskie/myslenicki/myslenice/myslenice?')).toBe(true);
  });

  it('keeps the custom town searchable without coordinates when geocoding fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const city = await resolveCity(customCityId('Nieznana Miejscowość Testowa'));
    expect(city.center).toBeNull();
    expect(city.olxPath).toBe('nieznana-miejscowosc-testowa');
    expect(await geocodePolishTown('Nieznana Miejscowość Testowa')).toBeNull();
  });
});
