import type { City, Listing, SearchFilters } from './types';
import { getCity } from './cities';
import { canonicalOfferUrl, cleanText, htmlToText, isLikelyApartment, searchableText } from './text';
import { parsePriceBreakdown } from './cost';
import { extractAddress } from './address';
import { extractEmails, extractPhones, hasMaskedPhone } from './contacts';
import { OTODOM_RADIUS_STEPS, radiusSearchScope, round2 } from './format';
import { fetchOtodomHtml } from './transport';
import { getCachedOtodomDetail, setCachedOtodomDetail } from './storage';

/* ------------------------------- URL builder ------------------------------ */

const ROOMS_ENUM: Record<number, string[]> = {
  1: ['ONE'],
  2: ['TWO'],
  3: ['THREE'],
  4: ['FOUR', 'FIVE']
};

const ROOM_TO_NUM: Record<string, number> = {
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
  SIX: 6,
  SEVEN: 7,
  EIGHT: 8,
  NINE: 9,
  TEN: 10,
  STUDIO: 1
};

const FLOOR_WORDS: Record<string, number> = {
  GROUND: 0,
  FIRST: 1,
  SECOND: 2,
  THIRD: 3,
  FOURTH: 4,
  FIFTH: 5,
  SIXTH: 6,
  SEVENTH: 7,
  EIGHTH: 8,
  NINTH: 9,
  TENTH: 10,
  ELEVENTH: 11,
  TWELFTH: 12
};

export function buildOtodomSearchUrl(filters: SearchFilters, page = filters.page, cityOverride?: City): string {
  const city = cityOverride ?? getCity(filters.city);
  const radiusScope =
    city.id === 'all' ? null : radiusSearchScope(filters.radiusKm, OTODOM_RADIUS_STEPS);
  // The selected city is the centre pin; radius search extends beyond its boundary.
  const path = radiusScope?.widen ? '' : city.otodomPath;
  const base = `https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie${path ? `/${path}` : ''}`;
  const params = new URLSearchParams();
  params.set('limit', '24');
  if (page > 1) params.set('page', String(page));
  if (radiusScope && !radiusScope.widen && city.otodomPath) {
    params.set('distanceRadius', String(radiusScope.bucket));
  }

  if (filters.priceMin != null && filters.priceMin > 0) {
    params.set('priceMin', String(Math.max(1, Math.floor(filters.priceMin * 0.45))));
  }
  if (filters.priceMax != null && filters.priceMax > 0) params.set('priceMax', String(filters.priceMax));
  if (filters.areaMin != null && filters.areaMin > 0) params.set('areaMin', String(filters.areaMin));
  if (filters.areaMax != null && filters.areaMax > 0) params.set('areaMax', String(filters.areaMax));

  const roomValues = [...new Set(filters.rooms.slice().sort((a, b) => a - b).flatMap((r) => ROOMS_ENUM[r] ?? []))];
  if (roomValues.length) params.set('roomsNumber', `[${roomValues.join(',')}]`);

  let by: 'PRICE' | null = null;
  let direction: 'ASC' | 'DESC' = 'ASC';
  if (filters.sort === 'price_asc' || filters.sort === 'ppm_asc') {
    by = 'PRICE';
    direction = 'ASC';
  } else if (filters.sort === 'price_desc') {
    by = 'PRICE';
    direction = 'DESC';
  } else if (filters.priceMin != null && filters.sort !== 'newest') {
    by = 'PRICE';
    direction = 'ASC';
  }
  if (by) {
    params.set('by', by);
    params.set('direction', direction);
  }
  return `${base}?${params.toString()}`;
}

