<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { SearchFilters, SourceId } from '../types';
  import { CITIES, getCity, resolveCityIdFromInput } from '../cities';
  import { MAX_RADIUS_KM, parseOptionalNumber, parseRadiusKm } from '../format';
  import Icon from './Icon.svelte';
  import InfoTip from './InfoTip.svelte';

  interface Props {
    filters: SearchFilters;
    onApply: (next: SearchFilters) => void;
    onClose: () => void;
  }

  let { filters, onApply, onClose }: Props = $props();

  let dialogEl: HTMLDialogElement;
  let closeBtnEl: HTMLButtonElement | undefined = $state();
  let applying = false;

  const initial = untrack(() => {
    const initialCity = getCity(filters.city);
    return {
      cityInput: initialCity.id === 'all' ? 'Cała Polska' : initialCity.label,
      radiusStr: filters.radiusKm != null ? String(filters.radiusKm).replace('.', ',') : '',
      priceMinStr: filters.priceMin != null ? String(filters.priceMin) : '',
      priceMaxStr: filters.priceMax != null ? String(filters.priceMax) : '',
      areaMinStr: filters.areaMin != null ? String(filters.areaMin) : '',
      areaMaxStr: filters.areaMax != null ? String(filters.areaMax) : '',
      rooms: [...filters.rooms],
      sources: [...filters.sources],
      privateOnly: filters.privateOnly
    };
  });

  let cityInput = $state(initial.cityInput);
  let radiusStr = $state(initial.radiusStr);
  let priceMinStr = $state(initial.priceMinStr);
  let priceMaxStr = $state(initial.priceMaxStr);
  let areaMinStr = $state(initial.areaMinStr);
  let areaMaxStr = $state(initial.areaMaxStr);
  let rooms = $state<number[]>(initial.rooms);
  let sources = $state<SourceId[]>(initial.sources);
  let privateOnly = $state(initial.privateOnly);
  let errorMsg = $state('');

  const targetCityId = $derived(resolveCityIdFromInput(cityInput, filters.city));
  const targetCity = $derived(getCity(targetCityId));
  const isWholeCountry = $derived(targetCityId === 'all');

  $effect(() => {
    if (isWholeCountry && radiusStr !== '') radiusStr = '';
  });

  const ROOM_OPTIONS = [
    { value: 1, label: '1' },
    { value: 2, label: '2' },
    { value: 3, label: '3' },
    { value: 4, label: '4+' }
  ];

  onMount(() => {
    dialogEl.showModal();
    // Keep initial focus on the close button so an InfoTip is not opened automatically.
    closeBtnEl?.focus();
  });

  function closeDialog() {
    dialogEl.close();
  }

  function handleClose() {
    if (!applying) onClose();
  }

  function handleBackdrop(event: MouseEvent) {
    if (event.target === dialogEl) closeDialog();
  }

  function toggleRooms(value: number) {
    rooms = rooms.includes(value) ? rooms.filter((r) => r !== value) : [...rooms, value].sort((a, b) => a - b);
  }

  function toggleSource(source: SourceId) {
    if (sources.includes(source)) {
      if (sources.length === 1) return;
      sources = sources.filter((s) => s !== source);
    } else {
      sources = (['olx', 'otodom'] as SourceId[]).filter((s) => sources.includes(s) || s === source);
    }
  }

  function clearDraft() {
    cityInput = initial.cityInput;
    radiusStr = '';
    priceMinStr = '';
    priceMaxStr = '';
    areaMinStr = '';
    areaMaxStr = '';
    rooms = [];
    sources = ['olx', 'otodom'];
    privateOnly = false;
    errorMsg = '';
  }

  function apply() {
    const pmin = parseOptionalNumber(priceMinStr);
    const pmax = parseOptionalNumber(priceMaxStr);
    const amin = parseOptionalNumber(areaMinStr);
    const amax = parseOptionalNumber(areaMaxStr);
    const nextCity = targetCity.id;

    if (pmin != null && pmax != null && pmin > pmax) {
      errorMsg = 'Cena minimalna nie może być większa niż cena maksymalna.';
      return;
    }
    if (amin != null && amax != null && amin > amax) {
      errorMsg = 'Powierzchnia minimalna nie może być większa niż maksymalna.';
      return;
    }
    let radiusKm: number | null = null;
    if (nextCity !== 'all' && radiusStr.trim() !== '') {
      radiusKm = parseRadiusKm(radiusStr);
      if (radiusKm == null) {
        errorMsg = `Podaj poprawny promień większy od 0 (maksymalnie ${MAX_RADIUS_KM} km).`;
        return;
      }
    }
    errorMsg = '';
    const next: SearchFilters = {
      ...filters,
      city: nextCity,
      radiusKm,
      priceMin: pmin,
      priceMax: pmax,
      areaMin: amin,
      areaMax: amax,
      rooms: rooms.slice().sort((a, b) => a - b),
      sources: sources.length ? sources : ['olx', 'otodom'],
      privateOnly,
      page: 1
    };
    applying = true;
    dialogEl.close();
    onApply(next);
  }

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    apply();
  }
