import type { City, Listing, SearchFilters, SearchOutcome, SearchProgress, SourceId, SourceStatus } from './types';
import { MAX_PAGES } from './router';
import { getCity, resolveCity } from './cities';
import { fetchOlxSearchPage, buildOlxSearchUrl, type OlxParsedSearch } from './olx';
import {
  buildOtodomSearchUrl,
  enrichOtodomItem,
  fetchOtodomSearchPage,
  type OtodomParsedSearch,
  type OtodomSearchItem
} from './otodom';
import { describeSourceError, isAbortError, mapLimit, sourceErrorDetails } from './transport';
import { mergeCrossListed } from './listing-utils';
import { getDemoListings } from './demo';
import { pluralPL } from './format';

export interface RunSearchOptions {
  signal?: AbortSignal;
  onProgress?: (p: SearchProgress) => void;
}

const PAGE_TTL_MS = 2 * 60 * 1000;
const PAGE_CACHE_MAX = 24;
const pageCache = new Map<string, { ts: number; value: unknown }>();

function cacheGet<T>(key: string): T | null {
  const hit = pageCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > PAGE_TTL_MS) {
    pageCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function cacheSet(key: string, value: unknown): void {
  if (pageCache.size >= PAGE_CACHE_MAX) {
    const oldest = pageCache.keys().next().value;
    if (oldest) pageCache.delete(oldest);
  }
  pageCache.set(key, { ts: Date.now(), value });
}

type OlxPageResult = OlxParsedSearch & { relayId: string };
type OtoPageResult = OtodomParsedSearch & { relayId: string };

async function fetchOlxPage(
  filters: SearchFilters,
  page: number,
  city: City,
  signal?: AbortSignal
): Promise<OlxPageResult> {
  const key = `olx|${buildOlxSearchUrl(filters, page, city)}`;
  const cached = cacheGet<OlxPageResult>(key);
  if (cached) return cached;
  const fresh = await fetchOlxSearchPage(filters, page, signal, city);
  cacheSet(key, fresh);
  return fresh;
}

async function fetchOlxPages(filters: SearchFilters, city: City, signal?: AbortSignal): Promise<OlxPageResult> {
  const first = await fetchOlxPage(filters, 1, city, signal);
  const lastPage = Math.min(MAX_PAGES, Math.max(1, first.totalPages));
  const rest = await Promise.all(
    Array.from({ length: lastPage - 1 }, (_, idx) => fetchOlxPage(filters, idx + 2, city, signal))
  );
  const results = [first, ...rest];
  const listings: Listing[] = [];
  const seen = new Set<string>();
  let promotedCount = 0;
  let totalAvailable = 0;
  let totalPages = 1;
  for (const r of results) {
    promotedCount += r.promotedCount;
    totalAvailable = Math.max(totalAvailable, r.totalAvailable);
    totalPages = Math.max(totalPages, r.totalPages);
    for (const l of r.listings) {
      if (seen.has(l.id)) continue;
      seen.add(l.id);
      listings.push(l);
    }
  }
  return { listings, promotedCount, totalAvailable, totalPages, pageNumber: results.length, relayId: first.relayId };
}

async function fetchOtodomPage(
  filters: SearchFilters,
  page: number,
  city: City,
  signal?: AbortSignal
): Promise<OtoPageResult> {
  const key = `otodom|${buildOtodomSearchUrl(filters, page, city)}`;
  const cached = cacheGet<OtoPageResult>(key);
  if (cached) return cached;
  const fresh = await fetchOtodomSearchPage(filters, page, signal, city);
  cacheSet(key, fresh);
  return fresh;
}

async function fetchOtodomPages(filters: SearchFilters, city: City, signal?: AbortSignal): Promise<OtoPageResult> {
  const first = await fetchOtodomPage(filters, 1, city, signal);
  const lastPage = Math.min(MAX_PAGES, Math.max(1, first.totalPages));
  const rest = await Promise.all(
    Array.from({ length: lastPage - 1 }, (_, idx) => fetchOtodomPage(filters, idx + 2, city, signal))
  );
  const results = [first, ...rest];
  const items: OtodomSearchItem[] = [];
  const seen = new Set<string>();
  let promotedCount = 0;
  let totalAvailable = 0;
  let totalPages = 1;
  let itemsPerPage = 24;
  for (const r of results) {
    promotedCount += r.promotedCount;
    totalAvailable = Math.max(totalAvailable, r.totalAvailable);
    totalPages = Math.max(totalPages, r.totalPages);
    itemsPerPage = r.itemsPerPage || itemsPerPage;
    for (const it of r.items) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      items.push(it);
    }
  }
  return {
    items,
    promotedCount,
    totalAvailable,
    totalPages,
    pageNumber: results.length,
    itemsPerPage,
    relayId: first.relayId
  };
}