/* --------------------------------- helpers -------------------------------- */

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const s = v.replace(/\u00a0/g, '').replace(/\s/g, '').replace(',', '.').replace(/[^\d.]/g, '');
    if (!s) return null;
    const n = Number.parseFloat(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function rentNum(v: unknown): number | null {
  const n = num(v);
  return n != null && n > 1 ? round2(n) : null;
}

export function otodomFloorLabel(raw: unknown, enumFloor?: unknown): string | null {
  const rawStr = typeof raw === 'string' ? raw : '';
  const m = /^floor_(-?\d+)$/.exec(rawStr);
  if (m) {
    const n = Number(m[1]);
    if (n === -1) return 'Suterena';
    if (n === 0) return 'Parter';
    if (n >= 1 && n <= 10) return `${n}. piętro`;
    if (n === 17) return 'Poddasze';
    if (n > 10) return 'Powyżej 10. piętra';
  }
  if (rawStr === 'floor_higher_10') return 'Powyżej 10. piętra';
  const enumStr = typeof enumFloor === 'string' ? enumFloor.toUpperCase() : '';
  if (enumStr === 'GROUND') return 'Parter';
  if (enumStr === 'BASEMENT' || enumStr === 'CELLAR') return 'Suterena';
  if (enumStr === 'ATTIC') return 'Poddasze';
  if (enumStr === 'HIGHER_10') return 'Powyżej 10. piętra';
  if (FLOOR_WORDS[enumStr] != null) {
    const n = FLOOR_WORDS[enumStr];
    return n === 0 ? 'Parter' : `${n}. piętro`;
  }
  if (rawStr && !rawStr.startsWith('floor_')) return rawStr;
  return null;
}

function reverseLocations(ad: any): { city: string | null; district: string | null; region: string | null } {
  const locs: any[] = ad?.location?.reverseGeocoding?.locations ?? [];
  let city: string | null = null;
  let district: string | null = null;
  let region: string | null = null;
  for (const l of locs) {
    if (l.locationLevel === 'city_or_village' && !city) city = l.name ?? null;
    else if (l.locationLevel === 'district' && !district) district = l.name ?? null;
    else if (l.locationLevel === 'voivodeship' && !region) region = l.name ?? null;
  }
  return { city, district, region };
}

function cleanImages(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  const out: string[] = [];
  for (const entry of images) {
    const raw = typeof entry === 'string' ? entry : entry?.url;
    if (typeof raw === 'string' && /^https?:\/\//.test(raw)) out.push(raw);
    if (out.length >= 12) break;
  }
  return out;
}

const EXTRA_LABELS: Record<string, string> = {
  balcony: 'Balkon',
  terrace: 'Taras',
  lift: 'Winda',
  garage: 'Garaż',
  basement: 'Piwnica',
  garden: 'Ogród',
  air_conditioning: 'Klimatyzacja',
  usable_room: 'Pomieszczenie gospodarcze',
  garage_underground: 'Garaż podziemny',
  parking_space: 'Miejsce postojowe',
  entryphone: 'Domofon',
  monitoring: 'Monitoring',
  furniture: 'Umeblowane',
  washing_machine: 'Pralka',
  dishwasher: 'Zmywarka',
  fridge: 'Lodówka',
  stove: 'Kuchenka',
  oven: 'Piekarnik',
  tv: 'TV'
};

const HEATING_LABELS: Record<string, string> = {
  urban: 'Ogrzewanie miejskie',
  gas: 'Ogrzewanie gazowe',
  electric: 'Ogrzewanie elektryczne',
  oil: 'Ogrzewanie olejowe',
  coal: 'Ogrzewanie węglowe',
  biomass: 'Ogrzewanie biomasą',
  heat_pump: 'Pompa ciepła',
  fireplace: 'Kominek'
};

function otodomHighlights(attributes: Record<string, unknown> | undefined, buildYear?: unknown): string[] {
  const out: string[] = [];
  const add = (label: string | undefined) => {
    if (label && !out.includes(label)) out.push(label);
  };
  const extras = Array.isArray(attributes?.extras_types) ? (attributes!.extras_types as string[]) : [];
  const equipment = Array.isArray(attributes?.equipment_types) ? (attributes!.equipment_types as string[]) : [];
  const security = Array.isArray(attributes?.security_types) ? (attributes!.security_types as string[]) : [];
  for (const key of [...extras, ...equipment, ...security]) add(EXTRA_LABELS[key]);
  const heating = typeof attributes?.heating === 'string' ? attributes.heating : '';
  if (heating) add(HEATING_LABELS[heating]);
  const year = buildYear ?? attributes?.build_year;
  if (year && /^\d{4}$/.test(String(year))) add(`Rok budowy: ${year}`);
  return out.slice(0, 10);
}

/* -------------------------------- search data ------------------------------ */

export interface OtodomSearchItem {
  id: string;
  slug: string;
  title: string;
  url: string;
  basePrice: number;
  rentPrice: number | null;
  area: number | null;
  rooms: number | null;
  floor: string | null;
  createdAt: string | null;
  isPrivate: boolean;
  advertiserType: string;
  images: string[];
  city: string;
  district: string | null;
  region: string | null;
  street: string | null;
  streetNumber: string | null;
  agencyName: string | null;
}

export interface OtodomDetailRaw {
  id: string;
  slug: string;
  title: string;
  url: string;
  description: string;
  street: string | null;
  streetNumber: string | null;
  city: string | null;
  district: string | null;
  region: string | null;
  lat: number | null;
  lon: number | null;
  basePrice: number | null;
  rentPrice: number | null;
  area: number | null;
  rooms: number | null;
  floor: string | null;
  createdAt: string | null;
  contactName: string | null;
  contactType: string | null;
  agencyName: string | null;
  agencyAddress: string | null;
  images: string[];
  highlights: string[];
}

export function extractNextData(html: string): any {
  const m = /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('Nie znaleziono danych Otodom w odpowiedzi.');
  return JSON.parse(m[1]);
}

function slugFromSearchItem(it: any): string {
  if (typeof it.slug === 'string' && it.slug) return it.slug;
  const href = typeof it.href === 'string' ? it.href : '';
  const m = /\/ad\/([^/?#]+)/.exec(href);
  if (m) return m[1];
  return String(it.id);
}

function mapSearchItem(it: any): OtodomSearchItem | null {
  const id = it?.id != null ? String(it.id) : '';
  if (!id) return null;
  const basePrice = num(it.totalPrice?.value);
  const currency = it.totalPrice?.currency ?? 'PLN';
  if (basePrice == null || basePrice <= 0 || currency !== 'PLN' || it.hidePrice) return null;
  const slug = slugFromSearchItem(it);
  const loc = reverseLocations(it);
  const streetObj = it.location?.address?.street;
  const street = typeof streetObj?.name === 'string' ? streetObj.name : null;
  const streetNumber = streetObj?.number != null ? String(streetObj.number) : null;
  const isPrivate = Boolean(it.isPrivateOwner) || ['private', 'private_person'].includes(String(it.extendedAdvertiserType ?? ''));
  const area = num(it.areaInSquareMeters);
  if (!isLikelyApartment(cleanText(String(it.title ?? '')), area, basePrice)) return null;
  return {
    id,
    slug,
    title: cleanText(String(it.title ?? 'Mieszkanie na wynajem')),
    url: `https://www.otodom.pl/pl/oferta/${slug}`,
    basePrice: round2(basePrice),
    rentPrice: rentNum(it.rentPrice?.value),
    area,
    rooms: ROOM_TO_NUM[String(it.roomsNumber ?? '').toUpperCase()] ?? null,
    floor: otodomFloorLabel(null, it.floorNumber),
    createdAt: it.dateCreated ?? it.createdAtFirst ?? null,
    isPrivate,
    advertiserType: String(it.extendedAdvertiserType ?? ''),
    images: cleanImages(it.images),
    city: loc.city ?? '',
    district: loc.district,
    region: loc.region,
    street,
    streetNumber,
    agencyName: it.agency?.name ?? it.advertOwner?.name ?? null
  };
}

export interface OtodomParsedSearch {
  items: OtodomSearchItem[];
  totalAvailable: number;
  totalPages: number;
  pageNumber: number;
  promotedCount: number;
  itemsPerPage: number;
}

export function parseOtodomSearchHtml(html: string): OtodomParsedSearch {
  const data = extractNextData(html);
  const sa = data?.props?.pageProps?.data?.searchAds;
  if (!sa || !Array.isArray(sa.items)) throw new Error('Nieoczekiwana struktura danych Otodom.');
  const items: OtodomSearchItem[] = [];
  let promotedCount = 0;
  const seen = new Set<string>();
  for (const raw of sa.items) {
    if (raw?.isPromoted || raw?.showPremiumTile) promotedCount++;
    const mapped = mapSearchItem(raw);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    items.push(mapped);
  }
  return {
    items,
    totalAvailable: Number(sa.pagination?.totalItems ?? items.length),
    totalPages: Number(sa.pagination?.totalPages ?? 1),
    pageNumber: Number(sa.pagination?.currentPage ?? 1),
    promotedCount,
    itemsPerPage: Number(sa.pagination?.itemsPerPage ?? 24)
  };
}

/* -------------------------------- detail data ------------------------------ */

export function parseOtodomDetailHtml(html: string): OtodomDetailRaw {
  const data = extractNextData(html);
  const pp = data?.props?.pageProps;
  const ad = pp?.ad;
  if (!ad) throw new Error('Nie znaleziono szczegółów oferty Otodom.');
  const chars = new Map<string, any>((ad.characteristics ?? []).map((c: any) => [c.key, c]));
  const attrs = (ad.attributes ?? {}) as Record<string, unknown>;
  const loc = reverseLocations(ad);
  const streetObj = ad.location?.address?.street;
  const coords = ad.location?.coordinates;
  const contact = ad.contactDetails ?? pp?.contactDetails ?? ad.owner ?? {};
  const agency = ad.agency ?? (ad.owner?.type === 'agency' ? ad.owner : null);
  const id = String(ad.id ?? '');
  const slug = typeof ad.slug === 'string' && ad.slug ? ad.slug : (/\/oferta\/([^/?#]+)/.exec(String(ad.url ?? ''))?.[1] ?? id);
  const url = typeof ad.url === 'string' && ad.url.startsWith('http') ? canonicalOfferUrl(ad.url) : `https://www.otodom.pl/pl/oferta/${slug}`;
  const basePrice = num(chars.get('price')?.value) ?? num(ad.price?.value);
  const rentPrice = rentNum(chars.get('rent')?.value) ?? rentNum(ad.rentPrice?.value);
  const area = num(chars.get('m')?.value) ?? num(ad.areaInSquareMeters);
  const roomsNum = num(chars.get('rooms_num')?.value);
  const floorRaw = chars.get('floor_no')?.value ?? ad.floorNumber;
  const lat = num(coords?.latitude);
  const lon = num(coords?.longitude);
  const description = htmlToText(ad.description ?? pp?.unifiedAd?.description ?? '');
  return {
    id,
    slug,
    title: cleanText(String(ad.title ?? '')),
    url,
    description,
    street: typeof streetObj?.name === 'string' ? streetObj.name : null,
    streetNumber: streetObj?.number != null ? String(streetObj.number) : null,
    city: loc.city,
    district: loc.district,
    region: loc.region,
    lat,
    lon,
    basePrice: basePrice != null ? round2(basePrice) : null,
    rentPrice,
    area,
    rooms: roomsNum != null ? Math.round(roomsNum) : null,
    floor: otodomFloorLabel(floorRaw, ad.floorNumber),
    createdAt: ad.createdAt ?? ad.createdAtFirst ?? null,
    contactName: typeof contact?.name === 'string' ? contact.name : null,
    contactType: typeof contact?.type === 'string' ? contact.type : null,
    agencyName: typeof agency?.name === 'string' ? agency.name : null,
    agencyAddress: typeof agency?.address === 'string' ? agency.address : null,
    images: cleanImages(ad.images),
    highlights: otodomHighlights(attrs, chars.get('build_year')?.value)
  };
}

export function buildOtodomListing(item: OtodomSearchItem, detail: OtodomDetailRaw | null): Listing {
  const description = detail?.description ?? '';
  const structuredRent = detail?.rentPrice ?? item.rentPrice ?? null;
  const area = item.area ?? detail?.area ?? null;
  const rooms = item.rooms ?? detail?.rooms ?? null;
  const city = item.city || detail?.city || '';
  const district = item.district ?? detail?.district ?? null;
  const region = item.region ?? detail?.region ?? null;
  const title = item.title || detail?.title || 'Mieszkanie na wynajem';
  const isPrivate = item.isPrivate || detail?.contactType === 'private';
  const street = detail?.street ?? item.street;
  const streetNumber = detail?.streetNumber ?? item.streetNumber;
  const address = extractAddress({ title, description, structuredStreet: street, structuredNumber: streetNumber, city, district, region });
  const price = parsePriceBreakdown({ basePrice: item.basePrice, description, structuredRent, plain: true });
  const phones = extractPhones(`${title}\n${description}`);
  const emails = extractEmails(description);
  const lat = detail?.lat ?? null;
  const lon = detail?.lon ?? null;
  const hasCoords = lat != null && lon != null;
  const images = detail?.images?.length ? detail.images : item.images;
  const highlights = detail?.highlights ?? [];

  return {
    id: `otodom-${item.id}`,
    source: 'otodom',
    sourceId: item.id,
    title,
    url: item.url,
    offers: [{ source: 'otodom', id: item.id, url: item.url }],
    description,
    basePrice: item.basePrice,
    rentPrice: structuredRent,
    currency: 'PLN',
    price,
    area,
    rooms,
    floor: item.floor ?? detail?.floor ?? null,
    latitude: hasCoords ? lat : null,
    longitude: hasCoords ? lon : null,
    geoPrecision: hasCoords ? 'exact' : null,
    address,
    city,
    district,
    region,
    isPrivate,
    contacts: {
      name: detail?.contactName || detail?.agencyName || item.agencyName || null,
      sellerType: isPrivate ? 'private' : 'agency',
      phones: phones.slice(0, 2),
      emails: emails.slice(0, 2),
      phoneMasked: hasMaskedPhone(description),
      phoneOnPortal: true
    },
    images,
    createdAt: item.createdAt ?? detail?.createdAt ?? null,
    refreshedAt: null,
    highlights,
    enriched: detail != null,
    pricePerM2: area && area > 0 ? round2(price.total / area) : null,
    searchText: searchableText([title, description, address.display, city, district, region, highlights.join(' '), item.agencyName])
  };
}

export function buildOtodomStandaloneListing(detail: OtodomDetailRaw): Listing {
  if (detail.basePrice == null || detail.basePrice <= 0) throw new Error('Ogłoszenie nie podaje ceny najmu.');
  if (!isLikelyApartment(detail.title || 'Mieszkanie', detail.area, detail.basePrice)) throw new Error('To ogłoszenie nie dotyczy mieszkania.');
  const slug = detail.slug || detail.id;
  const url = detail.url || `https://www.otodom.pl/pl/oferta/${slug}`;
  const item: OtodomSearchItem = {
    id: detail.id || slug,
    slug,
    title: detail.title || 'Mieszkanie na wynajem',
    url,
    basePrice: detail.basePrice,
    rentPrice: detail.rentPrice,
    area: detail.area,
    rooms: detail.rooms,
    floor: detail.floor,
    createdAt: detail.createdAt,
    isPrivate: detail.contactType === 'private',
    advertiserType: detail.contactType ?? '',
    images: detail.images,
    city: detail.city ?? '',
    district: detail.district,
    region: detail.region,
    street: detail.street,
    streetNumber: detail.streetNumber,
    agencyName: detail.agencyName
  };
  return buildOtodomListing(item, detail);
}

/* --------------------------------- network -------------------------------- */

export async function fetchOtodomSearchPage(
  filters: SearchFilters,
  page: number,
  signal?: AbortSignal,
  city?: City
): Promise<OtodomParsedSearch & { relayId: string }> {
  const url = buildOtodomSearchUrl(filters, page, city);
  const { text, relayId } = await fetchOtodomHtml(url, signal, 15000);
  return { ...parseOtodomSearchHtml(text), relayId };
}

export async function fetchOtodomDetailRaw(slug: string, signal?: AbortSignal): Promise<{ detail: OtodomDetailRaw; relayId: string }> {
  const url = `https://www.otodom.pl/pl/oferta/${slug}`;
  const { text, relayId } = await fetchOtodomHtml(url, signal, 10000);
  return { detail: parseOtodomDetailHtml(text), relayId };
}

export interface EnrichResult {
  listing: Listing;
  failed: boolean;
  error?: string;
}

/** Enrich one search item with cached or freshly fetched Otodom details. */
export async function enrichOtodomItem(item: OtodomSearchItem, signal?: AbortSignal): Promise<EnrichResult> {
  const cached = getCachedOtodomDetail(item.slug);
  if (cached) return { listing: buildOtodomListing(item, cached), failed: false };
  try {
    const { detail } = await fetchOtodomDetailRaw(item.slug, signal);
    setCachedOtodomDetail(item.slug, detail);
    return { listing: buildOtodomListing(item, detail), failed: false };
  } catch (e) {
    if (signal?.aborted) throw e;
    return {
      listing: buildOtodomListing(item, null),
      failed: true,
      error: e instanceof Error ? e.message : 'Nie udało się pobrać opisu.'
    };
  }
}

/** Load a full offer from a canonical Otodom offer URL (used by direct share links). */
export async function fetchOtodomOfferByUrl(url: string, signal?: AbortSignal): Promise<{ listing: Listing; relayId: string }> {
  const canonical = canonicalOfferUrl(url);
  const { text, relayId } = await fetchOtodomHtml(canonical, signal, 12000);
  const detail = parseOtodomDetailHtml(text);
  setCachedOtodomDetail(detail.slug, detail);
  return { listing: buildOtodomStandaloneListing(detail), relayId };
}

/** Load a full offer from a canonical OLX offer URL (used by direct share links). */
export async function fetchOtodomOfferBySlug(slug: string, signal?: AbortSignal): Promise<{ listing: Listing; relayId: string }> {
  return fetchOtodomOfferByUrl(`https://www.otodom.pl/pl/oferta/${slug}`, signal);
}
