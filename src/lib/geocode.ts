import type { GeocodedTown } from './types';
import { slugify } from './text';
import { getCachedTownGeocode, setCachedTownGeocode } from './storage';

/**
 * Geocoding for user-entered towns only. Predefined cities carry their own centre
 * and portal paths; custom towns are resolved once through OpenStreetMap Nominatim
 * and cached locally (30 days) so radius filtering and distance sorting work.
 */

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_TIMEOUT_MS = 9000;
const memory = new Map<string, GeocodedTown>();

function cleanAdmin(value: string | null, prefixes: RegExp[]): string | null {
  if (!value) return null;
  let out = value.trim();
  for (const re of prefixes) out = out.replace(re, '');
  return out.trim() || null;
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

/** Parse a Nominatim `search` JSON response into the data needed for searching a town. */
export function geocodedTownFromNominatim(data: unknown, fallbackLabel: string): GeocodedTown | null {
  if (!Array.isArray(data)) return null;
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const lat = Number(rec.lat);
    const lon = Number(rec.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const addr = (rec.address && typeof rec.address === 'object' ? rec.address : {}) as Record<string, unknown>;
    const label =
      pickString(addr, ['city', 'town', 'village', 'municipality', 'hamlet']) ??
      pickString(rec, ['name']) ??
      fallbackLabel.trim();
    const state = cleanAdmin(pickString(addr, ['state', 'region', 'province']), [
      /^wojew[oó]dztwo\s+/i,
      /^woj\.?\s+/i
    ]);
    const county = cleanAdmin(pickString(addr, ['county']), [/^powiat\s+/i, /^pow\.?\s+/i]);
    const municipality = cleanAdmin(pickString(addr, ['municipality', 'city_district']), [/^gmina\s+/i, /^gm\.?\s+/i]);

    const regionSlug = slugify(state ?? '');
    const countySlug = slugify(county ?? '');
    const municipalitySlug = slugify(municipality ?? '');
    const townSlug = slugify(label);
    const olxPath = slugify(fallbackLabel) || townSlug;
    let otodomPath = '';
    if (regionSlug && townSlug) {
      const parts = [regionSlug, countySlug, municipalitySlug, townSlug].filter(Boolean);
      otodomPath = parts.join('/');
    }
    return { label, lat, lon, olxPath, otodomPath };
  }
  return null;
}

/** Resolve a Polish town name through Nominatim (memory + localStorage cache, 30 days). */
export async function geocodePolishTown(label: string, signal?: AbortSignal): Promise<GeocodedTown | null> {
  const clean = label.replace(/\s+/g, ' ').trim();
  const key = slugify(clean);
  if (!clean || !key) return null;
  const mem = memory.get(key);
  if (mem) return mem;
  const cached = getCachedTownGeocode(key);
  if (cached) {
    memory.set(key, cached);
    return cached;
  }

  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    limit: '1',
    countrycodes: 'pl',
    'accept-language': 'pl',
    q: clean
  });
  const url = `${NOMINATIM_URL}?${params.toString()}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), NOMINATIM_TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    const town = geocodedTownFromNominatim(data, clean);
    if (town) {
      memory.set(key, town);
      setCachedTownGeocode(key, town);
    }
    return town;
  } catch {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
