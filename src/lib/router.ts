import type { CityId, Route, SearchFilters, SortKey, SourceId } from './types';
import { DEFAULT_CITY_ID, parseCityId } from './cities';
import { clamp, parseOptionalNumber, parseRadiusKm } from './format';

export const ALL_SOURCES: SourceId[] = ['olx', 'otodom'];
export const MAX_PAGES = 5;
export const MAX_PAGE_SIZE_FILTER = 10;
export const FAVORITES_HASH = '#/ulubione';

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'price_asc', label: 'Cena łączna: od najniższej' },
  { value: 'price_desc', label: 'Cena łączna: od najwyższej' },
  { value: 'ppm_asc', label: 'Cena za m²: od najniższej' },
  { value: 'distance_asc', label: 'Najbliżej centrum miasta' },
  { value: 'district_asc', label: 'Lokalizacja: dzielnica A–Z' },
  { value: 'area_desc', label: 'Powierzchnia: od największej' },
  { value: 'area_asc', label: 'Powierzchnia: od najmniejszej' },
  { value: 'newest', label: 'Najnowsze ogłoszenia' }
];

export const SORT_KEYS = new Set<SortKey>(SORT_OPTIONS.map((s) => s.value));

export function sortLabel(sort: SortKey): string {
  return SORT_OPTIONS.find((s) => s.value === sort)?.label ?? SORT_OPTIONS[0].label;
}

export function defaultFilters(): SearchFilters {
  return {
    city: DEFAULT_CITY_ID,
    q: '',
    sort: 'price_asc',
    priceMin: null,
    priceMax: null,
    areaMin: null,
    areaMax: null,
    rooms: [],
    sources: ['olx', 'otodom'],
    privateOnly: false,
    radiusKm: null,
    page: 1
  };
}

export function effectiveSort(sort: SortKey, cityId: CityId, centerExists: boolean): SortKey {
  if (sort === 'distance_asc' && !centerExists) return 'district_asc';
  return sort;
}

function normalizedSources(raw: string | null): SourceId[] {
  if (!raw) return ['olx', 'otodom'];
  const set = new Set(raw.split(',').map((s) => s.trim().toLowerCase()));
  const list = ALL_SOURCES.filter((s) => set.has(s));
  return list.length ? list : [...ALL_SOURCES];
}

function normalizeRange(min: number | null, max: number | null): [number | null, number | null] {
  if (min != null && max != null && min > max) return [max, min];
  return [min, max];
}

export function parseSearchParams(params: URLSearchParams): SearchFilters {
  const city = parseCityId(params.get('city')) ?? DEFAULT_CITY_ID;

  let sort = (params.get('sort') ?? 'price_asc') as SortKey;
  if (!SORT_KEYS.has(sort)) sort = 'price_asc';
  if (sort === 'distance_asc' && city === 'all') sort = 'district_asc';

  const radiusRaw = parseRadiusKm(params.get('radius'));
  const radiusKm = city === 'all' ? null : radiusRaw;

  let [priceMin, priceMax] = normalizeRange(
    parseOptionalNumber(params.get('pmin')),
    parseOptionalNumber(params.get('pmax'))
  );
  priceMin = priceMin != null ? clamp(priceMin, 0, 1000000) : null;
  priceMax = priceMax != null ? clamp(priceMax, 0, 1000000) : null;
  let [areaMin, areaMax] = normalizeRange(parseOptionalNumber(params.get('amin')), parseOptionalNumber(params.get('amax')));
  areaMin = areaMin != null ? clamp(areaMin, 0, 10000) : null;
  areaMax = areaMax != null ? clamp(areaMax, 0, 10000) : null;

  const roomsRaw = params.get('rooms') ?? '';
  const rooms = [...new Set(roomsRaw.split(',').map((s) => Number.parseInt(s.trim(), 10)))]
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 4)
    .sort((a, b) => a - b);

  const sources = normalizedSources(params.get('src'));
  const ownRaw = params.get('own');
  const privateOnly = ownRaw === '1' || ownRaw === 'true';
  const pageRaw = Number.parseInt(params.get('page') ?? '1', 10);
  const page = Number.isFinite(pageRaw) ? clamp(pageRaw, 1, MAX_PAGES) : 1;
  const q = (params.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 90);

  return { city, q, sort, priceMin, priceMax, areaMin, areaMax, rooms, sources, privateOnly, radiusKm, page };
}

