import type { City, CityId } from './types';
import { norm, slugify } from './text';
import { geocodePolishTown } from './geocode';

export const CUSTOM_CITY_PREFIX = 'custom:';
const MAX_CITY_LABEL_LENGTH = 60;

export const CITIES: City[] = [
  {
    id: 'warszawa',
    label: 'Warszawa',
    locative: 'w Warszawie',
    genitive: 'Warszawy',
    olxPath: 'warszawa',
    otodomPath: 'mazowieckie/warszawa',
    center: { lat: 52.2297, lon: 21.0122 }
  },
  {
    id: 'krakow',
    label: 'Kraków',
    locative: 'w Krakowie',
    genitive: 'Krakowa',
    olxPath: 'krakow',
    otodomPath: 'malopolskie/krakow',
    center: { lat: 50.0614, lon: 19.9366 }
  },
  {
    id: 'wroclaw',
    label: 'Wrocław',
    locative: 'we Wrocławiu',
    genitive: 'Wrocławia',
    olxPath: 'wroclaw',
    otodomPath: 'dolnoslaskie/wroclaw',
    center: { lat: 51.1079, lon: 17.0385 }
  },
  {
    id: 'lodz',
    label: 'Łódź',
    locative: 'w Łodzi',
    genitive: 'Łodzi',
    olxPath: 'lodz',
    otodomPath: 'lodzkie/lodz',
    center: { lat: 51.7592, lon: 19.455 }
  },
  {
    id: 'poznan',
    label: 'Poznań',
    locative: 'w Poznaniu',
    genitive: 'Poznania',
    olxPath: 'poznan',
    otodomPath: 'wielkopolskie/poznan',
    center: { lat: 52.4064, lon: 16.9252 }
  },
  {
    id: 'gdansk',
    label: 'Gdańsk',
    locative: 'w Gdańsku',
    genitive: 'Gdańska',
    olxPath: 'gdansk',
    otodomPath: 'pomorskie/gdansk',
    center: { lat: 54.352, lon: 18.6466 }
  },
  {
    id: 'szczecin',
    label: 'Szczecin',
    locative: 'w Szczecinie',
    genitive: 'Szczecina',
    olxPath: 'szczecin',
    otodomPath: 'zachodniopomorskie/szczecin',
    center: { lat: 53.4285, lon: 14.5528 }
  },
  {
    id: 'lublin',
    label: 'Lublin',
    locative: 'w Lublinie',
    genitive: 'Lublina',
    olxPath: 'lublin',
    otodomPath: 'lubelskie/lublin',
    center: { lat: 51.2465, lon: 22.5684 }
  },
  {
    id: 'katowice',
    label: 'Katowice',
    locative: 'w Katowicach',
    genitive: 'Katowic',
    olxPath: 'katowice',
    otodomPath: 'slaskie/katowice',
    center: { lat: 50.2649, lon: 19.0238 }
  },
  {
    id: 'bialystok',
    label: 'Białystok',
    locative: 'w Białymstoku',
    genitive: 'Białegostoku',
    olxPath: 'bialystok',
    otodomPath: 'podlaskie/bialystok',
    center: { lat: 53.1325, lon: 23.1688 }
  },
  {
    id: 'gdynia',
    label: 'Gdynia',
    locative: 'w Gdyni',
    genitive: 'Gdyni',
    olxPath: 'gdynia',
    otodomPath: 'pomorskie/gdynia',
    center: { lat: 54.5189, lon: 18.5305 }
  },
  {
    id: 'rzeszow',
    label: 'Rzeszów',
    locative: 'w Rzeszowie',
    genitive: 'Rzeszowa',
    olxPath: 'rzeszow',
    otodomPath: 'podkarpackie/rzeszow',
    center: { lat: 50.0412, lon: 21.9991 }
  },
  {
    id: 'all',
    label: 'Cała Polska',
    locative: 'w całej Polsce',
    genitive: 'całej Polski',
    olxPath: '',
    otodomPath: '',
    center: null
  }
];

export const DEFAULT_CITY_ID: CityId = 'warszawa';

