<script lang="ts">
  import type { City, Listing } from '../types';
  import { cityFromName } from '../cities';
  import { formatArea, formatDate, formatDistance, formatPLN, formatRooms, toTelHref } from '../format';
  import { addressPrecisionLabel } from '../address';
  import { distanceFromCenterKm, originalOfferUrl, sourceLabel, uniqueOfferSources } from '../listing-utils';
  import { priceStatusLabel } from '../cost';
  import { cardCover } from '../images';
  import Icon from './Icon.svelte';

  interface Props {
    listing: Listing;
    city?: City;
    favorite: boolean;
    onOpen: (listing: Listing) => void;
    onToggleFavorite: (listing: Listing) => void;
    onShowMap?: (listing: Listing) => void;
  }

  let { listing, city, favorite, onOpen, onToggleFavorite, onShowMap }: Props = $props();

  const price = $derived(listing.price);
  const sources = $derived(uniqueOfferSources(listing));
  const statusClass = $derived(price.status === 'inclusive' ? 'inclusive' : price.status === 'itemized' ? 'itemized' : 'base');
  const statusLabel = $derived(priceStatusLabel(price));
  const precisionLabel = $derived(addressPrecisionLabel(listing.address));
  const phone = $derived(listing.contacts.phones[0] ?? null);
  const email = $derived(listing.contacts.emails[0] ?? null);
  const origUrl = $derived(originalOfferUrl(listing));
  const titleId = $derived(`listing-title-${listing.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`);
  const distanceKm = $derived(distanceFromCenterKm(listing, city ?? cityFromName(listing.city)));
  const hasCoords = $derived(listing.latitude != null && listing.longitude != null);
  const variableText = $derived(price.variable.join(' · '));
  const shownHighlights = $derived(listing.highlights.slice(0, 3));

  let imageFailed = $state(false);
  let photoIndex = $state(0);
  const photoCount = $derived(listing.images.length);
  const currentPhoto = $derived(listing.images[photoIndex] ?? listing.images[0] ?? '');
  const coverSrc = $derived(currentPhoto ? cardCover(currentPhoto) : '');
  const showPhoto = $derived(Boolean(coverSrc) && !imageFailed);

  function stepPhoto(delta: number) {
    if (photoCount < 2) return;
    photoIndex = (photoIndex + delta + photoCount) % photoCount;
    imageFailed = false;
  }

  let touchStartX = 0;
  let touchStartY = 0;
  let touchActive = false;
  let lastSwipeAt = 0;

  function handleTouchStart(event: TouchEvent) {
    if (event.touches.length !== 1) {
      touchActive = false;
      return;
    }
    const touch = event.touches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    touchActive = true;
  }

  function handleTouchEnd(event: TouchEvent) {
    if (!touchActive) return;
    touchActive = false;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    lastSwipeAt = Date.now();
    stepPhoto(dx < 0 ? 1 : -1);
  }

  function handleTouchCancel() {
    touchActive = false;
  }

  function handlePhotoClick() {
    if (Date.now() - lastSwipeAt < 450) return;
    onOpen(listing);
  }

  function lowerFirst(text: string): string {
    return text.length ? text[0].toLowerCase() + text.slice(1) : text;
  }

  const priceAria = $derived.by(() => {
    const parts = [`${formatPLN(price.basePrice)} najem`];
    for (const e of price.extras) parts.push(`${formatPLN(e.amount)} ${lowerFirst(e.label)}`);
    if (price.variable.length) parts.push(price.variable.join(', '));
    return `Cena łączna ${formatPLN(price.total)} miesięcznie: ${parts.join(' plus ')}`;
  });
</script>

