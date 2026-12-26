<script lang="ts">
  import { onMount } from 'svelte';
  import type { City, FocusRequest, Listing } from '../types';
  import { formatNumber, pluralPL } from '../format';
  import MapPanel from './MapPanel.svelte';
  import InfoTip from './InfoTip.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    listings: Listing[];
    city: City;
    radiusKm?: number | null;
    focusRequest?: FocusRequest | null;
    onClose: () => void;
    onOpenOffer: (listing: Listing) => void;
    onOpenPrivacy: () => void;
  }

  let { listings, city, radiusKm = null, focusRequest = null, onClose, onOpenOffer, onOpenPrivacy }: Props = $props();

  let dialogEl: HTMLDialogElement;
  let closeBtnEl: HTMLButtonElement | undefined = $state();

  const mappedCount = $derived(listings.filter((l) => l.latitude != null && l.longitude != null).length);
  const exactCount = $derived(listings.filter((l) => l.latitude != null && l.longitude != null && l.geoPrecision !== 'approx').length);
  const approxCount = $derived(mappedCount - exactCount);

  onMount(() => {
    if (dialogEl && !dialogEl.open) dialogEl.showModal();
    // Focus the close button, not the InfoTip (which would open its popover on focus).
    closeBtnEl?.focus();
  });

  function closeDialog() {
    dialogEl?.close();
  }

  function handleClose() {
    onClose();
  }

  function handleBackdrop(event: MouseEvent) {
    if (event.target === dialogEl) closeDialog();
  }

  function handleOpenOffer(listing: Listing) {
    onClose();
    onOpenOffer(listing);
  }
</script>

<dialog
  bind:this={dialogEl}
  class="sheet map-dialog"
  aria-labelledby="map-dialog-title"
  onclick={handleBackdrop}
  onclose={handleClose}
>
  <div class="map-dialog__shell">
    <div class="map-dialog__head">
      <div class="map-dialog__title">
        <div class="map-dialog__title-row">
          <h2 id="map-dialog-title">Mapa ofert</h2>
          <span class="map-dialog__count tabular" title="Oferty ze współrzędnymi">{mappedCount}</span>
          <InfoTip label="O mapie, pinezkach i kafelkach" size={18}>
            <p>
              {listings.length} {pluralPL(listings.length, 'oferta', 'oferty', 'ofert')} w wynikach · {mappedCount} na mapie
              ({exactCount} dokładnych, {approxCount} przybliżonych).
            </p>
            {#if radiusKm != null && radiusKm > 0 && city.center}
              <p class="tip-muted">Przerywana obwódka: promień {formatNumber(radiusKm)} km wokół {city.label}.</p>
            {/if}
            <ul class="tip-list">
              <li>Pełne kółko — dokładna lokalizacja. Pierścień — lokalizacja przybliżona (OLX).</li>
              <li>Przy zbliżeniu pinezki pokazują pełną cenę miesięczną. Kliknij pinezkę, aby zobaczyć szczegóły.</li>
            </ul>
            <p class="tip-muted">
              Kafelki: OpenStreetMap, ładowane automatycznie. Wysyłamy tylko Origin strony (wymóg polityki OSM), bez
              ciasteczek.
            </p>
            <button class="link-btn" type="button" onclick={onOpenPrivacy}>Prywatność mapy</button>
          </InfoTip>
        </div>
      </div>
      <button bind:this={closeBtnEl} class="btn btn--icon btn--text" type="button" aria-label="Zamknij mapę" title="Zamknij (Esc)" onclick={closeDialog}>
        <Icon name="x" size={21} />
      </button>
    </div>
    <div class="map-dialog__body">
      <MapPanel
        {listings}
        {city}
        {radiusKm}
        {focusRequest}
        mode="dialog"
        onOpenOffer={handleOpenOffer}
      />
    </div>
  </div>
</dialog>

<style>
  .map-dialog {
    width: min(1180px, calc(100vw - 32px));
    height: min(88dvh, 900px);
    max-width: none;
    max-height: none;
    margin: auto;
    border-radius: var(--r-xl);
    background: var(--surface);
    box-shadow: var(--shadow-3);
    overflow: hidden;
    animation: modal-in var(--dur) var(--ease);
  }

  .map-dialog[open] {
    display: flex;
    flex-direction: column;
  }

  .map-dialog::backdrop {
    background: var(--scrim);
    backdrop-filter: blur(3px);
  }

  .map-dialog__shell {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  .map-dialog__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.75rem 0.9rem 0.7rem 1.25rem;
    border-bottom: 1px solid var(--outline-variant);
    background: var(--surface);
    flex: none;
  }

  .map-dialog__title {
    min-width: 0;
  }

  .map-dialog__title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.25rem 0.35rem;
  }

  .map-dialog__title h2 {
    font-family: var(--font-display);
    font-size: 1.5rem;
    line-height: 1.15;
    font-weight: 700;
    letter-spacing: -0.015em;
  }

  .map-dialog__count {
    display: inline-grid;
    place-items: center;
    min-width: 28px;
    height: 24px;
    padding: 0 0.5rem;
    border-radius: var(--r-full);
    background: var(--primary-container);
    color: var(--on-primary-container);
    font-size: 0.76rem;
    font-weight: 760;
  }

  .map-dialog__body {
    flex: 1;
    min-height: 0;
    display: flex;
    background: var(--surface-1);
  }

  .map-dialog__body :global(.map-panel) {
    flex: 1;
    width: 100%;
    min-width: 0;
  }

  @media (max-width: 640px) {
    .map-dialog {
      width: 100vw;
      height: 100dvh;
      max-width: 100vw;
      max-height: 100dvh;
      margin: 0;
      border-radius: 0;
      animation: none;
    }

    .map-dialog__head {
      padding: 0.7rem 0.7rem 0.65rem 1rem;
    }

    .map-dialog__title h2 {
      font-size: 1.3rem;
    }
  }
</style>
