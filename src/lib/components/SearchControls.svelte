<script lang="ts">
  import { untrack } from 'svelte';
  import type { SearchFilters, SortKey } from '../types';
  import { CITIES, getCity, resolveCityIdFromInput } from '../cities';
  import { SORT_OPTIONS } from '../router';
  import { activeFilterChips, clearFilterOptions, countActiveFilters } from '../listing-utils';
  import Icon from './Icon.svelte';

  interface Props {
    filters: SearchFilters;
    onChange: (next: SearchFilters) => void;
    onOpenFilters: () => void;
  }

  let { filters, onChange, onOpenFilters }: Props = $props();

  let searchInput: HTMLInputElement | undefined = $state();
  const city = $derived(getCity(filters.city));
  const cityLabel = $derived(city.id === 'all' ? 'Cała Polska' : city.label);
  let cityDraft = $state(untrack(() => (getCity(filters.city).id === 'all' ? 'Cała Polska' : getCity(filters.city).label)));
  const chips = $derived(activeFilterChips(filters));
  const activeCount = $derived(countActiveFilters(filters));

  $effect(() => {
    const c = getCity(filters.city);
    cityDraft = c.id === 'all' ? 'Cała Polska' : c.label;
  });

  function emit(patch: Partial<SearchFilters>) {
    onChange({ ...filters, ...patch });
  }

  function commitCity() {
    const trimmed = cityDraft.trim();
    if (!trimmed) {
      cityDraft = cityLabel;
      return;
    }
    const nextCity = resolveCityIdFromInput(cityDraft, filters.city);
    const canonical = getCity(nextCity);
    cityDraft = canonical.id === 'all' ? 'Cała Polska' : canonical.label;
    if (nextCity === filters.city) return;
    const nextSort: SortKey = nextCity === 'all' && filters.sort === 'distance_asc' ? 'district_asc' : filters.sort;
    emit({
      city: nextCity,
      sort: nextSort,
      radiusKm: nextCity === 'all' ? null : filters.radiusKm,
      page: 1
    });
  }

  function handleCityKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitCity();
    } else if (event.key === 'Escape') {
      cityDraft = cityLabel;
      (event.currentTarget as HTMLInputElement).blur();
    }
  }

  function handleSort(event: Event) {
    emit({ sort: (event.currentTarget as HTMLSelectElement).value as SortKey, page: 1 });
  }

  function clearQuery() {
    emit({ q: '', page: 1 });
    searchInput?.focus();
  }
</script>