</script>

<dialog
  bind:this={dialogEl}
  class="sheet drawer filter-dialog"
  aria-labelledby="filters-title"
  onclick={handleBackdrop}
  onclose={handleClose}
>
  <form class="filter-form" onsubmit={handleSubmit}>
    <div class="dialog-head">
      <div class="dialog-head__title">
        <h2 id="filters-title">Filtry</h2>
        <InfoTip label="O filtrach" size={18}>
          <p>Zawęź wyniki. Cena dotyczy pełnego miesięcznego kosztu.</p>
        </InfoTip>
      </div>
      <button bind:this={closeBtnEl} class="btn btn--icon btn--text" type="button" aria-label="Zamknij filtry" onclick={closeDialog}>
        <Icon name="x" size={21} />
      </button>
    </div>

    <div class="dialog-body filter-body">
      {#if errorMsg}
        <div class="banner banner--error" role="alert">
          <Icon name="alert" size={19} />
          <div class="banner__body">{errorMsg}</div>
        </div>
      {/if}

      <section class="filter-section" aria-labelledby="filter-location">
        <div class="filter-heading">
          <h3 id="filter-location">Lokalizacja</h3>
          <InfoTip label="O miejscowości i promieniu" size={16}>
            <p>Możesz wpisać dowolną miejscowość w Polsce, nie tylko z listy. Dla miejscowości spoza listy ustalamy położenie przez OpenStreetMap Nominatim i zapamiętujemy je lokalnie na 30 dni.</p>
            <p>Promień liczymy w linii prostej od centrum wybranej miejscowości. Miasto jest tylko punktem środkowym — pokazujemy też oferty z okolic, jeśli mieszczą się w promieniu. Oferty bez współrzędnych włączamy tylko wtedy, gdy z ogłoszenia wynika wyłącznie wybrane miasto.</p>
          </InfoTip>
        </div>
        <div class="location-grid">
          <label class="field">
            <span class="field__label">Miasto lub miejscowość</span>
            <input
              class="input"
              type="text"
              list="filter-city-options"
              autocomplete="off"
              spellcheck="false"
              placeholder="np. Myślenice"
              bind:value={cityInput}
            />
          </label>
          <label class="field">
            <span class="field__label">Promień (tolerancja)</span>
            <span class="input-affix">
              <input
                class="input"
                type="text"
                inputmode="decimal"
                placeholder="np. 10"
                bind:value={radiusStr}
                disabled={isWholeCountry}
              />
              <span class="input-affix__suffix">km</span>
            </span>
          </label>
        </div>
        <datalist id="filter-city-options">
          {#each CITIES as c}
            <option value={c.id === 'all' ? 'Cała Polska' : c.label}></option>
          {/each}
        </datalist>
        {#if isWholeCountry}
          <p class="field__hint location-hint">Promień dotyczy wybranej miejscowości — wybierz miasto, aby go ustawić.</p>
        {:else}
          <p class="field__hint location-hint">Liczymy w linii prostej od centrum: {targetCity.label}. Miasto to tylko punkt środkowy — okoliczne oferty też się liczą. Oferty z samym miastem bez współrzędnych przechodzą, gdy to miasto się zgadza.</p>
        {/if}
      </section>

      <section class="filter-section" aria-labelledby="filter-price">
        <div class="filter-heading">
          <h3 id="filter-price">Cena łączna <span>/ miesiąc</span></h3>
          <InfoTip label="Jak działa filtr ceny" size={16}>
            <p>Najem + czynsz + media. Filtrujemy po wyliczonej cenie, nie po cenie z ogłoszenia.</p>
          </InfoTip>
        </div>
        <div class="range-grid">
          <label class="field">
            <span class="field__label">Od</span>
            <span class="input-affix">
              <input class="input" type="text" inputmode="numeric" placeholder="np. 2500" bind:value={priceMinStr} />
              <span class="input-affix__suffix">zł</span>
            </span>
          </label>
          <label class="field">
            <span class="field__label">Do</span>
            <span class="input-affix">
              <input class="input" type="text" inputmode="numeric" placeholder="np. 4500" bind:value={priceMaxStr} />
              <span class="input-affix__suffix">zł</span>
            </span>
          </label>
        </div>
      </section>

      <section class="filter-section" aria-labelledby="filter-area">
        <h3 id="filter-area">Powierzchnia</h3>
        <div class="range-grid">
          <label class="field">
            <span class="field__label">Od</span>
            <span class="input-affix">
              <input class="input" type="text" inputmode="decimal" placeholder="np. 35" bind:value={areaMinStr} />
              <span class="input-affix__suffix">m²</span>
            </span>
          </label>
          <label class="field">
            <span class="field__label">Do</span>
            <span class="input-affix">
              <input class="input" type="text" inputmode="decimal" placeholder="np. 70" bind:value={areaMaxStr} />
              <span class="input-affix__suffix">m²</span>
            </span>
          </label>
        </div>
      </section>

      <section class="filter-section" aria-labelledby="filter-rooms">
        <div class="filter-heading">
          <h3 id="filter-rooms">Pokoje</h3>
          <InfoTip label="O filtrze pokoi" size={16}>
            <p>Nie wybierając żadnej opcji, pokażemy wszystkie mieszkania.</p>
          </InfoTip>
        </div>
        <div class="chip-group" role="group" aria-labelledby="filter-rooms">
          {#each ROOM_OPTIONS as option}
            <button
              class="chip room-chip"
              type="button"
              aria-pressed={rooms.includes(option.value)}
              onclick={() => toggleRooms(option.value)}
            >
              {#if rooms.includes(option.value)}<Icon name="check" size={15} stroke={2.2} />{/if}
              {option.label}
            </button>
          {/each}
        </div>
      </section>

      <section class="filter-section" aria-labelledby="filter-sources">
        <div class="filter-heading">
          <h3 id="filter-sources">Źródła</h3>
          <InfoTip label="O źródłach danych" size={16}>
            <p>Otodom czytamy przez publiczny przekaźnik CORS (szczegóły w sekcji Prywatność). Możesz zostawić tylko OLX.</p>
          </InfoTip>
        </div>
        <div class="chip-group" role="group" aria-labelledby="filter-sources">
          <button
            class="chip source-chip"
            type="button"
            aria-pressed={sources.includes('olx')}
            onclick={() => toggleSource('olx')}
          >
            <span class="source-dot source-dot--olx"></span>
            OLX
            {#if sources.includes('olx')}<Icon name="check" size={15} stroke={2.2} />{/if}
          </button>
          <button
            class="chip source-chip"
            type="button"
            aria-pressed={sources.includes('otodom')}
            onclick={() => toggleSource('otodom')}
          >
            <span class="source-dot source-dot--otodom"></span>
            Otodom
            {#if sources.includes('otodom')}<Icon name="check" size={15} stroke={2.2} />{/if}
          </button>
        </div>
      </section>

      <section class="filter-section" aria-labelledby="filter-owner">
        <div class="switch-row">
          <div class="switch-label-row">
            <span class="switch-label" id="filter-owner">Tylko bezpośrednio od właściciela</span>
            <InfoTip label="O filtrze bezpośrednich ofert" size={16}>
              <p>Pomija oferty agencji i firm.</p>
            </InfoTip>
          </div>
          <button
            class="switch"
            type="button"
            role="switch"
            aria-checked={privateOnly}
            aria-labelledby="filter-owner"
            onclick={() => (privateOnly = !privateOnly)}
          >
            <span class="switch__thumb"></span>
          </button>
        </div>
      </section>
    </div>

    <div class="dialog-foot">
      <button class="btn btn--text" type="button" onclick={clearDraft}>Wyczyść filtry</button>
      <button class="btn btn--filled" type="submit">
        <Icon name="check" size={18} />
        Pokaż wyniki
      </button>
    </div>
  </form>
</dialog>

<style>
  .filter-form {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .filter-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0;
  }

  .filter-body > .banner {
    margin-bottom: 0.9rem;
  }

  .filter-section {
    padding: 0.95rem 0 1.05rem;
  }

  .filter-section + .filter-section {
    border-top: 1px solid var(--outline-variant);
  }

  .dialog-head__title {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .filter-heading {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.2rem 0.3rem;
  }

  .filter-section h3 {
    font-size: 0.98rem;
    font-weight: 700;
    letter-spacing: -0.005em;
  }

  .switch-label-row {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .filter-section h3 span {
    font-weight: 450;
    color: var(--on-surface-muted);
    font-size: 0.85rem;
  }

  .range-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 0.65rem;
  }

  .location-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
    gap: 10px;
    margin-top: 0.65rem;
  }

  .location-hint {
    margin-top: 0.5rem;
  }

  .chip-group {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 0.65rem;
  }

  .room-chip {
    min-width: 48px;
    justify-content: center;
    min-height: 38px;
  }

  .source-chip {
    min-height: 38px;
    padding: 0 0.9rem;
  }

  .source-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }

  .source-dot--olx {
    background: var(--olx);
  }

  .source-dot--otodom {
    background: var(--otodom);
  }

  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  .switch-label {
    display: block;
    font-size: 0.95rem;
    font-weight: 650;
  }

  @media (max-width: 640px) {
    .filter-form {
      max-height: 92dvh;
    }
  }

  @media (max-width: 420px) {
    .location-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
