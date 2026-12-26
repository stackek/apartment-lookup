<script lang="ts">
  import { onMount } from 'svelte';
  import { getStorageSummary } from '../storage';
  import { loadFavorites } from '../favorites';
  import Icon from './Icon.svelte';

  interface Props {
    onClose: () => void;
    onClearData: () => void;
    onToast: (text: string) => void;
  }

  let { onClose, onClearData, onToast }: Props = $props();

  let dialogEl: HTMLDialogElement;
  const initialSummary = getStorageSummary();
  let cachedDetails = $state(initialSummary.cachedDetails);
  let cachedTowns = $state(initialSummary.cachedTowns);
  let favoritesCount = $state(loadFavorites().length);

  onMount(() => {
    dialogEl.showModal();
  });

  function closeDialog() {
    dialogEl.close();
  }

  function handleClose() {
    onClose();
  }

  function handleBackdrop(event: MouseEvent) {
    if (event.target === dialogEl) closeDialog();
  }

  function clearData() {
    onClearData();
    cachedDetails = 0;
    cachedTowns = 0;
    favoritesCount = 0;
  }
</script>

<dialog
  bind:this={dialogEl}
  class="sheet modal privacy-dialog"
  aria-labelledby="privacy-title"
  onclick={handleBackdrop}
  onclose={handleClose}