interface InternalStatus extends SourceStatus {
  totalAvailable?: number;
  totalPages?: number;
}

/**
 * Fetch, enrich and merge offers from OLX and Otodom.
 * Returns unsorted, unfiltered (except source selection) candidates. Filtering and sorting
 * by true price/location happen in the view so local filter changes stay instant.
 */
export async function runSearch(filters: SearchFilters, opts: RunSearchOptions = {}): Promise<SearchOutcome> {
  const { signal, onProgress } = opts;
  const sources: SourceId[] = filters.sources.length ? filters.sources : ['olx', 'otodom'];
  const olxEnabled = sources.includes('olx');
  const otodomEnabled = sources.includes('otodom');
  // Predefined cities are immediate; custom towns geocode in parallel with OLX so a slow
  // geocoder does not delay the first source request unnecessarily.
  const baseCity = getCity(filters.city);
  const cityPromise = resolveCity(filters.city, signal);
  const needsGeocode = baseCity.isCustom === true && !baseCity.center;

  const draft: { source: SourceId; state: 'pending' | 'ok' | 'error'; message?: string; count?: number }[] = [];
  if (olxEnabled) draft.push({ source: 'olx', state: 'pending' });
  if (otodomEnabled) draft.push({ source: 'otodom', state: 'pending' });
  const emit = (p: SearchProgress) => onProgress?.({ ...p, sources: p.sources ? p.sources.map((s) => ({ ...s })) : undefined });
  emit({
    stage: 'sources',
    message: `Pobieramy oferty ${
      baseCity.id === 'all' ? 'z całej Polski' : baseCity.isCustom ? `dla: ${baseCity.label}` : `dla ${baseCity.genitive}`
    } z OLX i Otodom…`,
    sources: draft
  });

  const updateDraft = (source: SourceId, patch: Partial<(typeof draft)[number]>) => {
    const entry = draft.find((d) => d.source === source);
    if (entry) Object.assign(entry, patch);
  };

  const start = Date.now();
  let olxStatus: InternalStatus | null = null;
  let otoStatus: InternalStatus | null = null;

  const olxPromise: Promise<OlxPageResult | null> = olxEnabled
    ? fetchOlxPages(filters, baseCity, signal)
        .then((res) => {
          olxStatus = {
            source: 'olx',
            state: 'ok',
            count: res.listings.length,
            totalAvailable: res.totalAvailable,
            totalPages: res.totalPages,
            relay: res.relayId
          };
          updateDraft('olx', { state: 'ok', count: res.listings.length, message: `OLX: ${res.listings.length} ofert` });
          emit({ stage: 'sources', message: 'Mamy dane z OLX. Czekamy na Otodom…', sources: draft });
          return res;
        })
        .catch((e) => {
          if (isAbortError(e) || signal?.aborted) throw e;
          const msg = describeSourceError(e);
          olxStatus = { source: 'olx', state: 'error', count: 0, error: msg, errorDetails: sourceErrorDetails(e) };
          updateDraft('olx', { state: 'error', message: msg, count: 0 });
          emit({ stage: 'sources', message: 'OLX nie odpowiedział. Próbujemy jeszcze Otodom…', sources: draft });
          return null;
        })
    : Promise.resolve(null);

  const otoPromise: Promise<OtoPageResult | null> = otodomEnabled
    ? (needsGeocode ? cityPromise : Promise.resolve(baseCity))
        .then((cityForOtodom) => {
          if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
          return fetchOtodomPages(filters, cityForOtodom, signal);
        })
        .then((res) => {
          otoStatus = {
            source: 'otodom',
            state: 'ok',
            count: res.items.length,
            totalAvailable: res.totalAvailable,
            totalPages: res.totalPages,
            relay: res.relayId
          };
          updateDraft('otodom', { state: 'ok', count: res.items.length, message: `Otodom: ${res.items.length} ofert` });
          emit({ stage: 'sources', message: 'Mamy dane z Otodom. Czekamy na OLX…', sources: draft });
          return res;
        })
        .catch((e) => {
          if (isAbortError(e) || signal?.aborted) throw e;
          const msg = describeSourceError(e);
          otoStatus = { source: 'otodom', state: 'error', count: 0, error: msg, errorDetails: sourceErrorDetails(e) };
          updateDraft('otodom', { state: 'error', message: msg, count: 0 });
          emit({ stage: 'sources', message: 'Otodom nie odpowiedział. Próbujemy jeszcze OLX…', sources: draft });
          return null;
        })
    : Promise.resolve(null);

  const [olxRes, otoRes, city] = await Promise.all([olxPromise, otoPromise, cityPromise]);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const statuses: InternalStatus[] = [];
  if (olxStatus) statuses.push(olxStatus);
  if (otoStatus) statuses.push(otoStatus);

  const okSources = (olxRes ? 1 : 0) + (otoRes ? 1 : 0);

  // ---- Demo fallback only when every requested source failed -----------------
  if (okSources === 0) {
    const demoRaw = getDemoListings();
    const merged = mergeCrossListed(demoRaw);
    const demoStatus: InternalStatus = { source: 'demo', state: 'ok', count: merged.listings.length };
    const warnings = ['Źródła chwilowo niedostępne — pokazujemy dane demonstracyjne. Spróbuj ponownie za chwilę.'];
    const demoDetails = statuses.flatMap((s) => [
      `${s.source === 'olx' ? 'OLX' : 'Otodom'}: ${s.error ?? 'błąd sieci'}`,
      ...(s.errorDetails ?? [])
    ]);
    emit({ stage: 'done', message: 'Dane demonstracyjne', sources: draft });
    return {
      candidates: merged.listings,
      city,
      fetchedCount: demoRaw.length,
      promotedIgnored: 0,
      crossListedMerged: merged.mergedCount,
      sourceStatus: [...statuses, demoStatus],
      warnings,
      warningDetails: [demoDetails],
      isDemo: true,
      hasMore: false,
      detailsFailed: 0,
      pagesFetched: 1
    };
  }

  // ---- Enrich Otodom search items with detail pages -------------------------
  const otoItems = otoRes?.items ?? [];
  let otoListings: Listing[] = [];
  let detailsFailed = 0;

  if (otoRes && otoItems.length) {
    emit({
      stage: 'enriching',
      message: 'Uzupełniamy opisy Otodom, żeby policzyć pełną cenę i adres…',
      done: 0,
      total: otoItems.length,
      sources: draft
    });
    let done = 0;
    const results = await mapLimit(
      otoItems,
      6,
      async (item) => {
        const res = await enrichOtodomItem(item, signal);
        done++;
        if (res.failed) detailsFailed++;
        if (done === otoItems.length || done % 2 === 0) {
          emit({
            stage: 'enriching',
            message: 'Uzupełniamy opisy Otodom, żeby policzyć pełną cenę i adres…',
            done,
            total: otoItems.length,
            sources: draft
          });
        }
        return res;
      },
      signal
    );
    otoListings = results.map((r) => r.listing);
  }

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const olxListings = olxRes?.listings ?? [];
  const combined = [...olxListings, ...otoListings];
  const merged = mergeCrossListed(combined);

  const fetchedCount = olxListings.length + otoItems.length;
  const promotedIgnored = (olxRes?.promotedCount ?? 0) + (otoRes?.promotedCount ?? 0);
  const detailsFailedClamped = detailsFailed;

  const warnings: string[] = [];
  const warningDetails: string[][] = [];
  const okLabels = [olxRes ? 'OLX' : null, otoRes ? 'Otodom' : null].filter(Boolean).join(' i ');
  for (const s of statuses) {
    if (s.state === 'error') {
      warnings.push(`${s.source === 'olx' ? 'OLX' : 'Otodom'} nie odpowiedział — pokazujemy wyniki tylko z ${okLabels}. (${s.error ?? 'błąd sieci'})`);
      warningDetails.push(s.errorDetails ?? [s.error ?? 'błąd sieci']);
    }
  }
  if (detailsFailed > 0) {
    warnings.push(
      `Nie udało się pobrać opisu ${detailsFailed} ${pluralPL(detailsFailed, 'oferty', 'ofert', 'ofert')} Otodom — ich cena może być niepełna.`
    );
    warningDetails.push([`Nie udało się pobrać opisów ${detailsFailed} ofert Otodom przez przekaźnik CORS.`]);
  }

  const hasMore = false;
  const pagesFetched = Math.max(1, olxRes?.pageNumber ?? 0, otoRes?.pageNumber ?? 0);

  const elapsed = Date.now() - start;
  emit({ stage: 'done', message: `Gotowe (${elapsed} ms)`, sources: draft });

  return {
    candidates: merged.listings,
    city,
    fetchedCount,
    promotedIgnored,
    crossListedMerged: merged.mergedCount,
    sourceStatus: statuses,
    warnings,
    warningDetails,
    isDemo: false,
    hasMore,
    detailsFailed: detailsFailedClamped,
    pagesFetched
  };
}