<section class="controls" aria-label="Wyszukiwanie, sortowanie i filtry">
  <div class="controls__inner">
    <div class="controls__row">
      <div class="search-field">
        <label class="sr-only" for="field-q">Słowa kluczowe w ogłoszeniu</label>
        <Icon name="search" size={19} class="search-field__icon" />
        <input
          id="field-q"
          class="input search-input"
          type="search"
          placeholder="Szukaj: balkon, garaż, umeblowane…"
          autocomplete="off"
          spellcheck="false"
          bind:this={searchInput}
          value={filters.q}
          oninput={(e) => emit({ q: e.currentTarget.value, page: 1 })}
        />
        {#if filters.q}
          <button class="search-clear" type="button" aria-label="Wyczyść słowo kluczowe" title="Wyczyść" onclick={clearQuery}>
            <Icon name="x" size={17} />
          </button>
        {/if}
      </div>

      <div class="select-wrap select-wrap--with-lead">
        <label class="sr-only" for="field-city">Miasto lub miejscowość</label>
        <Icon name="building" size={18} class="select-wrap__lead" />
        <input
          id="field-city"
          class="input city-input"
          type="text"
          list="city-options"
          autocomplete="off"
          spellcheck="false"
          placeholder="Miasto lub miejscowość"
          title="Wpisz nazwę miejscowości lub wybierz z listy"
          bind:value={cityDraft}
          onchange={commitCity}
          onkeydown={handleCityKeydown}
        />
        <datalist id="city-options">
          {#each CITIES as c}
            <option value={c.id === 'all' ? 'Cała Polska' : c.label}></option>
          {/each}
        </datalist>
        <Icon name="chevron-down" size={16} class="select-wrap__icon" />
      </div>

      <div class="select-wrap">
        <label class="sr-only" for="field-sort">Sortowanie wyników</label>
        <select id="field-sort" class="select" value={filters.sort} onchange={handleSort}>
          {#each SORT_OPTIONS as option}
            {#if option.value === 'distance_asc' && city.id === 'all'}
              <option value={option.value} disabled>Najbliżej centrum (wybierz miasto)</option>
            {:else}
              <option value={option.value}>{option.label}</option>
            {/if}
          {/each}
        </select>
        <Icon name="chevron-down" size={16} class="select-wrap__icon" />
      </div>

      <button
        class="btn btn--tonal filters-btn"
        type="button"
        aria-haspopup="dialog"
        aria-label={activeCount ? `Filtry, aktywne filtry: ${activeCount}` : 'Filtry'}
        onclick={onOpenFilters}
      >
        <Icon name="sliders" size={19} />
        <span>Filtry</span>
        {#if activeCount > 0}
          <span class="filters-count" aria-hidden="true">{activeCount}</span>
        {/if}
      </button>
    </div>

    {#if chips.length > 0}
      <div class="active-row" aria-label="Aktywne filtry">
        {#each chips as chip (chip.key)}
          <span class="chip chip--filter">
            <span>{chip.label}</span>
            <button
              class="chip__x"
              type="button"
              aria-label={`Usuń filtr: ${chip.label}`}
              title={`Usuń filtr: ${chip.label}`}
              onclick={() => onChange({ ...chip.remove(filters), page: 1 })}
            >
              <Icon name="x" size={14} stroke={2.2} />
            </button>
          </span>
        {/each}
        <button class="btn btn--text btn--sm clear-all" type="button" onclick={() => emit(clearFilterOptions(filters))}>
          Wyczyść filtry
        </button>
      </div>
    {/if}
  </div>
</section>

<style>
  .controls {
    position: sticky;
    top: var(--appbar-h);
    z-index: 50;
    background: color-mix(in srgb, var(--surface) 90%, transparent);
    backdrop-filter: blur(16px) saturate(1.2);
    -webkit-backdrop-filter: blur(16px) saturate(1.2);
    border-bottom: 1px solid color-mix(in srgb, var(--outline-variant) 85%, transparent);
  }

  .controls__inner {
    max-width: var(--container);
    margin: 0 auto;
    padding: 12px var(--gutter);
    display: flex;
    flex-direction: column;
    gap: 9px;
  }

  .controls__row {
    display: grid;
    grid-template-columns: minmax(220px, 1.45fr) minmax(170px, 0.62fr) minmax(230px, 0.92fr) auto;
    gap: 10px;
    align-items: center;
  }

  .search-field {
    position: relative;
    min-width: 0;
  }

  .search-field :global(.search-field__icon) {
    position: absolute;
    left: 15px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--on-surface-muted);
    pointer-events: none;
    z-index: 1;
  }

  .search-input {
    height: 46px;
    padding-left: 43px;
    padding-right: 44px;
    border-radius: var(--r-full);
    background: var(--surface);
    box-shadow: none;
  }

  .search-input::-webkit-search-cancel-button,
  .search-input::-webkit-search-decoration {
    -webkit-appearance: none;
    appearance: none;
  }

  .search-clear {
    position: absolute;
    right: 5px;
    top: 50%;
    transform: translateY(-50%);
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: var(--on-surface-variant);
    transition: background-color var(--dur-fast) var(--ease);
  }

  .search-clear:hover {
    background: var(--surface-2);
    color: var(--on-surface);
  }

  .select {
    height: 46px;
    border-radius: var(--r-full);
    background: var(--surface);
    font-size: 0.9rem;
    font-weight: 560;
    text-overflow: ellipsis;
  }

  .select-wrap--with-lead .city-input {
    height: 46px;
    padding-left: 2.4rem;
    padding-right: 2.35rem;
    border-radius: var(--r-full);
    background: var(--surface);
    font-size: 0.9rem;
    font-weight: 560;
    text-overflow: ellipsis;
  }

  .filters-btn {
    height: 46px;
    padding: 0 1.05rem;
    gap: 0.45rem;
  }

  .filters-count {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 22px;
    padding: 0 6px;
    border-radius: var(--r-full);
    background: var(--primary);
    color: var(--on-primary);
    font-size: 0.72rem;
    font-weight: 750;
    line-height: 1;
  }

  .active-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
  }

  .clear-all {
    margin-left: 2px;
  }

  @media (max-width: 1023px) {
    .controls__row {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    }

    .search-field {
      grid-column: 1 / -1;
    }
  }

  @media (max-width: 640px) {
    .controls {
      position: static;
      top: auto;
    }

    .controls__inner {
      padding-top: 10px;
      padding-bottom: 10px;
    }

    .controls__row {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 8px;
    }

    .filters-btn {
      grid-column: 1 / -1;
      height: 42px;
    }

    .search-input,
    .select,
    .select-wrap--with-lead .city-input {
      height: 44px;
    }

    .active-row {
      flex-wrap: nowrap;
      overflow-x: auto;
      padding-bottom: 3px;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
    }

    .active-row::-webkit-scrollbar {
      display: none;
    }

    .active-row > * {
      flex: none;
    }
  }
</style>