export function buildSearchHash(filters: SearchFilters): string {
  const defaults = defaultFilters();
  const params = new URLSearchParams();
  params.set('city', filters.city);
  if (filters.q.trim()) params.set('q', filters.q.trim());
  params.set('sort', filters.sort);
  if (filters.priceMin != null) params.set('pmin', String(filters.priceMin));
  if (filters.priceMax != null) params.set('pmax', String(filters.priceMax));
  if (filters.areaMin != null) params.set('amin', String(filters.areaMin));
  if (filters.areaMax != null) params.set('amax', String(filters.areaMax));
  if (filters.rooms.length) params.set('rooms', filters.rooms.slice().sort((a, b) => a - b).join(','));
  if (filters.radiusKm != null && filters.radiusKm > 0 && filters.city !== 'all') {
    params.set('radius', String(filters.radiusKm));
  }
  const srcKey = filters.sources.slice().sort().join(',');
  if (srcKey !== defaults.sources.slice().sort().join(',')) params.set('src', srcKey);
  if (filters.privateOnly) params.set('own', '1');
  if (filters.page > 1) params.set('page', String(clamp(filters.page, 1, MAX_PAGES)));
  return `#/szukaj?${params.toString().replace(/%2C/g, ',')}`;
}

export function buildOfferHash(source: SourceId, id: string, canonicalUrl: string, backHash?: string | null): string {
  let hash = `#/oferta/${source}/${encodeURIComponent(id)}?u=${encodeURIComponent(canonicalUrl)}`;
  if (backHash && (backHash.startsWith('#/szukaj') || backHash === FAVORITES_HASH)) {
    hash += `&back=${encodeURIComponent(backHash)}`;
  }
  return hash;
}

/** Clean share link for an offer inside the app (no back/search state). */
export function buildCleanOfferHash(source: SourceId, id: string, canonicalUrl: string): string {
  return buildOfferHash(source, id, canonicalUrl);
}

export function parseHash(hash: string): Route {
  const raw = (hash || '').replace(/^#/, '');
  if (!raw || raw === '/') return { name: 'search', filters: defaultFilters(), explicit: false };
  const qIndex = raw.indexOf('?');
  const path = qIndex >= 0 ? raw.slice(0, qIndex) : raw;
  const query = qIndex >= 0 ? raw.slice(qIndex + 1) : '';
  const params = new URLSearchParams(query);

  if (path === '/ulubione' || path === '/ulubione/') {
    return { name: 'favorites' };
  }
  if (path === '/szukaj' || path === '/szukaj/' || path === '') {
    return { name: 'search', filters: parseSearchParams(params), explicit: path.startsWith('/szukaj') };
  }
  const offerMatch = /^\/oferta\/(olx|otodom)\/([^/]+)\/?$/.exec(path);
  if (offerMatch) {
    const source = offerMatch[1] as SourceId;
    let id = offerMatch[2];
    try {
      id = decodeURIComponent(id);
    } catch {
      /* keep raw */
    }
    const u = params.get('u');
    let url: string | null = null;
    if (u) {
      try {
        const parsed = new URL(u);
        const allowedHost = source === 'olx' ? 'www.olx.pl' : 'www.otodom.pl';
        if (parsed.protocol === 'https:' && parsed.hostname === allowedHost) {
          parsed.search = '';
          parsed.hash = '';
          url = parsed.toString();
        }
      } catch {
        url = null;
      }
    }
    const backRaw = params.get('back');
    const back =
      backRaw && (backRaw.startsWith('#/szukaj') || backRaw === FAVORITES_HASH) ? backRaw : null;
    return { name: 'offer', source, id, url, back };
  }
  return { name: 'search', filters: defaultFilters(), explicit: false };
}

/** Key that triggers a new fetch. privateOnly is local-only and deliberately excluded. */
export function searchFetchKey(filters: SearchFilters): string {
  return JSON.stringify({
    city: filters.city,
    q: filters.q.trim().toLowerCase(),
    sort: filters.sort,
    priceMin: filters.priceMin,
    priceMax: filters.priceMax,
    areaMin: filters.areaMin,
    areaMax: filters.areaMax,
    rooms: filters.rooms.slice().sort((a, b) => a - b),
    sources: filters.sources.slice().sort(),
    radiusKm: filters.city === 'all' ? null : filters.radiusKm,
    page: filters.page
  });
}

export function searchSourceKey(filters: SearchFilters): string {
  return JSON.stringify({
    city: filters.city,
    q: filters.q.trim().toLowerCase(),
    sort: filters.sort,
    priceMin: filters.priceMin,
    priceMax: filters.priceMax,
    areaMin: filters.areaMin,
    areaMax: filters.areaMax,
    rooms: filters.rooms.slice().sort((a, b) => a - b),
    sources: filters.sources.slice().sort(),
    radiusKm: filters.city === 'all' ? null : filters.radiusKm
  });
}

export function absoluteUrlForHash(hash: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}${hash}`;
}