<article class="listing-card card" aria-labelledby={titleId}>
  <div class="card-media-wrap">
    <button
      class="card-media {!showPhoto ? 'card-media--empty' : ''}"
      type="button"
      tabindex="-1"
      aria-hidden="true"
      onclick={handlePhotoClick}
      ontouchstart={handleTouchStart}
      ontouchend={handleTouchEnd}
      ontouchcancel={handleTouchCancel}
    >
      {#if showPhoto}
        <img
          class="card-photo"
          src={coverSrc}
          alt=""
          width="960"
          height="390"
          loading="lazy"
          decoding="async"
          referrerpolicy="no-referrer"
          onerror={() => (imageFailed = true)}
        />
        {#if photoCount > 1}
          <span class="photo-count">
            <Icon name="image" size={13} />
            <span class="tabular">{photoIndex + 1} / {photoCount}</span>
          </span>
        {/if}
      {:else}
        <span class="card-photo-placeholder">
          <Icon name="image" size={25} />
          <span>{photoCount === 0 ? 'Brak zdjęć' : 'Zdjęcie niedostępne'}</span>
        </span>
      {/if}
    </button>
    {#if photoCount > 1}
      <button
        class="card-nav card-nav--prev"
        type="button"
        aria-label={`Poprzednie zdjęcie (${photoIndex + 1} z ${photoCount})`}
        title="Poprzednie zdjęcie"
        onclick={() => stepPhoto(-1)}
      >
        <Icon name="chevron-right" size={18} stroke={2.2} />
      </button>
      <button
        class="card-nav card-nav--next"
        type="button"
        aria-label={`Następne zdjęcie (${photoIndex + 1} z ${photoCount})`}
        title="Następne zdjęcie"
        onclick={() => stepPhoto(1)}
      >
        <Icon name="chevron-right" size={18} stroke={2.2} />
      </button>
    {/if}
    <button
      class="card-favorite {favorite ? 'is-favorite' : ''}"
      type="button"
      aria-pressed={favorite}
      aria-label={favorite ? 'Usuń ofertę z Ulubionych' : 'Dodaj ofertę do Ulubionych'}
      title={favorite ? 'Usuń z Ulubionych' : 'Dodaj do Ulubionych'}
      onclick={() => onToggleFavorite(listing)}
    >
      <Icon name="heart" size={19} />
    </button>
  </div>

  <div class="card-body">
    <div class="card-top">
      <div class="badges">
        {#each sources as src (src)}
          <span class="badge badge--source badge--{src}"><span class="badge__dot"></span>{sourceLabel(src)}</span>
        {/each}
        {#if listing.isPrivate}
          <span class="badge badge--private">Bezpośrednio</span>
        {:else}
          <span class="badge badge--agency">Agencja</span>
        {/if}
        {#if listing.offers.length > 1}
          <span class="badge badge--neutral" title="To samo ogłoszenie znaleźliśmy w obu serwisach — pokazujemy je raz">Także na {sources.filter((s) => s !== listing.source).map(sourceLabel).join(', ')}</span>
        {/if}
        {#if listing.isDemo}
          <span class="badge badge--demo">Demo</span>
        {/if}
      </div>
      {#if listing.createdAt}
        <span class="date" title={`Dodano: ${formatDate(listing.createdAt)}`}>
          <Icon name="clock" size={14} />
          {formatDate(listing.createdAt)}
        </span>
      {/if}
    </div>

    <h3 class="card-title">
      <button id={titleId} class="title-link" type="button" onclick={() => onOpen(listing)}>{listing.title}</button>
    </h3>

    <div class="address-row">
      <span class="addr">
        <Icon name="map-pin" size={17} />
        <span>{listing.address.display}</span>
      </span>
      <span class="badge badge--neutral precision" title="Skąd pochodzi adres: dane portalu, opis ogłoszenia lub tylko dzielnica">
        {precisionLabel}
      </span>
    </div>

    <ul class="meta-row" aria-label="Podstawowe informacje">
      {#if listing.area != null}
        <li class="meta-item"><Icon name="ruler" size={15} />{formatArea(listing.area)}</li>
      {/if}
      {#if listing.rooms != null}
        <li class="meta-item"><Icon name="rooms" size={15} />{formatRooms(listing.rooms)}</li>
      {/if}
      {#if listing.floor}
        <li class="meta-item"><Icon name="building" size={15} />{listing.floor}</li>
      {/if}
      {#if listing.pricePerM2 != null}
        <li class="meta-item tabular">{formatPLN(listing.pricePerM2)}/m²</li>
      {/if}
      {#if distanceKm != null}
        <li class="meta-item" title="Odległość w linii prostej od centrum miasta">
          <Icon name="map-pin" size={15} />{formatDistance(distanceKm)} od centrum
        </li>
      {/if}
    </ul>

    {#if shownHighlights.length}
      <div class="highlights" aria-label="Udogodnienia">
        {#each shownHighlights as h (h)}
          <span class="highlight">{h}</span>
        {/each}
        {#if listing.highlights.length > shownHighlights.length}
          <span class="highlight highlight--more">+{listing.highlights.length - shownHighlights.length}</span>
        {/if}
      </div>
    {/if}

    <div class="price-panel" aria-label={priceAria}>
      <div class="price-head">
        <div class="price-main">
          <span class="price-total tabular">{formatPLN(price.total)}</span>
          <span class="price-unit">/ mies.</span>
        </div>
        <span class="badge badge--{statusClass}">{statusLabel}</span>
      </div>
      <p class="price-parts" aria-hidden="true">
        <span class="part"><span class="part__amount tabular">{formatPLN(price.basePrice)}</span> najem</span>
        {#each price.extras as extra (extra.label + extra.amount)}
          <span class="op">+</span>
          <span class="part"><span class="part__amount tabular">{formatPLN(extra.amount)}</span> {lowerFirst(extra.label)}</span>
        {/each}
        {#if variableText}
          <span class="op">+</span>
          <span class="part part--var">{variableText}</span>
        {/if}
        {#if !listing.enriched}
          <span class="part part--muted">brak opisu — cena może być niepełna</span>
        {/if}
      </p>
    </div>

    <footer class="card-footer">
      <div class="contacts">
        {#if phone}
          <a class="btn btn--sm btn--tonal" href={toTelHref(phone)} aria-label={`Zadzwoń pod numer ${phone}`}>
            <Icon name="phone" size={17} />
            <span class="tabular">{phone}</span>
          </a>
        {/if}
        {#if email}
          <a class="btn btn--sm btn--outline email-btn" href={`mailto:${email}`} aria-label={`Napisz e-mail na adres ${email}`}>
            <Icon name="mail" size={17} />
            <span>{email}</span>
          </a>
        {/if}
      </div>

      <div class="actions">
        {#if onShowMap && hasCoords}
          <button
            class="btn btn--icon btn--sm btn--outline"
            type="button"
            aria-label="Pokaż tę ofertę na mapie"
            title="Pokaż na mapie"
            onclick={() => onShowMap(listing)}
          >
            <Icon name="map-pin" size={18} />
          </button>
        {/if}
        <a
          class="btn btn--sm btn--outline source-link source-link--{listing.source}"
          href={origUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Otwórz oryginalne ogłoszenie na ${sourceLabel(listing.source)} (nowa karta)`}
        >
          <span>{sourceLabel(listing.source)}</span>
          <Icon name="external" size={15} />
        </a>
        <button class="btn btn--sm btn--filled" type="button" onclick={() => onOpen(listing)}>
          Szczegóły
          <Icon name="arrow-right" size={16} />
        </button>
      </div>
    </footer>
  </div>
</article>

<style>
  .listing-card {
    padding: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    transition:
      border-color var(--dur) var(--ease),
      box-shadow var(--dur) var(--ease);
  }

  .listing-card:hover {
    border-color: color-mix(in srgb, var(--outline) 62%, var(--outline-variant));
    box-shadow: var(--shadow-2);
  }

  .listing-card:focus-within {
    border-color: color-mix(in srgb, var(--primary) 45%, var(--outline-variant));
    box-shadow: var(--shadow-2);
  }

  .card-media-wrap {
    position: relative;
  }

  .card-media {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 6.8;
    padding: 0;
    border: 0;
    border-bottom: 1px solid color-mix(in srgb, var(--outline-variant) 75%, transparent);
    background: var(--surface-2);
    overflow: hidden;
    cursor: pointer;
    touch-action: pan-y;
  }

  .card-nav {
    position: absolute;
    top: 50%;
    z-index: 2;
    transform: translateY(-50%);
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid color-mix(in srgb, var(--outline-variant) 68%, transparent);
    background: color-mix(in srgb, var(--surface) 92%, transparent);
    color: var(--on-surface);
    box-shadow: var(--shadow-1);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    opacity: 0.9;
    transition:
      background-color var(--dur-fast) var(--ease),
      border-color var(--dur-fast) var(--ease),
      opacity var(--dur-fast) var(--ease),
      transform var(--dur-fast) var(--ease);
  }

  .card-nav:hover {
    background: var(--surface);
    border-color: var(--outline);
    opacity: 1;
  }

  .card-nav:focus-visible {
    outline: 3px solid var(--primary);
    outline-offset: 2px;
    opacity: 1;
  }

  .card-nav--prev {
    left: 10px;
    transform: translateY(-50%) rotate(180deg);
  }

  .card-nav--prev:hover {
    transform: translateY(-50%) rotate(180deg) scale(1.04);
  }

  .card-nav--next {
    right: 10px;
  }

  .card-nav--next:hover {
    transform: translateY(-50%) scale(1.04);
  }

  .card-favorite {
    position: absolute;
    top: 10px;
    right: 10px;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid color-mix(in srgb, var(--outline-variant) 76%, transparent);
    background: color-mix(in srgb, var(--surface) 93%, transparent);
    color: var(--on-surface);
    box-shadow: var(--shadow-1);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    transition:
      background-color var(--dur-fast) var(--ease),
      color var(--dur-fast) var(--ease),
      border-color var(--dur-fast) var(--ease),
      transform var(--dur-fast) var(--ease);
  }

  .card-favorite:hover {
    background: var(--surface);
    border-color: var(--outline);
    transform: translateY(-1px);
  }

  .card-favorite.is-favorite {
    background: var(--primary);
    border-color: transparent;
    color: var(--on-primary);
  }

  .card-favorite.is-favorite :global(.icon) {
    fill: currentColor;
  }

  .card-favorite:focus-visible {
    outline: 3px solid var(--primary);
    outline-offset: 2px;
  }

  .card-media--empty {
    aspect-ratio: 16 / 4;
    cursor: default;
  }

  .card-photo {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform var(--dur-slow) var(--ease);
  }

  .card-media:not(.card-media--empty):hover .card-photo {
    transform: scale(1.035);
  }

  .photo-count {
    position: absolute;
    right: 12px;
    bottom: 10px;
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    padding: 0.28rem 0.55rem;
    border-radius: var(--r-full);
    background: rgba(15, 18, 15, 0.74);
    color: #fff;
    font-size: 0.72rem;
    font-weight: 720;
    line-height: 1;
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
  }

  .card-photo-placeholder {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    background:
      radial-gradient(110% 130% at 18% 0%, color-mix(in srgb, var(--primary-container) 55%, transparent), transparent 62%),
      var(--surface-2);
    color: var(--on-surface-muted);
    font-size: 0.76rem;
    font-weight: 620;
  }

  .card-body {
    padding: 1.05rem 1.2rem 1.05rem;
    display: flex;
    flex-direction: column;
    gap: 0.68rem;
    flex: 1;
  }

  .card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .badges {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .date {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.75rem;
    color: var(--on-surface-muted);
    white-space: nowrap;
  }

  .card-title {
    font-size: 1.13rem;
    line-height: 1.32;
    font-weight: 690;
    letter-spacing: -0.012em;
  }

  .title-link {
    display: inline;
    text-align: left;
    font: inherit;
    color: var(--on-surface);
    border-radius: 6px;
    overflow-wrap: anywhere;
  }

  .title-link:hover {
    color: var(--primary);
    text-decoration: underline;
    text-decoration-thickness: 1.5px;
    text-underline-offset: 3px;
  }

  .address-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.3rem 0.5rem;
    font-size: 0.88rem;
    color: var(--on-surface-variant);
  }

  .addr {
    display: inline-flex;
    align-items: flex-start;
    gap: 0.34rem;
    font-weight: 540;
    min-width: 0;
  }

  .addr :global(.icon) {
    margin-top: 3px;
    color: var(--on-surface-muted);
  }

  .precision {
    font-weight: 620;
  }

  .meta-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .meta-item {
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

  .meta-item :global(.icon) {
    color: var(--on-surface-muted);
  }

  .highlights {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .highlight {
    font-size: 0.74rem;
    font-weight: 620;
    color: var(--on-surface-variant);
    background: var(--surface-2);
    border-radius: var(--r-full);
    padding: 0.16rem 0.55rem;
  }

  .highlight--more {
    color: var(--on-surface-muted);
  }

  .price-panel {
    margin-top: 0.08rem;
    padding: 0.82rem 0.95rem 0.8rem;
    border-radius: var(--r-md);
    background:
      radial-gradient(120% 160% at 100% 0%, color-mix(in srgb, var(--primary-container) 38%, transparent), transparent 56%),
      var(--surface-1);
    border: 1px solid var(--outline-variant);
  }

  .price-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.4rem 0.7rem;
  }

  .price-main {
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
  }

  .price-total {
    font-size: clamp(1.62rem, 2.2vw, 1.9rem);
    font-weight: 770;
    letter-spacing: -0.028em;
    line-height: 1.04;
    color: var(--on-surface);
  }

  .price-unit {
    font-size: 0.83rem;
    font-weight: 550;
    color: var(--on-surface-muted);
  }

  .price-parts {
    margin-top: 0.42rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 6px;
    font-size: 0.82rem;
    line-height: 1.45;
    color: var(--on-surface-variant);
  }

  .part__amount {
    color: var(--on-surface);
    font-weight: 670;
  }

  .op {
    color: var(--on-surface-muted);
    font-weight: 650;
  }

  .part--var {
    font-style: italic;
    color: var(--on-surface-variant);
  }

  .part--included {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    color: var(--on-success-container);
    font-weight: 680;
  }

  .part--muted {
    color: var(--on-surface-muted);
  }

  .card-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.6rem;
    padding-top: 0.68rem;
    margin-top: 0.1rem;
    border-top: 1px dashed var(--outline-variant);
  }

  .contacts {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .contacts:empty {
    display: none;
  }

  .email-btn {
    max-width: 250px;
  }

  .email-btn span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-left: auto;
  }

  .source-link--olx {
    background: color-mix(in srgb, var(--olx-container) 62%, var(--surface));
    color: var(--on-olx-container);
    border-color: color-mix(in srgb, var(--olx) 24%, var(--outline-variant));
  }

  .source-link--olx:hover {
    background: var(--olx-container);
    border-color: color-mix(in srgb, var(--olx) 40%, var(--outline-variant));
  }

  .source-link--otodom {
    background: color-mix(in srgb, var(--otodom-container) 62%, var(--surface));
    color: var(--on-otodom-container);
    border-color: color-mix(in srgb, var(--otodom) 24%, var(--outline-variant));
  }

  .source-link--otodom:hover {
    background: var(--otodom-container);
    border-color: color-mix(in srgb, var(--otodom) 40%, var(--outline-variant));
  }

  @media (max-width: 640px) {
    .card-media {
      aspect-ratio: 16 / 9;
    }

    .card-media--empty {
      aspect-ratio: 16 / 5.5;
    }

    .card-body {
      padding: 0.95rem 1rem 0.95rem;
      gap: 0.6rem;
    }

    .price-panel {
      padding: 0.75rem 0.8rem;
    }

    .card-footer {
      align-items: stretch;
    }

    .actions {
      margin-left: 0;
      width: 100%;
      justify-content: flex-end;
    }

    .contacts {
      width: 100%;
    }

    .email-btn {
      max-width: 100%;
    }
  }
</style>
