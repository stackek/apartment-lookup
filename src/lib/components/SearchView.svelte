<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { FocusRequest, Listing, SearchFilters, SearchOutcome, SearchProgress } from '../types';
  import { getCity } from '../cities';
  import { MAX_PAGES, searchFetchKey, searchSourceKey } from '../router';
  import { applyFiltersAndSort, clearFilterOptions } from '../listing-utils';
  import { runSearch } from '../aggregate';
  import { rememberListings } from '../registry';
  import { isAbortError } from '../transport';
  import { formatNumber, pluralPL } from '../format';
  import SearchControls from './SearchControls.svelte';
  import FilterDialog from './FilterDialog.svelte';
  import ListingCard from './ListingCard.svelte';
  import MapDialog from './MapDialog.svelte';
  import InfoTip from './InfoTip.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    filters: SearchFilters;
    active: boolean;
    onFiltersChange: (next: SearchFilters) => void;
    onOpenOffer: (listing: Listing) => void;
    onCopySearchLink: (filters: SearchFilters) => void;
    onOpenMethod: () => void;
    onOpenPrivacy: () => void;
  }

  let { filters, active, onFiltersChange, onOpenOffer, onCopySearchLink, onOpenMethod, onOpenPrivacy }: Props = $props();

  let outcome = $state<SearchOutcome | null>(null);
  let loading = $state(false);
  let loadingMore = $state(false);
  let progress = $state<SearchProgress | null>(null);
  let error = $state<string | null>(null);
  let filterOpen = $state(false);
  let mapOpen = $state(false);
  let focusRequest = $state<FocusRequest | null>(null);
  let retryNonce = $state(0);

  let lastKey = '';
  let lastSourceKey = '';
  let lastPage = 0;
  let lastNonce = -1;
  let lastSnap: SearchFilters | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let abortCtrl: AbortController | null = null;
  let requestSeq = 0;
  let focusNonce = 0;

  const city = $derived(outcome?.city ?? getCity(filters.city));
  const visible = $derived(outcome ? applyFiltersAndSort(outcome.candidates, filters, outcome.city) : []);
  const extrasCount = $derived(visible.filter((l) => l.price.extras.length > 0).length);
  const variableCount = $derived(visible.filter((l) => l.price.variable.length > 0).length);
  const exactAddressCount = $derived(visible.filter((l) => l.address.precision === 'exact').length);
  const withMapCount = $derived(visible.filter((l) => l.latitude != null && l.longitude != null).length);
  const radiusWithoutCenter = $derived(
    outcome != null && filters.radiusKm != null && filters.radiusKm > 0 && city.id !== 'all' && !city.center
  );
  const hasClearableFilters = $derived(
    filters.priceMin != null ||
      filters.priceMax != null ||
      filters.areaMin != null ||
      filters.areaMax != null ||
      filters.rooms.length > 0 ||
      filters.sources.length === 1 ||
      filters.privateOnly ||
      filters.radiusKm != null
  );

  function snapshot(f: SearchFilters): SearchFilters {
    return { ...f, rooms: [...f.rooms], sources: [...f.sources] };
  }

  function sameExceptQuery(a: SearchFilters, b: SearchFilters): boolean {
    return (
      a.city === b.city &&
      a.sort === b.sort &&
      a.priceMin === b.priceMin &&
      a.priceMax === b.priceMax &&
      a.areaMin === b.areaMin &&
      a.areaMax === b.areaMax &&
      a.radiusKm === b.radiusKm &&
      a.page === b.page &&
      a.rooms.join(',') === b.rooms.join(',') &&
      a.sources.join(',') === b.sources.join(',')
    );
  }

  async function attempt(snap: SearchFilters, isLoadMore: boolean): Promise<void> {
    abortCtrl?.abort();
    const ctrl = new AbortController();
    abortCtrl = ctrl;
    const seq = ++requestSeq;

    if (isLoadMore && outcome) {
      loadingMore = true;
      error = null;
    } else {
      loading = true;
      loadingMore = false;
      error = null;
      outcome = null;
      progress = { stage: 'sources', message: 'Łączymy OLX i Otodom…' };
    }

    try {
      const res = await runSearch(snap, {
        signal: ctrl.signal,
        onProgress: (p) => {
          if (seq === requestSeq) progress = p;
        }
      });
      if (seq !== requestSeq) return;
      rememberListings(res.candidates);
      outcome = res;
      loading = false;
      loadingMore = false;
      progress = null;
      error = null;
    } catch (e) {
      if (seq !== requestSeq || ctrl.signal.aborted || isAbortError(e)) return;
      loading = false;
      loadingMore = false;
      progress = null;
      error = e instanceof Error && e.message ? e.message : 'Nie udało się pobrać ofert. Spróbuj ponownie.';
    }
  }

  $effect(() => {
    if (!active) return;
    const key = searchFetchKey(filters);
    const nonce = retryNonce;
    if (key === lastKey && nonce === lastNonce) return;

    const snap = snapshot(filters);
    const srcKey = searchSourceKey(snap);
    const isLoadMore = lastKey !== '' && srcKey === lastSourceKey && snap.page > lastPage && snap.page === lastPage + 1;
    const prevKey = lastKey;
    const prevSnap = lastSnap;
    lastKey = key;
    lastSourceKey = srcKey;
    lastPage = snap.page;
    lastNonce = nonce;
    lastSnap = snapshot(snap);

    const isTextChange =
      prevSnap != null && prevKey !== '' && sameExceptQuery(prevSnap, snap) && prevSnap.q.trim().toLowerCase() !== snap.q.trim().toLowerCase();
    const delay = isTextChange && snap.q.trim() !== '' ? 380 : 0;

    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (delay === 0) {
      void attempt(snap, isLoadMore);
    } else {
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void attempt(snap, isLoadMore);
      }, delay);
    }
  });

  onDestroy(() => {
    if (debounceTimer) clearTimeout(debounceTimer);
    abortCtrl?.abort();
  });

  function handleFiltersChange(next: SearchFilters) {
    onFiltersChange(next);
  }

  function clearAllFilters() {
    onFiltersChange({ ...clearFilterOptions(filters), page: 1 });
  }

  function applyDialogFilters(next: SearchFilters) {
    filterOpen = false;
    onFiltersChange({ ...next, page: 1 });
  }

  function retry() {
    lastKey = '';
    lastSourceKey = '';
    lastPage = 0;
    lastSnap = null;
    retryNonce++;
  }

  function loadMore() {
    if (loadingMore || !outcome?.hasMore) return;
    onFiltersChange({ ...filters, page: Math.min(MAX_PAGES, filters.page + 1) });
  }

  function openMap(focusListing?: Listing) {
    focusRequest = focusListing ? { listing: focusListing, nonce: ++focusNonce } : null;
    mapOpen = true;
  }

  function closeMap() {
    mapOpen = false;
  }

  function progressPercent(): number {
    if (!progress || !progress.total) return 0;
    return Math.round(((progress.done ?? 0) / progress.total) * 100);
  }