>
  <div class="dialog-head">
    <div>
      <h2 id="privacy-title">Prywatność bez drobnego druku</h2>
      <p>Klucz działa w całości w Twojej przeglądarce. Nie mamy backendu, kont ani analityki.</p>
    </div>
    <button class="btn btn--icon btn--text" type="button" aria-label="Zamknij okno prywatności" onclick={closeDialog}>
      <Icon name="x" size={21} />
    </button>
  </div>

  <div class="dialog-body privacy-body">
    <div class="privacy-highlight">
      <span class="privacy-highlight__icon"><Icon name="shield" size={22} /></span>
      <div>
        <strong>Zero analityki, reklam i cookies śledzących.</strong>
        <p>Brak zewnętrznych fontów, skryptów śledzących i banerów zgód. Zdjęcia, kafelki mapy i Ulubione działają bez wysyłania Twoich danych do nas — Ulubione zapisują funkcjonalne ciasteczka tylko na tej stronie.</p>
      </div>
    </div>

    <section class="privacy-section">
      <h3>Kto widzi Twoje zapytania?</h3>
      <ul class="data-list">
        <li>
          <div class="data-list__head">
            <strong>OLX</strong>
            <span class="badge badge--olx">bezpośrednio</span>
          </div>
          <p>
            Strony OLX pozwalają stronom czytać swoje dane, więc przeglądarka łączy się z OLX bezpośrednio.
            OLX widzi Twoje IP i wyszukiwane frazy — podobnie jak przy zwykłym wejściu na ich stronę. Nie wysyłamy
            ciasteczek ani referrera. Jeśli bezpośrednie połączenie z OLX zostanie zablokowane (np. przez sieć lub
            ochronę antybotową), zapytanie automatycznie trafi do tego samego przekaźnika CORS.
          </p>
        </li>
        <li>
          <div class="data-list__head">
            <strong>Otodom</strong>
            <span class="badge badge--otodom">publiczny przekaźnik CORS</span>
          </div>
          <p>
            Otodom nie pozwala stronom czytać swoich odpowiedzi, a GitHub Pages nie ma backendu. Dlatego zapytania
            do Otodom przechodzą przez publiczny przekaźnik CORS (domyślnie <code>cors.dev</code>, awaryjnie{' '}
            <code>codetabs.app</code>). Przekaźnik widzi Twoje IP i adres zapytania. Możesz wyłączyć Otodom w
            filtrach albo wskazać własny przekaźnik zmienną <code>VITE_RELAYS</code> przy budowaniu.
          </p>
        </li>
        <li>
          <div class="data-list__head">
            <strong>OpenStreetMap (kafelki mapy)</strong>
            <span class="badge badge--neutral">automatycznie</span>
          </div>
          <p>
            Kafelki mapy ładują się od razu po otwarciu mapy z serwera <code>tile.openstreetmap.org</code> — bez
            klucza API. OSM widzi Twoje IP oraz Origin strony (np. <code>https://twoj-projekt.github.io</code>), co
            jest wymogiem polityki kafelkowej; nie wysyłamy pełnego adresu ani ciasteczek. Przy większym ruchu można
            wskazać inny otwarty serwer kafelków zmienną <code>VITE_TILE_URL</code>.
          </p>
        </li>
        <li>
          <div class="data-list__head">
            <strong>CDN OLX (zdjęcia)</strong>
            <span class="badge badge--neutral">automatycznie</span>
          </div>
          <p>
            Miniatury ofert i zdjęcia w ogłoszeniu ładują się automatycznie z serwera OLX (bez ciasteczek i bez
            referrera). CDN widzi Twoje IP.
          </p>
        </li>
        <li>
          <div class="data-list__head">
            <strong>OpenStreetMap Nominatim (własna miejscowość)</strong>
            <span class="badge badge--neutral">tylko spoza listy</span>
          </div>
          <p>
            Gdy wpiszesz miejscowość spoza podpowiadanej listy, wysyłamy jej nazwę do{' '}
            <code>nominatim.openstreetmap.org</code>, aby ustalić współrzędne i ścieżkę wyszukiwania. Zapytanie idzie
            bez ciasteczek i bez referrera; Nominatim widzi Twoje IP. Wynik zapisujemy lokalnie na 30 dni, żeby nie
            pytać ponownie.
          </p>
        </li>
      </ul>
    </section>

    <section class="privacy-section">
      <h3>Co zostaje na Twoim urządzeniu</h3>
      <p>
        Wybrany motyw, cache opisów Otodom (ważny 3 godziny) i współrzędne wpisanych miejscowości (ważne 30 dni)
        trzymamy w <code>localStorage</code>. Ulubione zapisujemy w trwałych cookies pierwszej strony
        (<code>klucz_fav_*</code>, do 2 lat, osobne ciasteczko na ofertę). Niczego z tego nie wysyłamy.
      </p>
      <div class="privacy-tags">
        <span class="chip chip--static"><Icon name="sun" size={15} /> Motyw</span>
        <span class="chip chip--static"><Icon name="copy" size={15} /> Cache Otodom: {cachedDetails}</span>
        <span class="chip chip--static"><Icon name="map-pin" size={15} /> Miejscowości: {cachedTowns}</span>
        <span class="chip chip--static"><Icon name="heart" size={15} /> Ulubione: {favoritesCount}</span>
      </div>
      <div class="privacy-actions">
        <button class="btn btn--danger btn--sm" type="button" onclick={clearData}>
          <Icon name="trash" size={17} /> Wyczyść dane aplikacji
        </button>
      </div>
    </section>

    <section class="privacy-section">
      <h3>Udostępnianie i linki</h3>
      <p>
        Link do oferty w Kluczu i link do wyszukiwania zawierają tylko to, co potrzebne: identyfikator oferty,
        miasto, filtry i sortowanie. Nie dodajemy parametrów śledzących. Na telefonie przycisk „Udostępnij”
        otwiera systemowy arkusz udostępniania (Web Share API), a gdy go brak — kopiuje link. Linki do oryginalnych
        ogłoszeń czyścimy z <code>utm_*</code> i podobnych parametrów, otwieramy z
        <code>rel="noopener noreferrer"</code> i bez referrera.
      </p>
    </section>

    <section class="privacy-section">
      <h3>Uczciwe sortowanie</h3>
      <p>
        Płatne wyróżnienia z OLX i Otodom nie zmieniają kolejności wyników i nie dostają etykiety „polecane”.
        Kolejność wynika wyłącznie z wybranego sortowania: ceny łącznej, ceny za m², odległości, dzielnicy,
        powierzchni lub daty.
      </p>
    </section>
  </div>

  <div class="dialog-foot">
    <span class="foot-note">Bez konta. Bez śledzenia. Bez kompromisów.</span>
    <button class="btn btn--filled" type="button" onclick={closeDialog}>Rozumiem</button>
  </div>
</dialog>

<style>
  .privacy-body {
    display: flex;
    flex-direction: column;
    gap: 1.15rem;
  }

  .privacy-highlight {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.9rem 1rem;
    border-radius: var(--r-md);
    background: color-mix(in srgb, var(--teal-container) 58%, var(--surface));
    border: 1px solid color-mix(in srgb, var(--teal) 24%, var(--outline-variant));
  }

  .privacy-highlight__icon {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 12px;
    flex: none;
    background: var(--surface);
    color: var(--teal);
  }

  .privacy-highlight strong {
    display: block;
    font-size: 0.94rem;
    font-weight: 700;
    color: var(--on-teal-container);
  }

  .privacy-highlight p {
    margin-top: 2px;
    font-size: 0.84rem;
    line-height: 1.5;
    color: var(--on-teal-container);
    opacity: 0.9;
  }

  .privacy-section h3 {
    font-size: 0.98rem;
    font-weight: 720;
    letter-spacing: -0.005em;
    margin-bottom: 0.45rem;
  }

  .privacy-section > p {
    font-size: 0.86rem;
    line-height: 1.58;
    color: var(--on-surface-variant);
  }

  .privacy-section code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.82em;
    padding: 1px 5px;
    border-radius: 6px;
    background: var(--surface-2);
    color: var(--on-surface);
  }

  .data-list {
    display: flex;
    flex-direction: column;
    gap: 9px;
  }

  .data-list li {
    padding: 0.75rem 0.85rem;
    border-radius: var(--r-sm);
    background: var(--surface-1);
    border: 1px solid var(--outline-variant);
  }

  .data-list__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    flex-wrap: wrap;
    margin-bottom: 0.3rem;
  }

  .data-list__head strong {
    font-size: 0.9rem;
    font-weight: 700;
  }

  .data-list p {
    font-size: 0.83rem;
    line-height: 1.52;
    color: var(--on-surface-variant);
  }

  .privacy-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 0.65rem;
  }

  .privacy-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 0.7rem;
  }

  .foot-note {
    font-size: 0.79rem;
    color: var(--on-surface-muted);
  }

  @media (max-width: 520px) {
    .foot-note {
      display: none;
    }

    .dialog-foot {
      justify-content: flex-end;
    }
  }
</style>
