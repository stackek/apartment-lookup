import type { City, Listing, SearchFilters } from './types';
import { getCity } from './cities';
import { canonicalOfferUrl, cleanText, htmlToText, isLikelyApartment, searchableText } from './text';
import { parsePriceBreakdown } from './cost';
import { extractAddress } from './address';
import { extractEmails, extractPhones, hasMaskedPhone } from './contacts';
import { OLX_RADIUS_STEPS, radiusSearchScope, round2 } from './format';
import { SourceFetchError, fetchOlxHtml } from './transport';
import { extractOlxState, olxStateDiagnostics } from './olx-state';

export { extractOlxState };

/* ------------------------------- URL builder ------------------------------ */

const ROOMS_TO_OLX: Record<number, string> = { 1: 'one', 2: 'two', 3: 'three', 4: 'four' };

export function buildOlxSearchUrl(filters: SearchFilters, page = filters.page, cityOverride?: City): string {
  const city = cityOverride ?? getCity(filters.city);
  const radiusScope =
    city.id === 'all' ? null : radiusSearchScope(filters.radiusKm, OLX_RADIUS_STEPS);
  // With a radius the chosen city is only the centre pin. Ask OLX for the surrounding area;
  // radii beyond OLX's maximum widen the query to all of Poland and are filtered locally.
  const path = radiusScope?.widen ? '' : city.olxPath;
  const base = `https://www.olx.pl/nieruchomosci/mieszkania/wynajem/${path ? `${path}/` : ''}`;
  const params = new URLSearchParams();
  if (page > 1) params.set('page', String(page));
  if (radiusScope && !radiusScope.widen && city.olxPath) {
    params.set('search[dist]', String(radiusScope.bucket));
  }
  const q = filters.q.trim();
  if (q) params.set('q', q);

  let order: string | null = null;
  if (filters.sort === 'price_asc' || filters.sort === 'ppm_asc') order = 'filter_float_price:asc';
  else if (filters.sort === 'price_desc') order = 'filter_float_price:desc';
  else if (filters.sort === 'newest') order = 'created_at:desc';
  else if (filters.priceMin != null) order = 'filter_float_price:asc';
  if (order) params.set('search[order]', order);

  if (filters.priceMin != null && filters.priceMin > 0) {
    // Fees can make the true price much higher than the list price: query a relaxed lower bound
    // and apply the exact filter after parsing descriptions.
    params.set('search[filter_float_price:from]', String(Math.max(1, Math.floor(filters.priceMin * 0.45))));
  }
  if (filters.priceMax != null && filters.priceMax > 0) params.set('search[filter_float_price:to]', String(filters.priceMax));
  if (filters.areaMin != null && filters.areaMin > 0) params.set('search[filter_float_m:from]', String(filters.areaMin));
  if (filters.areaMax != null && filters.areaMax > 0) params.set('search[filter_float_m:to]', String(filters.areaMax));

  filters.rooms
    .filter((r) => ROOMS_TO_OLX[r])
    .forEach((r, i) => params.set(`search[filter_enum_rooms][${i}]`, ROOMS_TO_OLX[r]));

  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

/* --------------------------------- parsing -------------------------------- */

interface OlxParam {
  key: string;
  name?: string;
  value?: string | number | null;
  normalizedValue?: string | number | string[] | null;
}

export interface OlxRawAd {
  id: number | string;
  title?: string;
  description?: string;
  url?: string;
  map?: { lat?: number; lon?: number; radius?: number; show_detailed?: boolean } | null;
  price?: {
    budget?: boolean;
    free?: boolean;
    exchange?: boolean;
    displayValue?: string;
    regularPrice?: { value?: number; currencyCode?: string } | null;
  } | null;
  params?: OlxParam[];
  location?: {
    cityName?: string;
    regionName?: string;
    districtName?: string;
    pathName?: string;
  } | null;
  contact?: { name?: string; phone?: boolean; chat?: boolean } | null;
  user?: { name?: string; company_name?: string } | null;
  createdTime?: string;
  lastRefreshTime?: string;
  isBusiness?: boolean;
  isPromoted?: boolean;
  photos?: string[];
  [key: string]: unknown;
}

function parseOlxState(html: string): any {
  try {
    return extractOlxState(html);
  } catch (e) {
    throw new SourceFetchError('olx', 'Nie znaleziono danych OLX w odpowiedzi.', olxStateDiagnostics(html));
  }
}

function numericValue(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v == null) return null;
  const s = String(v).replace(',', '.').replace(/[^\d.]/g, '');
  if (!s) return null;
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function olxRooms(param: OlxParam | undefined): number | null {
  if (!param) return null;
  const nv = String(param.normalizedValue ?? '').toLowerCase();
  const map: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  if (map[nv]) return map[nv];
  const val = String(param.value ?? '');
  if (/kawaler/i.test(val)) return 1;
  const m = /\d+/.exec(val);
  return m ? Number(m[0]) : null;
}

export function olxFloorLabel(param: OlxParam | undefined): string | null {
  if (!param) return null;
  const nv = String(param.normalizedValue ?? '').toLowerCase();
  const val = String(param.value ?? '').trim();
  const nvNum = /^floor_(-?\d+)$/.exec(nv);
  if (nvNum) {
    const n = Number(nvNum[1]);
    if (n === -1) return 'Suterena';
    if (n === 0) return 'Parter';
    if (n >= 1 && n <= 10) return `${n}. piętro`;
    if (n === 17) return 'Poddasze';
    if (n > 10) return 'Powyżej 10. piętra';
  }
  const low = val.toLowerCase();
  if (low.includes('parter')) return 'Parter';
  if (low.includes('suterena')) return 'Suterena';
  if (low.includes('poddasze')) return 'Poddasze';
  if (low.includes('powyżej 10')) return 'Powyżej 10. piętra';
  const m = /\d+/.exec(val);
  if (m) {
    const n = Number(m[0]);
    if (n === 0) return 'Parter';
    return n > 10 ? 'Powyżej 10. piętra' : `${n}. piętro`;
  }
  return val || null;
}

function cleanPhotoUrls(urls: unknown): string[] {
  if (!Array.isArray(urls)) return [];
  return urls
    .filter((u): u is string => typeof u === 'string' && /^https?:\/\//.test(u))
    .map((u) => u.replace('apollo.olxcdn.com:443', 'apollo.olxcdn.com'))
    .slice(0, 12);
}

export function mapOlxAd(raw: OlxRawAd): Listing | null {
  const priceObj = raw.price;
  const basePrice = numericValue(priceObj?.regularPrice?.value);
  if (!priceObj || priceObj.free || priceObj.budget || priceObj.exchange || basePrice == null || basePrice <= 0) return null;
  const currency = priceObj.regularPrice?.currencyCode ?? 'PLN';
  if (currency !== 'PLN') return null;
  const rawUrl = typeof raw.url === 'string' ? raw.url : '';
  if (!rawUrl) return null;
  const url = canonicalOfferUrl(rawUrl);
  const id = String(raw.id);
  const title = cleanText(raw.title ?? 'Mieszkanie na wynajem');
  const description = htmlToText(raw.description ?? '');
  const params = new Map((raw.params ?? []).map((p) => [p.key, p]));
  const area = numericValue(params.get('m')?.normalizedValue ?? params.get('m')?.value);
  const rooms = olxRooms(params.get('rooms'));
  const floor = olxFloorLabel(params.get('floor_select'));
  const rentParam = params.get('rent');
  const rentPriceRaw = numericValue(rentParam?.normalizedValue ?? rentParam?.value);
  const structuredRent = rentPriceRaw != null && rentPriceRaw > 0 ? round2(rentPriceRaw) : null;
  if (!isLikelyApartment(title, area, basePrice)) return null;
  const furniture = params.get('furniture')?.value ?? null;
  const parking = params.get('parking')?.value ?? null;
  const pets = params.get('pets')?.value ?? null;
  const lift = params.get('winda')?.value ?? null;
  const builtType = params.get('builttype')?.value ?? null;
  const heating = params.get('heating')?.value ?? null;

  const city = raw.location?.cityName ?? '';
  const district = raw.location?.districtName ?? null;
  const region = raw.location?.regionName ?? null;
  const lat = typeof raw.map?.lat === 'number' && Number.isFinite(raw.map.lat) ? raw.map.lat : null;
  const lon = typeof raw.map?.lon === 'number' && Number.isFinite(raw.map.lon) ? raw.map.lon : null;
  const hasCoords = lat != null && lon != null;
  const geoPrecision: Listing['geoPrecision'] = hasCoords ? (raw.map?.show_detailed ? 'exact' : 'approx') : null;

  const isPrivate = !raw.isBusiness;
  const contactName = raw.contact?.name || raw.user?.name || raw.user?.company_name || null;
  const phones = extractPhones(`${title}\n${description}`);
  const emails = extractEmails(description);
  const price = parsePriceBreakdown({ basePrice: round2(basePrice), description, structuredRent, structuredSource: 'olx', plain: true });
  const address = extractAddress({ title, description, city, district, region });

  const highlights: string[] = [];
  if (/tak|yes/i.test(String(furniture ?? ''))) highlights.push('Umeblowane');
  if (/tak|yes/i.test(String(lift ?? ''))) highlights.push('Winda');
  if (parking && !/brak|nie/i.test(String(parking))) highlights.push('Parking');
  if (/tak|yes/i.test(String(pets ?? ''))) highlights.push('Zwierzęta OK');
  if (builtType) highlights.push(String(builtType));
  if (heating) highlights.push(`Ogrzewanie: ${String(heating)}`);

  const listing: Listing = {
    id: `olx-${id}`,
    source: 'olx',
    sourceId: id,
    title,
    url,
    offers: [{ source: 'olx', id, url }],
    description,
    basePrice: round2(basePrice),
    rentPrice: structuredRent,
    currency: 'PLN',
    price,
    area,
    rooms,
    floor,
    latitude: lat,
    longitude: lon,
    geoPrecision,
    address,
    city,
    district,
    region,
    isPrivate,
    contacts: {
      name: contactName,
      sellerType: raw.isBusiness ? 'agency' : 'private',
      phones: phones.slice(0, 2),
      emails: emails.slice(0, 2),
      phoneMasked: hasMaskedPhone(description),
      phoneOnPortal: Boolean(raw.contact?.phone)
    },
    images: cleanPhotoUrls(raw.photos),
    createdAt: raw.createdTime ?? null,
    refreshedAt: raw.lastRefreshTime ?? null,
    highlights: highlights.slice(0, 6),
    enriched: true,
    pricePerM2: area && area > 0 ? round2(price.total / area) : null,
    searchText: searchableText([title, description, address.display, city, district, region, highlights.join(' ')])
  };
  return listing;
}

export interface OlxParsedSearch {
  listings: Listing[];
  totalAvailable: number;
  totalPages: number;
  pageNumber: number;
  promotedCount: number;
}

export function parseOlxSearchHtml(html: string): OlxParsedSearch {
  const state = parseOlxState(html);
  const listingNode = state?.listing?.listing;
  if (!listingNode || !Array.isArray(listingNode.ads)) {
    throw new SourceFetchError('olx', 'Nieoczekiwana struktura danych OLX.', olxStateDiagnostics(html));
  }
  const ads = listingNode.ads as OlxRawAd[];
  const promoted = new Set<number>(Array.isArray(listingNode.metaData?.promoted) ? listingNode.metaData.promoted : []);
  let promotedCount = 0;
  const listings: Listing[] = [];
  const seen = new Set<string>();
  ads.forEach((ad, index) => {
    const isPromoted = Boolean(ad.isPromoted) || promoted.has(index) || (ad as { searchReason?: string }).searchReason === 'promoted';
    if (isPromoted) promotedCount++;
    const mapped = mapOlxAd(ad);
    if (!mapped) return;
    if (seen.has(mapped.id)) return;
    seen.add(mapped.id);
    listings.push(mapped);
  });
  return {
    listings,
    totalAvailable: Number(listingNode.visibleElements ?? listingNode.totalElements ?? listings.length),
    totalPages: Number(listingNode.totalPages ?? 1),
    pageNumber: Number(listingNode.pageNumber ?? 0) + 1,
    promotedCount
  };
}

export function parseOlxDetailHtml(html: string): Listing {
  const state = parseOlxState(html);
  const ad = state?.ad?.ad as OlxRawAd | undefined;
  if (!ad) throw new SourceFetchError('olx', 'Nie znaleziono szczegółów oferty OLX.', olxStateDiagnostics(html));
  const mapped = mapOlxAd(ad);
  if (!mapped) throw new Error('Oferta OLX jest niedostępna lub nie ma ceny.');
  return mapped;
}

export async function fetchOlxSearchPage(
  filters: SearchFilters,
  page: number,
  signal?: AbortSignal,
  city?: City
): Promise<OlxParsedSearch & { relayId: string }> {
  const url = buildOlxSearchUrl(filters, page, city);
  const { text, relayId } = await fetchOlxHtml(url, signal);
  try {
    return { ...parseOlxSearchHtml(text), relayId };
  } catch (e) {
    if (e instanceof SourceFetchError) e.attempts.unshift(`Pobrano przez: ${relayId}`);
    throw e;
  }
}

export async function fetchOlxDetail(url: string, signal?: AbortSignal): Promise<{ listing: Listing; relayId: string }> {
  const canonical = canonicalOfferUrl(url);
  const { text, relayId } = await fetchOlxHtml(canonical, signal);
  try {
    return { listing: parseOlxDetailHtml(text), relayId };
  } catch (e) {
    if (e instanceof SourceFetchError) e.attempts.unshift(`Pobrano przez: ${relayId}`);
    throw e;
  }
}
