import type { City, ChipAction, Listing, SearchFilters, SortKey, SourceId } from './types';
import { getCity } from './cities';
import { canonicalOfferUrl, diceCoefficient, norm, normalizeTitleForCompare } from './text';
import { formatArea, formatNumber, formatPLN, haversineKm, round2 } from './format';
import { effectiveSort } from './router';

const SOURCE_LABEL: Record<SourceId, string> = { olx: 'OLX', otodom: 'Otodom' };
export function sourceLabel(source: SourceId): string {
  return SOURCE_LABEL[source];
}

/* ------------------------------- filtering ------------------------------- */

export function filterListings(listings: Listing[], filters: SearchFilters, cityOverride?: City): Listing[] {
  const city = cityOverride ?? getCity(filters.city);
  const radiusKm = filters.radiusKm != null && filters.radiusKm > 0 ? filters.radiusKm : null;
  const radiusActive = radiusKm != null && city.id !== 'all';
  const tokens = norm(filters.q)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const selectedSources = filters.sources.length ? filters.sources : (['olx', 'otodom'] as SourceId[]);

  return listings.filter((l) => {
    if (radiusActive) {
      // The selected city is only the centre pin: any listing inside the circle passes,
      // even if its own city/district is different. Listings without coordinates are kept
      // only when the offer reveals just the selected city (no street/pin to measure).
      if (l.latitude != null && l.longitude != null) {
        if (!city.center || haversineKm(city.center.lat, city.center.lon, l.latitude, l.longitude) > radiusKm!) {
          return false;
        }
      } else {
        const wanted = norm(city.label);
        const listingCity = norm(l.city || l.address.city || '');
        const listingDistrict = norm(l.district ?? l.address.district ?? '');
        const onlySelectedCity = listingCity === wanted || listingDistrict.includes(wanted);
        if (l.address.precision !== 'area' || !onlySelectedCity) return false;
      }
    } else if (filters.city !== 'all') {
      const wanted = norm(city.label);
      const listingCity = norm(l.city || l.address.city || '');
      const listingDistrict = norm(l.district ?? l.address.district ?? '');
      if (listingCity !== wanted && !listingDistrict.includes(wanted)) return false;
    }
    if (!l.offers.some((o) => selectedSources.includes(o.source))) return false;
    if (filters.privateOnly && !l.isPrivate) return false;
    if (filters.priceMin != null && l.price.total < filters.priceMin) return false;
    if (filters.priceMax != null && l.price.total > filters.priceMax) return false;
    if (filters.areaMin != null && (l.area == null || l.area < filters.areaMin)) return false;
    if (filters.areaMax != null && (l.area == null || l.area > filters.areaMax)) return false;
    if (filters.rooms.length) {
      if (l.rooms == null) return false;
      const roomMatch = filters.rooms.some((r) => (r >= 4 ? l.rooms! >= 4 : l.rooms === r));
      if (!roomMatch) return false;
    }
    if (tokens.length) {
      for (const t of tokens) {
        if (!l.searchText.includes(t)) return false;
      }
    }
    return true;
  });
}

/* -------------------------------- sorting -------------------------------- */

function cmpNumber(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function safeTime(iso: string | null | undefined): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

export function distanceFromCenterKm(listing: Listing, city: City): number | null {
  if (!city.center || listing.latitude == null || listing.longitude == null) return null;
  return haversineKm(city.center.lat, city.center.lon, listing.latitude, listing.longitude);
}

function ensureAreaLast(a: number | null, b: number | null, dir: 'asc' | 'desc'): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return dir === 'asc' ? a - b : b - a;
}

