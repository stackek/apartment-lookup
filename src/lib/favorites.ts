import type { Listing, SourceId } from './types';
import { canonicalOfferUrl } from './text';

/** First-party cookie names; one cookie per favourite so entries can be removed independently. */
export const FAVORITE_COOKIE_PREFIX = 'klucz_fav_';
export const FAVORITE_COOKIE_MAX_AGE_S = 2 * 365 * 24 * 60 * 60;
export const MAX_FAVORITES = 24;
const MAX_COOKIE_VALUE_LENGTH = 3800;

export interface FavoriteOffer {
  source: SourceId;
  sourceId: string;
  url: string;
  title: string;
  address: string;
  totalPrice: number;
  area: number | null;
  rooms: number | null;
  image: string | null;
  savedAt: number;
}

interface EncodedFavorite {
  v: 1;
  s: SourceId;
  i: string;
  u: string;
  t: string;
  a: string;
  p: number;
  ar?: number;
  r?: number;
  img?: string;
  ts: number;
}

export interface SaveFavoriteResult {
  ok: boolean;
  favorite?: FavoriteOffer;
  reason?: 'limit' | 'cookie';
}

export function favoriteKey(source: SourceId, sourceId: string): string {
  return `${source}:${sourceId}`;
}

function allowedOfferUrl(source: SourceId, raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = source === 'olx' ? 'www.olx.pl' : 'www.otodom.pl';
    return parsed.hostname === host;
  } catch {
    return false;
  }
}

function allowedImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function trimText(value: string, max: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

export function favoriteFromListing(listing: Listing, savedAt = Date.now()): FavoriteOffer {
  const rawImage = listing.images[0];
  const image = rawImage && rawImage.length <= 500 && allowedImageUrl(rawImage) ? rawImage : null;
  return {
    source: listing.source,
    sourceId: String(listing.sourceId),
    url: canonicalOfferUrl(listing.url),
    title: trimText(listing.title || 'Mieszkanie na wynajem', 160),
    address: trimText(listing.address.display || listing.city || '', 160),
    totalPrice: Number.isFinite(listing.price.total) ? listing.price.total : listing.basePrice,
    area: listing.area,
    rooms: listing.rooms,
    image,
    savedAt
  };
}

function cookieName(source: SourceId, sourceId: string): string {
  return `${FAVORITE_COOKIE_PREFIX}${source}_${encodeURIComponent(sourceId)}`;
}

function cookieSuffix(maxAge: number): string {
  let suffix = `; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
  if (maxAge > 0) {
    suffix += `; Expires=${new Date(Date.now() + maxAge * 1000).toUTCString()}`;
  } else {
    suffix += '; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
  }
  if (typeof location !== 'undefined' && location.protocol === 'https:') suffix += '; Secure';
  return suffix;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const prefix = `${name}=`;
    for (const part of (document.cookie || '').split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) return trimmed.slice(prefix.length);
    }
  } catch {
    /* cookie access can be blocked */
  }
  return null;
}

function writeCookie(name: string, value: string, maxAge: number): boolean {
  if (typeof document === 'undefined') return false;
  try {
    document.cookie = `${name}=${value}${cookieSuffix(maxAge)}`;
    return maxAge === 0 ? readCookie(name) == null : readCookie(name) === value;
  } catch {
    return false;
  }
}

function encodeRecord(favorite: FavoriteOffer, includeImage: boolean): string {
  const record: EncodedFavorite = {
    v: 1,
    s: favorite.source,
    i: favorite.sourceId,
    u: favorite.url,
    t: favorite.title,
    a: favorite.address,
    p: favorite.totalPrice,
    ...(favorite.area != null ? { ar: favorite.area } : {}),
    ...(favorite.rooms != null ? { r: favorite.rooms } : {}),
    ...(includeImage && favorite.image ? { img: favorite.image } : {}),
    ts: favorite.savedAt
  };
  return encodeURIComponent(JSON.stringify(record));
}

function encodeFavorite(favorite: FavoriteOffer): string | null {
  let value = encodeRecord(favorite, true);
  if (value.length > MAX_COOKIE_VALUE_LENGTH) value = encodeRecord(favorite, false);
  return value.length <= MAX_COOKIE_VALUE_LENGTH ? value : null;
}

function decodeRecord(raw: string): FavoriteOffer | null {
  try {
    const record = JSON.parse(decodeURIComponent(raw)) as Partial<EncodedFavorite>;
    if (!record || record.v !== 1) return null;
    if (record.s !== 'olx' && record.s !== 'otodom') return null;
    if (typeof record.i !== 'string' || !record.i || record.i.length > 200) return null;
    if (typeof record.u !== 'string' || !allowedOfferUrl(record.s, record.u)) return null;
    if (typeof record.t !== 'string' || !record.t.trim()) return null;
    if (typeof record.a !== 'string') return null;
    if (typeof record.p !== 'number' || !Number.isFinite(record.p) || record.p < 0) return null;
    if (typeof record.ts !== 'number' || !Number.isFinite(record.ts)) return null;
    const image =
      typeof record.img === 'string' && record.img.length <= 500 && allowedImageUrl(record.img) ? record.img : null;
    const area =
      typeof record.ar === 'number' && Number.isFinite(record.ar) && record.ar > 0 ? record.ar : null;
    const rooms =
      typeof record.r === 'number' && Number.isInteger(record.r) && record.r >= 1 && record.r <= 20
        ? record.r
        : null;
    return {
      source: record.s,
      sourceId: record.i,
      url: record.u,
      title: trimText(record.t, 160),
      address: trimText(record.a, 160),
      totalPrice: record.p,
      area,
      rooms,
      image,
      savedAt: record.ts
    };
  } catch {
    return null;
  }
}

/** Read all valid favourites from persistent cookies, newest first. */
export function loadFavorites(): FavoriteOffer[] {
  if (typeof document === 'undefined') return [];
  const found: FavoriteOffer[] = [];
  const seen = new Set<string>();
  try {
    for (const part of (document.cookie || '').split(';')) {
      const trimmed = part.trim();
      if (!trimmed.startsWith(FAVORITE_COOKIE_PREFIX)) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 0) continue;
      const favorite = decodeRecord(trimmed.slice(eq + 1));
      if (!favorite) continue;
      const key = favoriteKey(favorite.source, favorite.sourceId);
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(favorite);
    }
  } catch {
    /* cookie access can be blocked */
  }
  return found.sort((a, b) => b.savedAt - a.savedAt);
}

/** Persist one favourite as a long-lived first-party cookie. */
export function saveFavorite(listing: Listing, savedAt = Date.now()): SaveFavoriteResult {
  const favorite = favoriteFromListing(listing, savedAt);
  const existing = loadFavorites();
  const key = favoriteKey(favorite.source, favorite.sourceId);
  if (!existing.some((item) => favoriteKey(item.source, item.sourceId) === key) && existing.length >= MAX_FAVORITES) {
    return { ok: false, reason: 'limit' };
  }
  const value = encodeFavorite(favorite);
  if (!value) return { ok: false, reason: 'cookie' };
  if (!writeCookie(cookieName(favorite.source, favorite.sourceId), value, FAVORITE_COOKIE_MAX_AGE_S)) {
    return { ok: false, reason: 'cookie' };
  }
  return { ok: true, favorite };
}

export function removeFavorite(source: SourceId, sourceId: string): boolean {
  return writeCookie(cookieName(source, sourceId), '', 0);
}

/** Clear only Klucz favourite cookies; leaves unrelated cookies on the host untouched. */
export function clearFavorites(): void {
  if (typeof document === 'undefined') return;
  try {
    const names: string[] = [];
    for (const part of (document.cookie || '').split(';')) {
      const trimmed = part.trim();
      if (!trimmed.startsWith(FAVORITE_COOKIE_PREFIX)) continue;
      const eq = trimmed.indexOf('=');
      if (eq > 0) names.push(trimmed.slice(0, eq));
    }
    for (const name of names) writeCookie(name, '', 0);
  } catch {
    /* cookie access can be blocked */
  }
}