</script>

<div class="search-view">
  <section class="hero" aria-labelledby="hero-title">
    <div class="hero__row">
      <h1 id="hero-title">Wynajmij <em>mądrzej.</em></h1>
      <InfoTip label="O Kluczu, cenach i prywatności" size={19}>
        <p><strong>OLX + Otodom w jednym wyszukiwaniu.</strong></p>
        <p>Prawdziwa cena miesięczna, adres i kontakt w jednym miejscu. Sortujemy po Twoich kryteriach — płatne wyróżnienia nie mają tu nic do rzeczy.</p>
        <ul class="tip-list">
          <li><strong>Pełny koszt</strong> — najem + czynsz + media z opisu.</li>
          <li><strong>Czyste sortowanie</strong> — bez płatnych wyróżnień w kolejności.</li>
          <li><strong>Prywatnie</strong> — bez kont, analityki i cookies.</li>
        </ul>
      </InfoTip>
    </div>
  </section>

  <SearchControls {filters} onChange={handleFiltersChange} onOpenFilters={() => (filterOpen = true)} />

  <div class="search-body">
    <div class="results-bar">
      <div class="results-bar__title">
        {#if loading}
          <h2 id="results-heading" tabindex="-1">Szukamy ofert…</h2>
        {:else if outcome}
          <div class="results-heading-row">
            <h2 id="results-heading" tabindex="-1">
              Oferty <span class="count tabular">{visible.length}</span>
            </h2>
            <InfoTip label="Szczegóły wyników i przejrzystość sortowania" size={18}>
              <p>
                <strong>{city.id === 'all' ? 'Cała Polska' : city.isCustom ? `Wynajem: ${city.label}` : `Wynajem ${city.locative}`}</strong> · przeanalizowano {outcome.fetchedCount}
                {pluralPL(outcome.fetchedCount, 'ogłoszenie', 'ogłoszenia', 'ogłoszeń')} z {outcome.pagesFetched}
                {pluralPL(outcome.pagesFetched, 'strony', 'stron', 'stron')} źródeł.
              </p>
              {#if filters.radiusKm != null && city.id !== 'all'}
                <p class="tip-muted">
                  Promień: do {formatNumber(filters.radiusKm)} km w linii prostej od centrum {city.label}.
                  {#if city.center}Oferty bez współrzędnych nie przechodzą tego filtra.{/if}
                </p>
              {/if}
              {#if outcome.isDemo}
                <p class="tip-muted">To dane demonstracyjne — źródła były chwilowo niedostępne.</p>
              {:else}
                <ul class="tip-list">
                  <li>
                    {#if outcome.promotedIgnored > 0}
                      {outcome.promotedIgnored} {pluralPL(outcome.promotedIgnored, 'płatne wyróżnienie pominięte', 'płatne wyróżnienia pominięte', 'płatnych wyróżnień pominiętych')} w sortowaniu.
                    {:else}
                      Sortowanie bez płatnych wyróżnień.
                    {/if}
                  </li>
                  <li>{extrasCount} z dodatkowymi opłatami w cenie.</li>
                  {#if variableCount > 0}<li>{variableCount} z opłatami „wg zużycia” poza sumą.</li>{/if}
                  <li>{exactAddressCount} z dokładnym adresem.</li>
                  {#if outcome.crossListedMerged > 0}
                    <li>{outcome.crossListedMerged} {pluralPL(outcome.crossListedMerged, 'duplikat połączony', 'duplikaty połączone', 'duplikatów połączonych')}.</li>
                  {/if}
                </ul>
                {#if filters.page >= MAX_PAGES}
                  <p class="tip-muted">To limit {MAX_PAGES} stron na wyszukiwanie. Zawęź filtry, aby lepiej wykorzystać limit.</p>
                {:else if !outcome.hasMore}
                  <p class="tip-muted">To wszystkie strony dostępne dla tych filtrów w obu źródłach.</p>
                {/if}
              {/if}
            </InfoTip>
          </div>
        {:else}
          <h2 id="results-heading" tabindex="-1">Oferty</h2>
        {/if}
      </div>
      <div class="results-bar__actions">
        <button
          class="btn btn--tonal btn--sm map-open-btn"
          type="button"
          onclick={() => openMap()}
          disabled={!outcome}
          aria-haspopup="dialog"
          title="Otwórz oferty na mapie"
        >
          <Icon name="map" size={17} />
          <span>Mapa ofert</span>
          {#if outcome}<span class="map-open-count tabular">{withMapCount}</span>{/if}
        </button>
        <button
          class="btn btn--outline btn--sm share-search"
          type="button"
          title="Kopiuj link do tego wyszukiwania — zawiera wszystkie filtry i sortowanie"
          onclick={() => onCopySearchLink(filters)}
        >
          <Icon name="share" size={17} />
          <span>Udostępnij wyszukiwanie</span>
        </button>
      </div>
    </div>

    {#if error && outcome}
      <div class="banner banner--error" role="alert">
        <Icon name="alert" size={19} />
        <div class="banner__body">
          {error}
          <div class="banner__actions">
            <button class="btn btn--sm btn--outline" type="button" onclick={retry}>Spróbuj ponownie</button>
          </div>
        </div>
      </div>
    {/if}

    {#if radiusWithoutCenter}
      <div class="banner banner--warning" role="alert">
        <Icon name="alert" size={19} />
        <div class="banner__body">
          Nie udało się ustalić położenia miejscowości „{city.label}” — filtr promienia nie może zostać zastosowany.
          Sprawdź nazwę miejscowości lub spróbuj ponownie.
          <div class="banner__actions">
            <button class="btn btn--sm btn--outline" type="button" onclick={retry}>
              <Icon name="refresh" size={16} /> Spróbuj ponownie
            </button>
          </div>
        </div>
      </div>
    {/if}

    {#if outcome}
      {#if outcome.isDemo}
        <div class="banner banner--warning" role="alert">
          <Icon name="alert" size={19} />
          <div class="banner__body">
            <strong>Dane demonstracyjne.</strong>
            {outcome.warnings[0] ?? 'Źródła są chwilowo niedostępne.'}
            <div class="banner__actions">
              <button class="btn btn--sm btn--outline" type="button" onclick={retry}>
                <Icon name="refresh" size={16} /> Spróbuj ponownie
              </button>
            </div>
          </div>
        </div>
      {:else if outcome.warnings.length > 0}
        {#each outcome.warnings as warning (warning)}
          <div class="banner banner--warning" role="status">
            <Icon name="alert" size={19} />
            <div class="banner__body">
              {warning}
              <div class="banner__actions">
                <button class="btn btn--sm btn--outline" type="button" onclick={retry}>
                  <Icon name="refresh" size={16} /> Ponów próbę
                </button>
              </div>
            </div>
          </div>
        {/each}
      {/if}
    {/if}

    <section class="results-col" aria-labelledby="results-heading">
        {#if loading}
          <div class="progress-card card" aria-busy="true">
            <div class="progress-card__head">
              <span class="spinner spinner--lg" aria-hidden="true"></span>
              <div>
                <strong>
                  {progress?.stage === 'enriching'
                    ? 'Uzupełniamy opisy Otodom'
                    : progress?.stage === 'sources'
                      ? 'Łączymy OLX i Otodom'
                      : 'Pracujemy…'}
                </strong>
                <p aria-live="polite">{progress?.message ?? 'Pobieramy oferty…'}</p>
              </div>
            </div>

            {#if progress?.sources?.length}
              <ul class="source-progress" aria-label="Status źródeł">
                {#each progress.sources as s (s.source)}
                  <li class="source-progress__item source-progress__item--{s.state}">
                    {#if s.state === 'pending'}
                      <span class="spinner" aria-hidden="true"></span>
                    {:else if s.state === 'ok'}
                      <Icon name="check-circle" size={18} />
                    {:else}
                      <Icon name="alert" size={18} />
                    {/if}
                    <span class="source-progress__name">{s.source === 'olx' ? 'OLX' : 'Otodom'}</span>
                    <span class="source-progress__msg">
                      {#if s.state === 'ok'}
                        {s.count ?? 0} {pluralPL(s.count ?? 0, 'oferta', 'oferty', 'ofert')}
                      {:else if s.state === 'error'}
                        chwilowo niedostępny
                      {:else}
                        pobieramy…
                      {/if}
                    </span>
                  </li>
                {/each}
              </ul>
            {/if}

            {#if progress?.stage === 'enriching' && progress.total}
              <div class="progress-card__bar">
                <div
                  class="progress"
                  role="progressbar"
                  aria-label="Postęp pobierania opisów Otodom"
                  aria-valuemin={0}
                  aria-valuemax={progress.total}
                  aria-valuenow={progress.done ?? 0}
                >
                  <div class="progress__bar" style={`width:${progressPercent()}%`}></div>
                </div>
                <span class="tabular">{progress.done ?? 0} / {progress.total}</span>
              </div>
            {/if}
          </div>

          <div class="skeleton-list" aria-hidden="true">
            {#each [1, 2, 3, 4] as i (i)}
              <div class="skeleton-card card">
                <div class="skeleton skeleton-photo"></div>
                <div class="skeleton-card__body">
                  <div class="row gap-8 wrap">
                    <div class="skeleton" style="width:112px;height:24px;border-radius:999px"></div>
                    <div class="skeleton" style="width:86px;height:24px;border-radius:999px"></div>
                  </div>
                  <div class="skeleton" style="width:82%;height:22px"></div>
                  <div class="skeleton" style="width:52%;height:16px"></div>
                  <div class="row gap-8 wrap">
                    <div class="skeleton" style="width:68px;height:28px;border-radius:999px"></div>
                    <div class="skeleton" style="width:92px;height:28px;border-radius:999px"></div>
                    <div class="skeleton" style="width:80px;height:28px;border-radius:999px"></div>
                  </div>
                  <div class="skeleton skeleton-price"></div>
                  <div class="row gap-8">
                    <div class="skeleton" style="width:150px;height:36px;border-radius:999px"></div>
                    <div class="skeleton" style="width:110px;height:36px;border-radius:999px;margin-left:auto"></div>
                  </div>
                </div>
              </div>
            {/each}
          </div>
        {:else if error && !outcome}
          <div class="state-card card">
            <div class="state-icon state-icon--error"><Icon name="alert" size={28} /></div>
            <h3>Nie udało się pobrać ofert</h3>
            <p>{error}</p>
            <div class="state-actions">
              <button class="btn btn--filled" type="button" onclick={retry}>
                <Icon name="refresh" size={18} /> Spróbuj ponownie
              </button>
            </div>
          </div>
        {:else if outcome}
          {#if visible.length === 0}
            <div class="state-card card">
              <div class="state-icon"><Icon name="search" size={28} /></div>
              <h3>Brak ofert dla tych kryteriów</h3>
              <p>
                {#if outcome.isDemo}
                  W danych demonstracyjnych nie ma nic dla tych filtrów. Spróbuj ponownie później lub zmień miasto.
                {:else if filters.page < MAX_PAGES}
                  Nie znaleźliśmy mieszkań spełniających wszystkie warunki na pobranych stronach. Poluzuj filtry albo wczytaj kolejne strony wyników.
                {:else}
                  Nie znaleźliśmy mieszkań spełniających wszystkie warunki. Spróbuj poluzować filtry — cena, pokoje lub źródła.
                {/if}
              </p>
              <div class="state-actions">
                {#if hasClearableFilters}
                  <button class="btn btn--filled" type="button" onclick={clearAllFilters}>
                    <Icon name="refresh" size={17} /> Wyczyść filtry
                  </button>
                {/if}
                {#if outcome.hasMore}
                  <button class="btn btn--outline" type="button" onclick={loadMore} disabled={loadingMore}>
                    <Icon name="plus" size={17} /> Wczytaj kolejne strony
                  </button>
                {/if}
              </div>
            </div>
          {:else}
            <div class="cards" aria-live="polite">
              {#each visible as listing (listing.id)}
                <ListingCard {listing} {city} onOpen={onOpenOffer} onShowMap={openMap} />
              {/each}
            </div>

            {#if outcome.hasMore}
              <div class="load-more">
                <button class="btn btn--outline btn--lg" type="button" onclick={loadMore} disabled={loadingMore}>
                  {#if loadingMore}
                    <span class="spinner" aria-hidden="true"></span> Wczytujemy kolejne strony…
                  {:else}
                    <Icon name="plus" size={18} /> Wczytaj więcej ofert
                  {/if}
                </button>
                <InfoTip label="Co robi wczytanie kolejnych stron" align="end">
                  <p>Pobierzemy stronę {filters.page + 1} z {MAX_PAGES} z OLX i Otodom, przeliczymy ceny i adresy.</p>
                </InfoTip>
              </div>
            {/if}
          {/if}
        {/if}
    </section>
  </div>

  {#if filterOpen}
    <FilterDialog {filters} onApply={applyDialogFilters} onClose={() => (filterOpen = false)} />
  {/if}

  {#if mapOpen}
    <MapDialog
      listings={visible}
      {city}
      radiusKm={filters.radiusKm}
      {focusRequest}
      onClose={closeMap}
      onOpenOffer={onOpenOffer}
      onOpenPrivacy={onOpenPrivacy}
    />
  {/if}
</div>

<style>
  .search-view {
    min-height: 60vh;
  }

  .hero {
    max-width: var(--container);
    margin: 0 auto;
    padding: 16px var(--gutter) 10px;
  }

  .hero__row {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
  }

  .hero h1 {
    font-family: var(--font-display);
    font-size: clamp(1.9rem, 3.2vw, 2.7rem);
    line-height: 1;
    letter-spacing: -0.03em;
    font-weight: 700;
    color: var(--on-surface);
  }

  .hero h1 em {
    font-style: italic;
    font-weight: 600;
    color: var(--primary);
  }

  .search-body {
    max-width: var(--container);
    margin: 0 auto;
    padding: 16px var(--gutter) 56px;
  }

  .results-bar {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px 18px;
    flex-wrap: wrap;
    margin-bottom: 11px;
  }

  .results-bar__title {
    min-width: 0;
  }

  .results-bar h2 {
    font-family: var(--font-display);
    font-size: clamp(1.55rem, 2.1vw, 1.95rem);
    line-height: 1.1;
    font-weight: 700;
    letter-spacing: -0.018em;
    border-radius: 6px;
  }

  .results-bar h2:focus {
    outline: none;
  }

  .results-bar h2:focus-visible {
    outline: 3px solid var(--primary);
    outline-offset: 4px;
  }

  .results-bar .count {
    display: inline-grid;
    place-items: center;
    min-width: 32px;
    height: 26px;
    padding: 0 0.5rem;
    margin-left: 0.25rem;
    border-radius: var(--r-full);
    background: var(--primary-container);
    color: var(--on-primary-container);
    font-family: var(--font-sans);
    font-size: 0.78rem;
    font-weight: 760;
    letter-spacing: 0;
    vertical-align: 0.18em;
  }

  .results-heading-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .results-bar__actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .map-open-btn {
    gap: 0.42rem;
  }

  .map-open-count {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 20px;
    padding: 0 6px;
    border-radius: var(--r-full);
    background: var(--primary);
    color: var(--on-primary);
    font-size: 0.72rem;
    font-weight: 760;
    line-height: 1;
  }

  .search-body > :global(.banner) {
    margin-bottom: 12px;
  }

  .results-col {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    align-items: start;
  }

  .progress-card {
    padding: 1.05rem 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .progress-card__head {
    display: flex;
    align-items: flex-start;
    gap: 0.8rem;
  }

  .progress-card__head .spinner {
    color: var(--primary);
    margin-top: 2px;
  }

  .progress-card__head strong {
    display: block;
    font-size: 1.02rem;
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .progress-card__head p {
    margin-top: 2px;
    font-size: 0.85rem;
    color: var(--on-surface-variant);
    line-height: 1.45;
  }

  .source-progress {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .source-progress__item {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    padding: 0.36rem 0.7rem;
    border-radius: var(--r-full);
    background: var(--surface-1);
    border: 1px solid var(--outline-variant);
    font-size: 0.82rem;
    font-weight: 600;
  }

  .source-progress__item--ok {
    background: color-mix(in srgb, var(--success-container) 72%, var(--surface));
    border-color: color-mix(in srgb, var(--success) 25%, var(--outline-variant));
    color: var(--on-success-container);
  }

  .source-progress__item--error {
    background: color-mix(in srgb, var(--warning-container) 72%, var(--surface));
    border-color: color-mix(in srgb, var(--warning) 30%, var(--outline-variant));
    color: var(--on-warning-container);
  }

  .source-progress__item .spinner {
    width: 14px;
    height: 14px;
    border-width: 2px;
  }

  .source-progress__name {
    font-weight: 740;
  }

  .source-progress__msg {
    opacity: 0.85;
    font-weight: 520;
  }

  .progress-card__bar {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    font-size: 0.8rem;
    color: var(--on-surface-variant);
    font-weight: 620;
  }

  .progress-card__bar .progress {
    flex: 1;
  }

  .skeleton-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    align-items: start;
  }

  .skeleton-card {
    padding: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .skeleton-photo {
    width: 100%;
    aspect-ratio: 16 / 6.8;
    border-radius: 0;
  }

  .skeleton-card__body {
    padding: 1.05rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .skeleton-price {
    width: 100%;
    height: 96px;
    border-radius: var(--r-md);
  }

  .state-card {
    width: 100%;
    max-width: 720px;
    margin: 0 auto;
    padding: 2.2rem 1.4rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.55rem;
  }

  .state-icon {
    display: grid;
    place-items: center;
    width: 62px;
    height: 62px;
    border-radius: 20px;
    background: var(--primary-container);
    color: var(--on-primary-container);
    margin-bottom: 0.25rem;
  }

  .state-icon--error {
    background: var(--error-container);
    color: var(--on-error-container);
  }

  .state-card h3 {
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 700;
    letter-spacing: -0.015em;
    line-height: 1.2;
  }

  .state-card p {
    max-width: 52ch;
    font-size: 0.92rem;
    color: var(--on-surface-variant);
    line-height: 1.55;
  }

  .state-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 0.6rem;
  }

  .load-more {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    padding: 0.8rem 0 0.2rem;
  }

  @media (max-width: 980px) {
    .cards,
    .skeleton-list {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 720px) {
    .hero {
      padding-top: 12px;
      padding-bottom: 8px;
    }

    .hero h1 {
      font-size: 2rem;
    }

    .search-body {
      padding-top: 10px;
      padding-bottom: 40px;
    }

    .results-bar {
      align-items: center;
    }

    .results-bar__actions {
      width: 100%;
    }

    .map-open-btn {
      flex: 1;
    }

    .share-search span {
      display: none;
    }

    .share-search {
      width: 38px;
      min-height: 38px;
      padding: 0;
      flex: none;
    }

    .skeleton-photo {
      aspect-ratio: 16 / 9;
    }
  }
</style>