export function sortListings(listings: Listing[], sort: SortKey, city: City): Listing[] {
  const eff = effectiveSort(sort, city.id, !!city.center);
  const arr = listings.slice();
  const tie = (a: Listing, b: Listing) => {
    // deterministic, and never based on promotion
    return a.price.total - b.price.total || a.basePrice - b.basePrice || (b.area ?? 0) - (a.area ?? 0) || a.id.localeCompare(b.id);
  };
  arr.sort((a, b) => {
    let c = 0;
    switch (eff) {
      case 'price_asc':
        c = cmpNumber(a.price.total, b.price.total);
        break;
      case 'price_desc':
        c = cmpNumber(b.price.total, a.price.total);
        break;
      case 'ppm_asc': {
        const pa = a.area && a.area > 0 ? a.price.total / a.area : Number.POSITIVE_INFINITY;
        const pb = b.area && b.area > 0 ? b.price.total / b.area : Number.POSITIVE_INFINITY;
        c = cmpNumber(pa, pb);
        break;
      }
      case 'area_desc':
        c = ensureAreaLast(a.area, b.area, 'desc');
        break;
      case 'area_asc':
        c = ensureAreaLast(a.area, b.area, 'asc');
        break;
      case 'newest':
        c = cmpNumber(safeTime(b.createdAt), safeTime(a.createdAt));
        break;
      case 'distance_asc': {
        const da = distanceFromCenterKm(a, city) ?? Number.POSITIVE_INFINITY;
        const db = distanceFromCenterKm(b, city) ?? Number.POSITIVE_INFINITY;
        c = cmpNumber(da, db);
        break;
      }
      case 'district_asc': {
        c = a.city.localeCompare(b.city, 'pl');
        if (c === 0) c = (a.district ?? '').localeCompare(b.district ?? '', 'pl');
        if (c === 0) c = (a.address.street ?? '').localeCompare(b.address.street ?? '', 'pl');
        break;
      }
      default:
        c = 0;
    }
    return c !== 0 ? c : tie(a, b);
  });
  return arr;
}

export function applyFiltersAndSort(listings: Listing[], filters: SearchFilters, cityOverride?: City): Listing[] {
  const city = cityOverride ?? getCity(filters.city);
  return sortListings(filterListings(listings, filters, city), filters.sort, city);
}

/* --------------------------- cross-list dedupe ---------------------------- */

function priceClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(20, Math.max(a, b) * 0.02);
}

function isCrossSourceDuplicate(a: Listing, b: Listing): boolean {
  if (a.source === b.source) return false;
  if (norm(a.city) !== norm(b.city)) return false;
  if (a.area == null || b.area == null || Math.abs(a.area - b.area) > 0.2) return false;
  if (!priceClose(a.price.total, b.price.total)) return false;
  const titleA = normalizeTitleForCompare(a.title);
  const titleB = normalizeTitleForCompare(b.title);
  const titleSim = diceCoefficient(titleA, titleB);
  if (titleSim >= 0.66) return true;
  const streetA = a.address.street ? norm(a.address.street) : '';
  const streetB = b.address.street ? norm(b.address.street) : '';
  return Boolean(streetA && streetB && streetA === streetB && titleSim >= 0.35);
}

function mergeListings(a: Listing, b: Listing): Listing {
  // Prefer the richer listing (exact location/description), otherwise the first one.
  const aScore = (a.enriched ? 2 : 0) + (a.geoPrecision === 'exact' ? 1 : 0) + (a.description.length > 100 ? 1 : 0);
  const bScore = (b.enriched ? 2 : 0) + (b.geoPrecision === 'exact' ? 1 : 0) + (b.description.length > 100 ? 1 : 0);
  const primary = bScore > aScore ? b : a;
  const secondary = primary === a ? b : a;
  const offers = [primary, secondary].map((l) => {
    const o = l.offers.find((x) => x.source === l.source) ?? { source: l.source, id: l.sourceId, url: l.url };
    return { ...o, url: canonicalOfferUrl(o.url) };
  });
  return {
    ...primary,
    offers,
    description: primary.description || secondary.description,
    contacts: {
      ...primary.contacts,
      phones: [...new Set([...primary.contacts.phones, ...secondary.contacts.phones])].slice(0, 2),
      emails: [...new Set([...primary.contacts.emails, ...secondary.contacts.emails])].slice(0, 2),
      phoneMasked: primary.contacts.phoneMasked || secondary.contacts.phoneMasked,
      phoneOnPortal: primary.contacts.phoneOnPortal || secondary.contacts.phoneOnPortal
    },
    images: [...new Set([...primary.images, ...secondary.images])].slice(0, 12),
    highlights: [...new Set([...primary.highlights, ...secondary.highlights])].slice(0, 8),
    searchText: `${primary.searchText} ${secondary.searchText}`
  };
}

/** Merge identical offers cross-listed on OLX and Otodom. Never merges within one source. */
export function mergeCrossListed(listings: Listing[]): { listings: Listing[]; mergedCount: number } {
  const out: Listing[] = [];
  let mergedCount = 0;
  for (const item of listings) {
    let merged = false;
    for (let i = 0; i < out.length; i++) {
      if (isCrossSourceDuplicate(out[i], item)) {
        out[i] = mergeListings(out[i], item);
        mergedCount++;
        merged = true;
        break;
      }
    }
    if (!merged) out.push(item);
  }
  return { listings: out, mergedCount };
}

