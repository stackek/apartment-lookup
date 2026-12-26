import type { GeocodedTown } from './types';
import type { OtodomDetailRaw } from './otodom';

export const STORAGE_PREFIX = 'klucz:';
const THEME_KEY = `${STORAGE_PREFIX}theme`;
const DETAIL_PREFIX = `${STORAGE_PREFIX}otodom-detail:`;
const DETAIL_INDEX_KEY = `${STORAGE_PREFIX}otodom-detail-index`;
const DETAIL_TTL_MS = 3 * 60 * 60 * 1000;
const DETAIL_MAX_ENTRIES = 140;
const GEOCODE_PREFIX = `${STORAGE_PREFIX}city-geocode:`;
const GEOCODE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function safeGet(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    globalThis.localStorage?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemove(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    /* ignore */
  }
}

/* ------------------------------- theme ---------------------------------- */

export type ThemePref = 'light' | 'dark' | null;

export function loadThemePref(): ThemePref {
  const v = safeGet(THEME_KEY);
  return v === 'light' || v === 'dark' ? v : null;
}

export function saveThemePref(theme: 'light' | 'dark' | null): void {
  if (theme == null) safeRemove(THEME_KEY);
  else safeSet(THEME_KEY, theme);
}

/* --------------------------- Otodom detail cache -------------------------- */

interface DetailCacheEntry {
  t: number;
  d: OtodomDetailRaw;
}

type DetailIndex = Record<string, number>;

function readIndex(): DetailIndex {
  try {
    const raw = safeGet(DETAIL_INDEX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as DetailIndex;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeIndex(index: DetailIndex): void {
  safeSet(DETAIL_INDEX_KEY, JSON.stringify(index));
}

export function getCachedOtodomDetail(slug: string): OtodomDetailRaw | null {
  try {
    const raw = safeGet(DETAIL_PREFIX + slug);
    if (!raw) return null;
    const entry = JSON.parse(raw) as DetailCacheEntry;
    if (!entry || typeof entry.t !== 'number' || !entry.d) return null;
    if (Date.now() - entry.t > DETAIL_TTL_MS) {
      safeRemove(DETAIL_PREFIX + slug);
      return null;
    }
    return entry.d;
  } catch {
    return null;
  }
}

export function setCachedOtodomDetail(slug: string, detail: OtodomDetailRaw): void {
  const entry: DetailCacheEntry = { t: Date.now(), d: detail };
  if (!safeSet(DETAIL_PREFIX + slug, JSON.stringify(entry))) return;
  try {
    const index = readIndex();
    index[slug] = entry.t;
    const slugs = Object.keys(index);
    if (slugs.length > DETAIL_MAX_ENTRIES) {
      slugs.sort((a, b) => index[a] - index[b]);
      for (const old of slugs.slice(0, slugs.length - DETAIL_MAX_ENTRIES)) {
        safeRemove(DETAIL_PREFIX + old);
        delete index[old];
      }
    }
    writeIndex(index);
  } catch {
    /* ignore index errors */
  }
}

/** Remove all locally stored app data (theme, Otodom cache, geocoded towns, legacy keys). */
export function clearAppData(): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    for (const k of keys) storage.removeItem(k);
  } catch {
    /* ignore */
  }
}

/* ------------------------- custom town geocode cache ---------------------- */

interface TownCacheEntry {
  t: number;
  d: GeocodedTown;
}

export function getCachedTownGeocode(key: string): GeocodedTown | null {
  try {
    const raw = safeGet(GEOCODE_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as TownCacheEntry;
    if (!entry || typeof entry.t !== 'number' || !entry.d) return null;
    if (Date.now() - entry.t > GEOCODE_TTL_MS) {
      safeRemove(GEOCODE_PREFIX + key);
      return null;
    }
    return entry.d;
  } catch {
    return null;
  }
}

export function setCachedTownGeocode(key: string, town: GeocodedTown): void {
  const entry: TownCacheEntry = { t: Date.now(), d: town };
  safeSet(GEOCODE_PREFIX + key, JSON.stringify(entry));
}

function countKeys(prefix: string): number {
  let n = 0;
  try {
    const storage = globalThis.localStorage;
    if (!storage) return 0;
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(prefix)) n++;
    }
  } catch {
    /* ignore */
  }
  return n;
}

export function getStorageSummary(): { cachedDetails: number; cachedTowns: number } {
  try {
    return { cachedDetails: Object.keys(readIndex()).length, cachedTowns: countKeys(GEOCODE_PREFIX) };
  } catch {
    return { cachedDetails: 0, cachedTowns: 0 };
  }
}