const byId = new Map(CITIES.map((c) => [c.id, c]));

export function getCity(id: CityId | null | undefined): City {
  const key = id ?? '';
  const known = byId.get(key);
  if (known) return known;
  if (isCustomCityId(key)) {
    const label = customCityLabel(key);
    if (label) {
      const cid = customCityId(label);
      return resolvedCustom.get(cid) ?? buildCustomCity(cid, titleCaseCity(label));
    }
  }
  return byId.get(DEFAULT_CITY_ID)!;
}

export function isCityId(id: string): boolean {
  return byId.has(id);
}

export function isCustomCityId(id: string): boolean {
  return id.startsWith(CUSTOM_CITY_PREFIX);
}

function cleanCityLabel(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CITY_LABEL_LENGTH);
}

function titleCaseCity(label: string): string {
  return label.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** Build a stable id for a user-entered town (display label kept inside the id). */
export function customCityId(label: string): CityId {
  return `${CUSTOM_CITY_PREFIX}${titleCaseCity(cleanCityLabel(label))}`;
}

export function customCityLabel(id: CityId): string {
  return isCustomCityId(id) ? cleanCityLabel(id.slice(CUSTOM_CITY_PREFIX.length)) : '';
}

/** Accept predefined ids or `custom:<label>` from URL/search params; unknown ids -> null. */
export function parseCityId(raw: string | null | undefined): CityId | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (isCityId(trimmed)) return trimmed;
  if (isCustomCityId(trimmed)) {
    const label = customCityLabel(trimmed);
    return label ? customCityId(label) : null;
  }
  return null;
}

/** Resolve a typed city/town input to a predefined city or a custom town id. */
export function resolveCityIdFromInput(input: string, fallbackId: CityId = DEFAULT_CITY_ID): CityId {
  const clean = cleanCityLabel(input);
  if (!clean) return fallbackId;
  const key = norm(clean);
  if (key === 'all' || key === 'cala polska' || key === 'calapolska') return 'all';
  const match = CITIES.find((c) => norm(c.label) === key || norm(c.id) === key || (c.olxPath && c.olxPath === key));
  if (match) return match.id;
  return customCityId(clean);
}

const resolvedCustom = new Map<string, City>();

function buildCustomCity(id: CityId, label: string): City {
  return {
    id,
    label,
    locative: `w ${label}`,
    genitive: label,
    olxPath: slugify(label),
    otodomPath: '',
    center: null,
    isCustom: true
  };
}

/**
 * Resolve a city id to full City data. Predefined cities are immediate; custom towns
 * are geocoded once (OpenStreetMap Nominatim) to get their centre and portal paths.
 */
export async function resolveCity(id: CityId, signal?: AbortSignal): Promise<City> {
  const known = byId.get(id);
  if (known) return known;
  if (!isCustomCityId(id)) return byId.get(DEFAULT_CITY_ID)!;
  const label = customCityLabel(id);
  if (!label) return byId.get(DEFAULT_CITY_ID)!;
  const cid = customCityId(label);
  const existing = resolvedCustom.get(cid);
  if (existing?.center) return existing;

  const base = buildCustomCity(cid, titleCaseCity(label));
  const geo = await geocodePolishTown(label, signal);
  if (!geo) return existing ?? base;
  const city: City = {
    ...base,
    label: geo.label || base.label,
    olxPath: geo.olxPath || base.olxPath,
    otodomPath: geo.otodomPath,
    center: { lat: geo.lat, lon: geo.lon }
  };
  resolvedCustom.set(cid, city);
  return city;
}

/** Find a curated city by its display name (used for embedded maps on offer pages). */
export function cityFromName(name: string | null | undefined): City {
  if (!name) return getCity('all');
  const key = name.trim().toLowerCase();
  const direct = byId.get(key);
  if (direct) return direct;
  const normalized = norm(name);
  const found = CITIES.find((c) => norm(c.label) === normalized || c.olxPath === normalized);
  if (found) return found;
  for (const custom of resolvedCustom.values()) {
    if (norm(custom.label) === normalized) return custom;
  }
  return getCity('all');
}