/* ------------------------------ filter chips ------------------------------ */

export function activeFilterChips(filters: SearchFilters): ChipAction[] {
  const chips: ChipAction[] = [];

  if (filters.priceMin != null || filters.priceMax != null) {
    const label =
      filters.priceMin != null && filters.priceMax != null
        ? `Cena: ${formatPLN(filters.priceMin)}–${formatPLN(filters.priceMax)}`
        : filters.priceMin != null
          ? `Cena od ${formatPLN(filters.priceMin)}`
          : `Cena do ${formatPLN(filters.priceMax!)}`;
    chips.push({
      key: 'price',
      label,
      remove: (f) => ({ ...f, priceMin: null, priceMax: null, page: 1 })
    });
  }

  if (filters.areaMin != null || filters.areaMax != null) {
    const label =
      filters.areaMin != null && filters.areaMax != null
        ? `Powierzchnia: ${formatArea(filters.areaMin)}–${formatArea(filters.areaMax)}`
        : filters.areaMin != null
          ? `Powierzchnia od ${formatArea(filters.areaMin)}`
          : `Powierzchnia do ${formatArea(filters.areaMax!)}`;
    chips.push({
      key: 'area',
      label,
      remove: (f) => ({ ...f, areaMin: null, areaMax: null, page: 1 })
    });
  }

  if (filters.rooms.length) {
    const labels = filters.rooms.map((r) => (r >= 4 ? '4+' : String(r))).join(', ');
    chips.push({
      key: 'rooms',
      label: `Pokoje: ${labels}`,
      remove: (f) => ({ ...f, rooms: [], page: 1 })
    });
  }

  if (filters.radiusKm != null && filters.radiusKm > 0) {
    const city = getCity(filters.city);
    chips.push({
      key: 'radius',
      label: `W promieniu ${formatNumber(filters.radiusKm)} km: ${city.label}`,
      remove: (f) => ({ ...f, radiusKm: null, page: 1 })
    });
  }

  if (filters.sources.length === 1) {
    const src = filters.sources[0];
    chips.push({
      key: 'sources',
      label: `Tylko ${sourceLabel(src)}`,
      remove: (f) => ({ ...f, sources: ['olx', 'otodom'], page: 1 })
    });
  }

  if (filters.privateOnly) {
    chips.push({
      key: 'privateOnly',
      label: 'Bezpośrednio od właściciela',
      remove: (f) => ({ ...f, privateOnly: false })
    });
  }

  return chips;
}

export function countActiveFilters(filters: SearchFilters): number {
  let n = 0;
  if (filters.priceMin != null || filters.priceMax != null) n++;
  if (filters.areaMin != null || filters.areaMax != null) n++;
  if (filters.rooms.length) n++;
  if (filters.radiusKm != null && filters.radiusKm > 0) n++;
  if (filters.sources.length === 1) n++;
  if (filters.privateOnly) n++;
  return n;
}

/** Clear all filter options, keeping city, keyword and sort. */
export function clearFilterOptions(filters: SearchFilters): SearchFilters {
  return {
    ...filters,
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

/* ----------------------------- small display ----------------------------- */

export function pricePerM2(listing: Listing): number | null {
  return listing.area && listing.area > 0 ? round2(listing.price.total / listing.area) : null;
}

export function uniqueOfferSources(listing: Listing): SourceId[] {
  const seen = new Set<SourceId>();
  const out: SourceId[] = [];
  for (const o of listing.offers) {
    if (!seen.has(o.source)) {
      seen.add(o.source);
      out.push(o.source);
    }
  }
  return out.length ? out : [listing.source];
}

export function sourceBadgeLabel(listing: Listing): string {
  const srcs = uniqueOfferSources(listing);
  if (srcs.length > 1) return 'OLX + Otodom';
  return sourceLabel(srcs[0]);
}

/** Original link to open for a listing, optionally restricted to the primary source. */
export function originalOfferUrl(listing: Listing, source?: SourceId): string {
  const found = source ? listing.offers.find((o) => o.source === source) : listing.offers[0];
  return canonicalOfferUrl(found?.url ?? listing.url);
}
