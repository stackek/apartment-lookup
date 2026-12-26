export type SourceId = 'olx' | 'otodom';

export type SortKey =
  | 'price_asc'
  | 'price_desc'
  | 'ppm_asc'
  | 'area_desc'
  | 'area_asc'
  | 'distance_asc'
  | 'district_asc'
  | 'newest';

export type CityId = string;

export interface City {
  id: CityId;
  label: string;
  /** "w Warszawie" */
  locative: string;
  genitive: string;
  olxPath: string;
  otodomPath: string;
  center: { lat: number; lon: number } | null;
  /** true for user-entered towns outside the predefined list */
  isCustom?: boolean;
}

export interface GeocodedTown {
  label: string;
  lat: number;
  lon: number;
  olxPath: string;
  otodomPath: string;
}

export interface SearchFilters {
  city: CityId;
  q: string;
  sort: SortKey;
  priceMin: number | null;
  priceMax: number | null;
  areaMin: number | null;
  areaMax: number | null;
  /** 1, 2, 3, 4 (4 means 4+) */
  rooms: number[];
  sources: SourceId[];
  privateOnly: boolean;
  /** straight-line radius in km around the selected city/town centre */
  radiusKm: number | null;
  /** Source results page depth, 1-based */
  page: number;
}

export type ExtraKey = 'admin' | 'media' | 'utilities' | 'internet' | 'parking' | 'other';

export interface ExtraCost {
  key: ExtraKey;
  label: string;
  amount: number;
  source: 'structured' | 'description';
  note?: string;
}

export type PriceStatus = 'inclusive' | 'itemized' | 'base-only';

export interface PriceBreakdown {
  basePrice: number;
  total: number;
  extras: ExtraCost[];
  /** Costs mentioned without a fixed amount, e.g. "Prąd i gaz – wg zużycia" */
  variable: string[];
  allInclusive: boolean;
  status: PriceStatus;
  notes: string[];
  hasStructuredRent: boolean;
}

export interface OfferLink {
  source: SourceId;
  id: string;
  url: string;
}

export interface ListingAddress {
  street: string | null;
  city: string;
  district: string | null;
  region: string | null;
  precision: 'exact' | 'approx' | 'area';
  source: 'structured' | 'description' | 'area';
  display: string;
}

export interface Contacts {
  name: string | null;
  sellerType: 'private' | 'agency' | 'unknown';
  phones: string[];
  emails: string[];
  phoneMasked: boolean;
  phoneOnPortal: boolean;
}

export interface Listing {
  /** primary source + id */
  id: string;
  source: SourceId;
  sourceId: string;
  title: string;
  /** canonical original offer URL without tracking params */
  url: string;
  /** all original offers (2 entries when cross-listed) */
  offers: OfferLink[];
  description: string;
  basePrice: number;
  rentPrice?: number | null;
  currency: 'PLN';
  price: PriceBreakdown;
  area: number | null;
  rooms: number | null;
  floor: string | null;
  latitude: number | null;
  longitude: number | null;
  geoPrecision: 'exact' | 'approx' | null;
  address: ListingAddress;
  city: string;
  district: string | null;
  region: string | null;
  isPrivate: boolean;
  contacts: Contacts;
  images: string[];
  createdAt: string | null;
  refreshedAt?: string | null;
  highlights: string[];
  enriched: boolean;
  pricePerM2: number | null;
  /** normalized text used for keyword filtering */
  searchText: string;
  isDemo?: boolean;
}

export interface SourceStatus {
  source: SourceId | 'demo';
  state: 'ok' | 'error';
  count: number;
  totalAvailable?: number;
  totalPages?: number;
  error?: string;
  errorDetails?: string[];
  relay?: string;
}

export interface SearchOutcome {
  /** enriched, source-filtered, cross-deduplicated, unsorted candidates */
  candidates: Listing[];
  city: City;
  fetchedCount: number;
  promotedIgnored: number;
  crossListedMerged: number;
  sourceStatus: SourceStatus[];
  warnings: string[];
  /** Parallel to warnings: full error attempts / diagnostics for the `(i)` tooltip. */
  warningDetails?: string[][];
  isDemo: boolean;
  hasMore: boolean;
  detailsFailed: number;
  pagesFetched: number;
}

export type Route =
  | { name: 'search'; filters: SearchFilters; explicit: boolean }
  | { name: 'favorites' }
  | { name: 'offer'; source: SourceId; id: string; url: string | null; back: string | null };

export interface SearchProgress {
  stage: 'sources' | 'enriching' | 'done';
  message: string;
  done?: number;
  total?: number;
  sources?: { source: SourceId; state: 'pending' | 'ok' | 'error'; message?: string; count?: number }[];
}

export interface FocusRequest {
  listing: Listing;
  nonce: number;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'default' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export interface ChipAction {
  key: string;
  label: string;
  remove: (filters: SearchFilters) => SearchFilters;
}
