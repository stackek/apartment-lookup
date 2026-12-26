<script lang="ts">
  import type { FavoriteOffer } from '../favorites';
  import { MAX_FAVORITES } from '../favorites';
  import { formatArea, formatPLN, formatRooms } from '../format';
  import { sourceLabel } from '../listing-utils';
  import { cardCover } from '../images';
  import InfoTip from './InfoTip.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    favorites: FavoriteOffer[];
    searchHref: string;
    onOpenFavorite: (favorite: FavoriteOffer) => void;
    onRemoveFavorite: (favorite: FavoriteOffer) => void;
  }

  let { favorites, searchHref, onOpenFavorite, onRemoveFavorite }: Props = $props();

  function hideBrokenImage(event: Event) {
    (event.currentTarget as HTMLImageElement).hidden = true;
  }
</script>

<div class="favorites-view">
  <header class="favorites-head">
    <div class="favorites-head__row">
      <h1 id="favorites-heading" tabindex="-1">Ulubione</h1>
      {#if favorites.length > 0}
        <span class="badge badge--neutral tabular" aria-label={`${favorites.length} zapisanych ofert`}>{favorites.length}</span>
      {/if}
      <InfoTip label="Jak działają Ulubione" size={19}>
        <p><strong>Zapisane oferty zostają tylko na tym urządzeniu.</strong></p>
        <ul class="tip-list">
          <li>Trzymamy je w trwałych cookies pierwszej strony (do 2 lat).</li>
          <li>Nic z Ulubionych nie jest wysyłane na serwer ani do portali.</li>
          <li>Możesz zapisać do {MAX_FAVORITES} ofert. Serce na karcie dodaje lub usuwa ofertę.</li>
          <li>Karta pokazuje dane z chwili zapisania; szczegóły po otwarciu pobieramy aktualne.</li>
        </ul>
      </InfoTip>
    </div>
    <p>Twoje zapisane mieszkania — dostępne po powrocie na tej przeglądarce.</p>
  </header>

  {#if favorites.length === 0}
    <section class="fav-empty card" aria-labelledby="fav-empty-title">
      <div class="fav-empty__icon"><Icon name="heart" size={30} /></div>
      <h2 id="fav-empty-title">Nie masz jeszcze Ulubionych</h2>
      <p>
        Kliknij serce na karcie oferty albo na stronie ogłoszenia, żeby zapisać ją w cookies na tym urządzeniu.
      </p>
      <a class="btn btn--filled" href={searchHref}>
        <Icon name="search" size={17} /> Szukaj mieszkań
      </a>
    </section>
  {:else}
    <div class="favorites-grid" aria-live="polite">
      {#each favorites as favorite (favorite.source + ':' + favorite.sourceId)}
        <article class="fav-card card">
          <div class="fav-media">
            <span class="fav-media__placeholder" aria-hidden="true"><Icon name="heart" size={28} /></span>
            {#if favorite.image}
              <img
                src={cardCover(favorite.image)}
                alt=""
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
                onerror={hideBrokenImage}
              />
            {/if}
          </div>

          <div class="fav-body">
            <div class="fav-top">
              <span class="badge badge--source badge--{favorite.source}">
                <span class="badge__dot"></span>{sourceLabel(favorite.source)}
              </span>
            </div>

            <h2 class="fav-title">
              <button class="fav-title__btn" type="button" onclick={() => onOpenFavorite(favorite)}>
                {favorite.title}
              </button>
            </h2>

            {#if favorite.address}
              <p class="fav-address">
                <Icon name="map-pin" size={17} />
                <span>{favorite.address}</span>
              </p>
            {/if}

            {#if favorite.area != null || favorite.rooms != null}
              <ul class="fav-meta" aria-label="Podstawowe informacje">
                {#if favorite.area != null}
                  <li><Icon name="ruler" size={15} />{formatArea(favorite.area)}</li>
                {/if}
                {#if favorite.rooms != null}
                  <li><Icon name="rooms" size={15} />{formatRooms(favorite.rooms)}</li>
                {/if}
              </ul>
            {/if}

            <div class="fav-price">
              <strong class="tabular">{formatPLN(favorite.totalPrice)}</strong>
              <span>/ mies.</span>
            </div>

            <div class="fav-actions">
              <button class="btn btn--sm btn--outline" type="button" onclick={() => onRemoveFavorite(favorite)}>
                <Icon name="heart" size={17} /> Usuń
              </button>
              <button class="btn btn--sm btn--filled" type="button" onclick={() => onOpenFavorite(favorite)}>
                Szczegóły <Icon name="arrow-right" size={16} />
              </button>
            </div>
          </div>
        </article>
      {/each}
    </div>
  {/if}
</div>

<style>
  .favorites-view {
    max-width: var(--container);
    margin: 0 auto;
    padding: 16px var(--gutter) 56px;
  }

  .favorites-head {
    margin-bottom: 16px;
  }

  .favorites-head__row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    min-width: 0;
  }

  .favorites-head h1 {
    font-family: var(--font-display);
    font-size: clamp(1.9rem, 3.2vw, 2.7rem);
    line-height: 1;
    letter-spacing: -0.03em;
    font-weight: 700;
    color: var(--on-surface);
    border-radius: 8px;
  }

  .favorites-head h1:focus {
    outline: none;
  }

  .favorites-head h1:focus-visible {
    outline: 3px solid var(--primary);
    outline-offset: 4px;
  }

  .favorites-head > p {
    margin-top: 0.45rem;
    font-size: 0.92rem;
    color: var(--on-surface-variant);
  }

  .fav-empty {
    max-width: 600px;
    margin: 28px auto 0;
    padding: 2.2rem 1.5rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.7rem;
    text-align: center;
  }

  .fav-empty__icon {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: var(--primary-container);
    color: var(--on-primary-container);
  }

  .fav-empty h2 {
    font-size: 1.25rem;
    font-weight: 720;
  }

  .fav-empty p {
    max-width: 42ch;
    font-size: 0.9rem;
    line-height: 1.55;
    color: var(--on-surface-variant);
    margin-bottom: 0.35rem;
  }

  .favorites-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    align-items: stretch;
  }

  .fav-card {
    padding: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    transition:
      border-color var(--dur) var(--ease),
      box-shadow var(--dur) var(--ease);
  }

  .fav-card:hover {
    border-color: color-mix(in srgb, var(--outline) 62%, var(--outline-variant));
    box-shadow: var(--shadow-2);
  }

  .fav-media {
    position: relative;
    aspect-ratio: 16 / 6.8;
    overflow: hidden;
    display: grid;
    place-items: center;
    background:
      radial-gradient(110% 130% at 18% 0%, color-mix(in srgb, var(--primary-container) 55%, transparent), transparent 62%),
      var(--surface-2);
    border-bottom: 1px solid color-mix(in srgb, var(--outline-variant) 75%, transparent);
  }

  .fav-media__placeholder {
    color: var(--on-surface-muted);
  }

  .fav-media img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .fav-body {
    padding: 1.05rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    flex: 1;
  }

  .fav-top {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .fav-title {
    font-size: 1.12rem;
    line-height: 1.32;
    font-weight: 690;
    letter-spacing: -0.012em;
  }

  .fav-title__btn {
    display: inline;
    text-align: left;
    font: inherit;
    color: var(--on-surface);
    border-radius: 6px;
    overflow-wrap: anywhere;
  }

  .fav-title__btn:hover {
    color: var(--primary);
    text-decoration: underline;
    text-decoration-thickness: 1.5px;
    text-underline-offset: 3px;
  }

  .fav-address {
    display: flex;
    align-items: flex-start;
    gap: 0.34rem;
    font-size: 0.88rem;
    color: var(--on-surface-variant);
    font-weight: 540;
  }

  .fav-address :global(.icon) {
    margin-top: 3px;
    color: var(--on-surface-muted);
    flex: none;
  }

  .fav-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    list-style: none;
    padding: 0;
  }

  .fav-meta li {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.24rem 0.58rem;
    border-radius: var(--r-full);
    background: var(--surface-1);
    border: 1px solid color-mix(in srgb, var(--outline-variant) 65%, transparent);
    font-size: 0.8rem;
    font-weight: 540;
    color: var(--on-surface-variant);
    white-space: nowrap;
  }

  .fav-meta :global(.icon) {
    color: var(--on-surface-muted);
  }

  .fav-price {
    margin-top: auto;
    padding-top: 0.2rem;
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
    color: var(--on-surface-variant);
  }

  .fav-price strong {
    font-size: 1.35rem;
    letter-spacing: -0.02em;
    color: var(--on-surface);
  }

  .fav-price span {
    font-size: 0.78rem;
    color: var(--on-surface-muted);
  }

  .fav-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 0.75rem;
    border-top: 1px solid var(--outline-variant);
  }

  @media (max-width: 760px) {
    .favorites-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 440px) {
    .fav-actions .btn {
      flex: 1;
    }
  }
</style>
