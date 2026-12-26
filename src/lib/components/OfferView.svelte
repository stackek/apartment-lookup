<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import type { Listing, Route } from '../types';
  import { cityFromName } from '../cities';
  import { addressPrecisionLabel } from '../address';
  import { formatArea, formatDate, formatDistance, formatPLN, formatRooms, toTelHref } from '../format';
  import { distanceFromCenterKm, sourceLabel, uniqueOfferSources } from '../listing-utils';
  import { favoriteKey } from '../favorites';
  import { FAVORITES_HASH, buildCleanOfferHash, absoluteUrlForHash } from '../router';
  import { fetchOlxDetail } from '../olx';
  import { fetchOtodomOfferByUrl } from '../otodom';
  import { describeSourceError, isAbortError, sourceErrorDetails } from '../transport';
  import { findListing, rememberListing } from '../registry';
  import { getDemoListings } from '../demo';
  import { galleryFull, galleryThumb } from '../images';
  import { jumpToTop } from '../scroll';
  import PriceBreakdown from './PriceBreakdown.svelte';
  import MapPanel from './MapPanel.svelte';
  import InfoTip from './InfoTip.svelte';
  import Icon from './Icon.svelte';

  type OfferRoute = Extract<Route, { name: 'offer' }>;

  interface Props {
    route: OfferRoute;
    initialListing: Listing | null;
    favoriteKeys: ReadonlySet<string>;
    onBack: () => void;
    onToggleFavorite: (listing: Listing) => void;
    onShareOfferLink: (listing: Listing) => void;
    onCopyOfferLink: (listing: Listing) => void;
    onOpenMethod: () => void;
  }

  let {
    route,
    initialListing,
    favoriteKeys,
    onBack,
    onToggleFavorite,
    onShareOfferLink,
    onCopyOfferLink,
    onOpenMethod
  }: Props = $props();

  let listing = $state<Listing | null>(untrack(() => initialListing));
  let loading = $state(false);
  let refreshing = $state(false);
  let error = $state<string | null>(null);
  let errorDetails = $state<string[]>([]);
  let showAllPhotos = $state(false);
  let photoIndex = $state(0);
  let descExpanded = $state(false);
  let lightboxEl: HTMLDialogElement | undefined = $state();
  let lightboxCloseBtn: HTMLButtonElement | undefined = $state();

  let ctrl: AbortController | null = null;
  let started = false;

  const city = $derived(listing ? cityFromName(listing.city) : cityFromName(null));
  const sources = $derived(listing ? uniqueOfferSources(listing) : []);
  const distanceKm = $derived(listing ? distanceFromCenterKm(listing, city) : null);
  const isFavorite = $derived(listing ? favoriteKeys.has(favoriteKey(listing.source, listing.sourceId)) : false);
  const backLabel = $derived(route.back === FAVORITES_HASH ? 'Wróć do Ulubionych' : route.back ? 'Wróć do wyników' : 'Szukaj mieszkań');
  const shareUrl = $derived(
    listing ? absoluteUrlForHash(buildCleanOfferHash(listing.source, listing.sourceId, listing.url)) : ''
  );
  const initials = $derived.by(() => {
    const name = listing?.contacts.name?.trim();
    if (!name) return '';
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
  });

  const precisionText = $derived.by(() => {
    if (!listing) return '';
    const a = listing.address;
    const parts: string[] = [];
    if (a.precision === 'exact') {
      parts.push(a.source === 'structured' ? 'Adres z danych ogłoszenia.' : 'Adres odczytany z treści ogłoszenia.');
      if (listing.geoPrecision === 'approx') parts.push('Pinezka portalu wskazuje okolicę, nie dokładny budynek.');
      else parts.push('Pinezka pochodzi z ogłoszenia.');
    } else if (a.precision === 'approx') {
      parts.push('Ulica odczytana z ogłoszenia, bez numeru budynku.');
      parts.push('Pinezka może wskazywać okolicę.');
    } else {
      parts.push('Ogłoszenie nie podaje ulicy — znamy tylko dzielnicę lub miasto.');
    }
    if (a.source === 'description' && a.precision === 'exact') parts.push('Numer i ulica zostały rozpoznane automatycznie.');
    return parts.join(' ');
  });

  const galleryImages = $derived(listing ? listing.images.slice(0, 12) : []);
  const totalPhotos = $derived(listing?.images.length ?? 0);
  const galleryMosaic = $derived(galleryImages.length >= 3 && !showAllPhotos);
  const visiblePhotos = $derived(galleryMosaic ? galleryImages.slice(0, 3) : galleryImages);
  const photoLayout = $derived(
    galleryMosaic ? 'mosaic' : galleryImages.length === 1 ? 'single' : galleryImages.length === 2 && !showAllPhotos ? 'pair' : 'grid'
  );
  const activePhoto = $derived(listing && listing.images[photoIndex] ? galleryFull(listing.images[photoIndex]) : '');

  function openPhoto(index: number) {
    photoIndex = index;
    void tick().then(() => {
      if (lightboxEl && !lightboxEl.open) {
        lightboxEl.showModal();
        lightboxCloseBtn?.focus();
      }
    });
  }

  function closePhoto() {
    if (lightboxEl?.open) lightboxEl.close();
  }

  function stepPhoto(delta: number) {
    if (!listing) return;
    const count = listing.images.length;
    if (count < 2) return;
    photoIndex = (photoIndex + delta + count) % count;
  }

  function handleLightboxKey(event: KeyboardEvent) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepPhoto(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepPhoto(-1);
    }
  }

  let touchStartX = 0;
  let touchStartY = 0;
  let touchActive = false;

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
    stepPhoto(dx < 0 ? 1 : -1);
  }

  function handleTouchCancel() {
    touchActive = false;
  }

  function handleLightboxBackdrop(event: MouseEvent) {
    if (event.target === lightboxEl) closePhoto();
  }

  async function loadOffer(): Promise<void> {
    const existing = initialListing ?? findListing(route.source, route.id);
    if (existing) {
      listing = existing;
      if (existing.source === 'otodom' && !existing.enriched && route.url) {
        refreshing = true;
        ctrl = new AbortController();
        try {
          const res = await fetchOtodomOfferByUrl(route.url, ctrl.signal);
          listing = res.listing;
          rememberListing(res.listing);
        } catch (e) {
          if (!isAbortError(e)) {
            /* keep the available search data */
          }
        } finally {
          refreshing = false;
        }
      }
      return;
    }

    // Demo offers are shareable too (their URL points to the portal search page, so resolve by id first).
    const demo = getDemoListings().find((l) => l.source === route.source && l.sourceId === route.id);
    if (demo) {
      listing = demo;
      rememberListing(demo);
      return;
    }

    if (!route.url) {
      error = 'Ten link nie zawiera adresu oryginalnego ogłoszenia. Otwórz ofertę ponownie z wyników wyszukiwania.';
      errorDetails = [`Brak parametru u w adresie oferty (${route.source}/${route.id}).`];
      return;
    }

    loading = true;
    error = null;
    errorDetails = [];
    ctrl = new AbortController();
    try {
      const res =
        route.source === 'olx'
          ? await fetchOlxDetail(route.url, ctrl.signal)
          : await fetchOtodomOfferByUrl(route.url, ctrl.signal);
      listing = res.listing;
      rememberListing(res.listing);
      errorDetails = [];
    } catch (e) {
      if (isAbortError(e)) return;
      error = describeSourceError(e) || 'Nie udało się pobrać szczegółów oferty.';
      errorDetails = sourceErrorDetails(e);
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    jumpToTop();
    if (!started) {
      started = true;
      void loadOffer();
    }
    return () => {
      ctrl?.abort();
    };
  });

  onDestroy(() => {
    ctrl?.abort();
  });

  $effect(() => {
    const prev = document.title;
    if (listing) {
      document.title = `${listing.title} — ${formatPLN(listing.price.total)}/mies. | Klucz`;
    }
    return () => {
      document.title = prev;
    };
  });

  function selectShareInput(event: FocusEvent) {
    (event.currentTarget as HTMLInputElement).select();
  }
</script>

<div class="offer-view">
  <div class="offer-topbar">
    <button class="btn btn--text btn--sm" type="button" onclick={onBack}>
      <Icon name="arrow-left" size={18} />
      {backLabel}
    </button>
    {#if listing}
      <div class="offer-topbar__actions">
        <button
          class="btn btn--sm {isFavorite ? 'btn--tonal' : 'btn--outline'} fav-offer-btn"
          type="button"
          aria-pressed={isFavorite}
          onclick={() => onToggleFavorite(listing!)}
        >
          <Icon name="heart" size={17} />
          {isFavorite ? 'W Ulubionych' : 'Do Ulubionych'}
        </button>
        <button class="btn btn--outline btn--sm" type="button" onclick={() => onShareOfferLink(listing!)}>
          <Icon name="share" size={17} />
          Udostępnij ofertę
        </button>
      </div>
    {/if}
  </div>

  {#if loading}
    <div class="offer-loading card" role="status" aria-live="polite">
      <span class="spinner spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>Wczytujemy ofertę…</strong>
        <p>Pobieramy szczegóły bezpośrednio z {route.source === 'olx' ? 'OLX' : 'Otodom'}.</p>
      </div>
    </div>
    <div class="offer-skeleton" aria-hidden="true">
      <div class="skeleton" style="width:62%;height:44px;margin-bottom:12px"></div>
      <div class="skeleton" style="width:40%;height:20px;margin-bottom:22px"></div>
      <div class="skeleton" style="width:100%;height:330px;border-radius:22px;margin-bottom:16px"></div>
      <div class="skeleton" style="width:100%;height:180px;border-radius:22px"></div>
    </div>
  {:else if !listing}
    <div class="offer-error card" role="alert">
      <div class="offer-error__icon"><Icon name="alert" size={28} /></div>
      <h1>Nie udało się wczytać tej oferty</h1>
      <p>
        {error ?? 'Ogłoszenie mogło zostać usunięte albo portal chwilowo nie odpowiada.'}
        {#if errorDetails.length}
          <InfoTip label="Szczegóły błędu" size={17}>
            <ul class="tip-list">
              {#each errorDetails as detail}
                <li style="overflow-wrap:anywhere">{detail}</li>
              {/each}
            </ul>
          </InfoTip>
        {/if}
      </p>
      <div class="offer-error__actions">
        {#if route.url}
          <a
            class="btn btn--outline"
            href={route.url}
            target="_blank"
            rel="noopener noreferrer"
            referrerpolicy="no-referrer"
          >
            Otwórz oryginał na {route.source === 'olx' ? 'OLX' : 'Otodom'}
            <Icon name="external" size={17} />
          </a>
        {/if}
        <button class="btn btn--filled" type="button" onclick={onBack}>
          <Icon name="search" size={17} />
          Przejdź do wyszukiwania
        </button>
      </div>
    </div>
  {:else}
    <header class="offer-head">
      <div class="badges">
        {#each sources as src (src)}
          <span class="badge badge--source badge--{src}"><span class="badge__dot"></span>{sourceLabel(src)}</span>
        {/each}
        {#if listing.isPrivate}
          <span class="badge badge--private">Bezpośrednio od właściciela</span>
        {:else}
          <span class="badge badge--agency">Agencja / firma</span>
        {/if}
        {#if listing.offers.length > 1}
          <span class="badge badge--neutral">To samo ogłoszenie w obu serwisach</span>
        {/if}
        {#if listing.isDemo}
          <span class="badge badge--demo">Dane demo</span>
        {/if}
      </div>

      <h1 id="offer-title" tabindex="-1">{listing.title}</h1>

      <div class="offer-head__meta">
        <span class="offer-addr">
          <Icon name="map-pin" size={19} />
          <span>{listing.address.display}</span>
        </span>
        <span class="badge badge--neutral">{addressPrecisionLabel(listing.address)}</span>
        <InfoTip label="Skąd pochodzi adres i jak dokładna jest pinezka" size={17}>
          <p>{precisionText}</p>
          {#if listing.geoPrecision === 'approx' && listing.address.precision !== 'area'}
            <p class="tip-muted">Pinezka portalu wskazuje okolicę, nie konkretny budynek.</p>
          {/if}
        </InfoTip>
      </div>

      <ul class="meta-list" aria-label="Podstawowe informacje">
        {#if listing.area != null}
          <li><Icon name="ruler" size={16} />{formatArea(listing.area)}</li>
        {/if}
        {#if listing.rooms != null}
          <li><Icon name="rooms" size={16} />{formatRooms(listing.rooms)}</li>
        {/if}
        {#if listing.floor}
          <li><Icon name="building" size={16} />{listing.floor}</li>
        {/if}
        {#if listing.pricePerM2 != null}
          <li class="tabular">{formatPLN(listing.pricePerM2)}/m²</li>
        {/if}
        {#if distanceKm != null}
          <li><Icon name="map-pin" size={16} />{formatDistance(distanceKm)} od centrum</li>
        {/if}
        {#if listing.createdAt}
          <li><Icon name="clock" size={16} />Dodano {formatDate(listing.createdAt)}</li>
        {/if}
      </ul>
    </header>

    {#if refreshing}
      <div class="banner banner--info" role="status">
        <span class="spinner" aria-hidden="true"></span>
        <div class="banner__body">Uzupełniamy opis i pełne koszty z Otodom…</div>
      </div>
    {/if}

    <div class="offer-layout">
      <section class="area-photos photo-card card" aria-labelledby="photos-heading">
        <div class="section-head photo-card__head">
          <h2 id="photos-heading">
            Zdjęcia {#if totalPhotos > 0}<span class="section-count">({totalPhotos})</span>{/if}
          </h2>
          {#if totalPhotos > 3}
            <button class="btn btn--text btn--sm photos-toggle" type="button" onclick={() => (showAllPhotos = !showAllPhotos)}>
              {showAllPhotos
                ? 'Zwiń galerię'
                : totalPhotos > 12
                  ? `Pokaż więcej zdjęć (12 z ${totalPhotos})`
                  : `Pokaż wszystkie zdjęcia (${totalPhotos})`}
            </button>
          {/if}
        </div>
        {#if visiblePhotos.length === 0}
          <p class="empty-inline photo-card__empty">
            <Icon name="info" size={18} />
            <span>To ogłoszenie nie zawiera zdjęć.</span>
          </p>
        {:else}
          <div class="photo-grid photo-grid--{photoLayout}">
            {#each visiblePhotos as img, i (img + i)}
              <button
                class="photo-link {galleryMosaic && i === 0 ? 'photo-link--hero' : ''}"
                type="button"
                onclick={() => openPhoto(i)}
                aria-label={`Otwórz zdjęcie ${i + 1} z ${totalPhotos} w galerii`}
              >
                <img
                  src={galleryThumb(img)}
                  alt={`Zdjęcie ${i + 1} oferty: ${listing.title}`}
                  loading={i < 2 ? 'eager' : 'lazy'}
                  decoding="async"
                  referrerpolicy="no-referrer"
                />
                {#if !showAllPhotos && totalPhotos > visiblePhotos.length && i === visiblePhotos.length - 1}
                  <span class="photo-more">+{totalPhotos - visiblePhotos.length} zdjęć</span>
                {/if}
              </button>
            {/each}
          </div>
          {#if showAllPhotos && totalPhotos > 12}
            <p class="section-meta photo-more-note">Pokazujemy 12 z {totalPhotos} zdjęć — reszta jest w oryginalnym ogłoszeniu.</p>
          {/if}
        {/if}
      </section>

      <div class="area-price">
        <PriceBreakdown {listing} {onOpenMethod} />
      </div>

      <aside class="offer-aside" aria-label="Kontakt, oryginalne ogłoszenie i udostępnianie">
        <section class="aside-card card" aria-labelledby="contact-heading">
          <p class="eyebrow-sm" id="contact-heading">Kontakt</p>
          <div class="contact-person">
            <span class="avatar" aria-hidden="true">
              {#if initials}{initials}{:else}<Icon name="key" size={20} />{/if}
            </span>
            <strong class="contact-person__name">{listing.contacts.name ?? 'Ogłoszeniodawca'}</strong>
            {#if (listing.contacts.phones.length === 0 && listing.contacts.emails.length === 0) || listing.contacts.phoneMasked}
              <InfoTip label="Dlaczego kontakt może być dostępny tylko przez portal" size={17}>
                {#if listing.contacts.phoneMasked}
                  <p>Telefon w treści ogłoszenia jest częściowo ukryty. Pełny numer odsłonisz na portalu.</p>
                {/if}
                {#if listing.contacts.phones.length === 0 && listing.contacts.emails.length === 0}
                  <p>Ogłoszeniodawca nie podał telefonu ani e-maila w treści. Skontaktujesz się przez portal.</p>
                {/if}
              </InfoTip>
            {/if}
          </div>

          {#if listing.contacts.phones.length > 0}
            {#each listing.contacts.phones as phone (phone)}
              <a class="btn btn--filled btn--block" href={toTelHref(phone)} aria-label={`Zadzwoń pod numer ${phone}`}>
                <Icon name="phone" size={18} />
                <span class="tabular">{phone}</span>
              </a>
            {/each}
          {/if}
          {#if listing.contacts.emails.length > 0}
            {#each listing.contacts.emails as email (email)}
              <a class="btn btn--outline btn--block email-link" href={`mailto:${email}`} aria-label={`Napisz e-mail na adres ${email}`}>
                <Icon name="mail" size={18} />
                <span>{email}</span>
              </a>
            {/each}
          {/if}

          <div class="source-links">
            <div class="head-with-tip">
              <p class="eyebrow-sm">Oryginalne ogłoszenie</p>
              <InfoTip label="O linkach do oryginalnych ogłoszeń" size={16}>
                <p>Linki bez parametrów śledzących, otwierane bez referrera.</p>
              </InfoTip>
            </div>
            {#each listing.offers as offer (offer.source)}
              <a
                class="btn btn--block btn--{offer.source}"
                href={offer.url}
                target="_blank"
                rel="noopener noreferrer"
                referrerpolicy="no-referrer"
                aria-label={`Otwórz oryginalne ogłoszenie na ${sourceLabel(offer.source)} (nowa karta)`}
              >
                <span>Otwórz na {sourceLabel(offer.source)}</span>
                <Icon name="external" size={18} />
              </a>
            {/each}
          </div>
        </section>

        <section class="aside-card card share-card" aria-labelledby="share-heading">
          <div class="head-with-tip">
            <p class="eyebrow-sm" id="share-heading">Udostępnij tę ofertę</p>
            <InfoTip label="O linku do tej oferty" size={16} align="end">
              <p>Link prowadzi do tej oferty w Kluczu — z ceną, rozbiciem opłat i adresem.</p>
            </InfoTip>
          </div>
          <div class="share-link-row">
            <input
              class="input share-input"
              type="text"
              readonly
              value={shareUrl}
              aria-label="Link do tej oferty w Kluczu"
              onfocus={selectShareInput}
            />
            <button class="btn btn--tonal btn--sm" type="button" onclick={() => onCopyOfferLink(listing!)}>
              <Icon name="copy" size={17} />
              Kopiuj
            </button>
          </div>
        </section>
      </aside>

      <section class="area-desc offer-section card" aria-labelledby="desc-heading">
        <div class="section-head">
          <h2 id="desc-heading">Opis ogłoszenia</h2>
        </div>
        {#if listing.description}
          <div class="desc-text {!descExpanded && listing.description.length > 780 ? 'clamped' : ''}">{listing.description}</div>
          {#if listing.description.length > 780}
            <button class="btn btn--text btn--sm desc-toggle" type="button" onclick={() => (descExpanded = !descExpanded)}>
              {descExpanded ? 'Zwiń opis' : 'Rozwiń cały opis'}
              <Icon name="chevron-down" size={16} />
            </button>
          {/if}
        {:else}
          <p class="empty-inline">
            <Icon name="info" size={18} />
            <span>Nie udało się pobrać opisu z Otodom. Sprawdź szczegóły w oryginalnym ogłoszeniu.</span>
          </p>
        {/if}
      </section>

      <section class="area-loc offer-section card" aria-labelledby="loc-heading">
        <div class="section-head">
          <h2 id="loc-heading">Lokalizacja</h2>
          <span class="badge badge--neutral">{addressPrecisionLabel(listing.address)}</span>
        </div>
        <div class="loc-address">
          <Icon name="map-pin" size={21} />
          <strong>{listing.address.display}</strong>
          <InfoTip label="O adresie i pinezce na mapie" size={17}>
            <p>{precisionText}</p>
            <p class="tip-muted">Kafelki OpenStreetMap ładują się automatycznie; wysyłany jest tylko Origin strony.</p>
          </InfoTip>
        </div>
        {#if listing.latitude != null && listing.longitude != null}
          <div class="embedded-map">
            <MapPanel mode="embedded" listings={[listing]} {city} />
          </div>
        {:else}
          <p class="empty-inline">
            <Icon name="info" size={18} />
            <span>To ogłoszenie nie podaje współrzędnych na mapie. Znamy tylko adres podany wyżej.</span>
          </p>
        {/if}
      </section>

      <section class="area-info offer-section card" aria-labelledby="info-heading">
        <div class="section-head">
          <h2 id="info-heading">Informacje i udogodnienia</h2>
        </div>
        <dl class="facts-grid">
          <div><dt>Powierzchnia</dt><dd>{formatArea(listing.area)}</dd></div>
          <div><dt>Pokoje</dt><dd>{listing.rooms != null ? formatRooms(listing.rooms) : '—'}</dd></div>
          <div><dt>Piętro</dt><dd>{listing.floor ?? '—'}</dd></div>
          <div><dt>Cena za m²</dt><dd>{listing.pricePerM2 != null ? `${formatPLN(listing.pricePerM2)}/m²` : '—'}</dd></div>
          <div><dt>Ogłoszeniodawca</dt><dd>{listing.isPrivate ? 'Osoba prywatna' : 'Agencja / firma'}</dd></div>
          <div><dt>Źródło</dt><dd>{sources.map(sourceLabel).join(' + ')}</dd></div>
        </dl>
        {#if listing.highlights.length > 0}
          <ul class="highlight-list" aria-label="Udogodnienia">
            {#each listing.highlights as h (h)}
              <li class="chip chip--static"><Icon name="check" size={15} stroke={2.2} />{h}</li>
            {/each}
          </ul>
        {/if}
      </section>
    </div>

    {#if listing.images.length > 0}
      <dialog
        bind:this={lightboxEl}
        class="photo-lightbox"
        aria-label={`Galeria zdjęć: ${listing.title}`}
        onclick={handleLightboxBackdrop}
        onkeydown={handleLightboxKey}
      >
        <div class="lightbox__frame">
          <div class="lightbox__top">
            <span class="lightbox__count tabular">{photoIndex + 1} / {listing.images.length}</span>
            <button
              bind:this={lightboxCloseBtn}
              class="lightbox__btn"
              type="button"
              aria-label="Zamknij galerię"
              title="Zamknij (Esc)"
              onclick={closePhoto}
            >
              <Icon name="x" size={21} />
            </button>
          </div>
          <div
            class="lightbox__stage"
            role="group"
            aria-label="Zdjęcie w galerii"
            ontouchstart={handleTouchStart}
            ontouchend={handleTouchEnd}
            ontouchcancel={handleTouchCancel}
          >
            {#if listing.images.length > 1}
              <button class="lightbox__nav lightbox__nav--prev" type="button" aria-label="Poprzednie zdjęcie" title="Poprzednie (←)" onclick={() => stepPhoto(-1)}>
                <Icon name="chevron-right" size={26} />
              </button>
            {/if}
            <img
              class="lightbox__img"
              src={activePhoto}
              alt={`Zdjęcie ${photoIndex + 1} z ${listing.images.length}: ${listing.title}`}
              referrerpolicy="no-referrer"
              decoding="async"
            />
            {#if listing.images.length > 1}
              <button class="lightbox__nav lightbox__nav--next" type="button" aria-label="Następne zdjęcie" title="Następne (→)" onclick={() => stepPhoto(1)}>
                <Icon name="chevron-right" size={26} />
              </button>
            {/if}
          </div>
          {#if listing.images.length > 1}
            <div class="lightbox__thumbs" aria-label="Miniatury zdjęć">
              {#each listing.images as img, i (img + i)}
                <button
                  class="lightbox__thumb {i === photoIndex ? 'is-active' : ''}"
                  type="button"
                  aria-label={`Pokaż zdjęcie ${i + 1}`}
                  aria-current={i === photoIndex ? 'true' : undefined}
                  onclick={() => (photoIndex = i)}
                >
                  <img src={galleryThumb(img)} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </dialog>
    {/if}
  {/if}
</div>

<style>
  .offer-view {
    max-width: var(--container);
    margin: 0 auto;
    padding: 16px var(--gutter) 64px;
  }

  .offer-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-bottom: 8px;
  }

  .offer-topbar__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .fav-offer-btn[aria-pressed='true'] :global(.icon) {
    fill: currentColor;
  }

  .fav-offer-btn[aria-pressed='true'] {
    background: var(--primary-container);
    color: var(--on-primary-container);
  }

  .offer-head {
    padding: 4px 2px 16px;
    display: flex;
    flex-direction: column;
    gap: 0.62rem;
  }

  .offer-head .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .offer-head h1 {
    font-family: var(--font-display);
    font-size: clamp(1.95rem, 3.4vw, 2.9rem);
    line-height: 1.08;
    font-weight: 700;
    letter-spacing: -0.026em;
    color: var(--on-surface);
    max-width: 34ch;
    border-radius: 8px;
    overflow-wrap: anywhere;
  }

  .offer-head h1:focus {
    outline: none;
  }

  .offer-head h1:focus-visible {
    outline: 3px solid var(--primary);
    outline-offset: 4px;
  }

  .offer-head__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.35rem 0.65rem;
    font-size: 0.93rem;
    color: var(--on-surface-variant);
  }

  .offer-addr {
    display: inline-flex;
    align-items: flex-start;
    gap: 0.38rem;
    font-weight: 560;
  }

  .offer-addr :global(.icon) {
    margin-top: 3px;
    color: var(--on-surface-muted);
  }

  .meta-list {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    margin-top: 0.15rem;
  }

  .meta-list li {
    display: inline-flex;
    align-items: center;
    gap: 0.34rem;
    padding: 0.3rem 0.68rem;
    border-radius: var(--r-full);
    background: var(--surface);
    border: 1px solid var(--outline-variant);
    font-size: 0.83rem;
    font-weight: 560;
    color: var(--on-surface-variant);
    white-space: nowrap;
  }

  .meta-list :global(.icon) {
    color: var(--on-surface-muted);
  }

  .offer-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(330px, 388px);
    grid-template-areas:
      'photos aside'
      'price aside'
      'desc aside'
      'loc aside'
      'info aside';
    gap: 16px;
    align-items: start;
  }

  .area-price {
    grid-area: price;
    min-width: 0;
  }

  .area-desc {
    grid-area: desc;
  }

  .area-loc {
    grid-area: loc;
  }

  .area-photos {
    grid-area: photos;
  }

  .area-info {
    grid-area: info;
  }

  .offer-aside {
    grid-area: aside;
    position: sticky;
    top: calc(var(--appbar-h) + 16px);
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  .aside-card {
    padding: 1.15rem 1.2rem 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .contact-person {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    min-width: 0;
  }

  .avatar {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    flex: none;
    background: var(--secondary-container);
    color: var(--on-secondary-container);
    font-weight: 760;
    font-size: 0.92rem;
    letter-spacing: 0.01em;
  }

  .contact-person__name {
    min-width: 0;
    font-size: 0.99rem;
    font-weight: 690;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .email-link span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .source-links {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding-top: 0.75rem;
    margin-top: 0.1rem;
    border-top: 1px solid var(--outline-variant);
  }

  .head-with-tip {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 26px;
  }

  .share-link-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .share-input {
    flex: 1;
    min-width: 0;
    height: 38px;
    font-size: 0.79rem;
    border-radius: var(--r-sm);
    background: var(--surface-1);
    color: var(--on-surface-variant);
  }

  .share-link-row .btn {
    flex: none;
  }

  .offer-section {
    padding: 1.25rem 1.35rem 1.2rem;
    min-width: 0;
  }

  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.75rem;
  }

  .section-head h2 {
    font-size: 1.06rem;
    font-weight: 720;
    letter-spacing: -0.01em;
  }

  .section-count {
    font-weight: 500;
    color: var(--on-surface-muted);
  }

  .section-meta {
    font-size: 0.77rem;
    color: var(--on-surface-muted);
  }

  .desc-text {
    white-space: pre-line;
    overflow-wrap: anywhere;
    font-size: 0.94rem;
    line-height: 1.68;
    color: var(--on-surface-variant);
  }

  .desc-text.clamped {
    display: -webkit-box;
    -webkit-line-clamp: 10;
    line-clamp: 10;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .desc-toggle {
    margin-top: 0.55rem;
    margin-left: -0.4rem;
  }

  .empty-inline {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
    font-size: 0.88rem;
    line-height: 1.5;
    color: var(--on-surface-variant);
    padding: 0.25rem 0;
  }

  .empty-inline :global(.icon) {
    margin-top: 2px;
    color: var(--on-surface-muted);
  }

  .loc-address {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.3rem 0.45rem;
    margin-bottom: 0.85rem;
  }

  .loc-address > :global(.icon) {
    color: var(--primary);
    flex: none;
  }

  .loc-address strong {
    font-size: 0.97rem;
    font-weight: 680;
    line-height: 1.35;
    min-width: 0;
  }

  .embedded-map {
    border-radius: var(--r-md);
    overflow: hidden;
    border: 1px solid var(--outline-variant);
  }

  .photo-card {
    padding: 0.95rem 0.95rem 1rem;
  }

  .photo-card__head {
    padding: 0 0.25rem;
    margin-bottom: 0.65rem;
  }

  .photo-card__empty {
    padding: 0.25rem;
  }

  .photos-toggle {
    margin-right: -0.3rem;
  }

  .photo-grid {
    display: grid;
    gap: 8px;
  }

  .photo-grid--mosaic {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-auto-rows: 150px;
  }

  .photo-grid--grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .photo-grid--pair {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .photo-grid--single {
    grid-template-columns: minmax(0, 1fr);
  }

  .photo-link {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 4 / 3;
    padding: 0;
    border-radius: var(--r-md);
    overflow: hidden;
    background: var(--surface-2);
    border: 1px solid var(--outline-variant);
    cursor: zoom-in;
  }

  .photo-grid--mosaic .photo-link {
    aspect-ratio: auto;
    height: 100%;
  }

  .photo-grid--mosaic .photo-link--hero {
    grid-column: span 2;
    grid-row: span 2;
  }

  .photo-grid--single .photo-link {
    aspect-ratio: 16 / 8;
  }

  .photo-link img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform var(--dur-slow) var(--ease);
  }

  .photo-link:hover img {
    transform: scale(1.04);
  }

  .photo-more {
    position: absolute;
    right: 10px;
    bottom: 10px;
    padding: 0.28rem 0.55rem;
    border-radius: var(--r-full);
    background: rgba(15, 18, 15, 0.74);
    color: #fff;
    font-size: 0.74rem;
    font-weight: 720;
    line-height: 1;
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
  }

  .photo-more-note {
    margin-top: 0.6rem;
    padding: 0 0.25rem;
  }

  /* Gallery lightbox */
  .photo-lightbox {
    width: min(1120px, calc(100vw - 24px));
    max-width: none;
    height: min(90dvh, 920px);
    max-height: none;
    margin: auto;
    padding: 0;
    border: none;
    border-radius: var(--r-xl);
    background: #0c0f0c;
    color: #fff;
    overflow: hidden;
    box-shadow: var(--shadow-3);
  }

  .photo-lightbox[open] {
    display: flex;
  }

  .photo-lightbox::backdrop {
    background: rgba(7, 9, 7, 0.84);
    backdrop-filter: blur(4px);
  }

  .lightbox__frame {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  .lightbox__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.55rem 0.65rem 0.55rem 1rem;
    background: rgba(12, 15, 12, 0.96);
    flex: none;
  }

  .lightbox__count {
    font-size: 0.85rem;
    font-weight: 700;
    color: #fff;
    letter-spacing: 0.02em;
  }

  .lightbox__btn {
    display: inline-grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    color: #fff;
    background: rgba(255, 255, 255, 0.1);
    border: 1px solid rgba(255, 255, 255, 0.18);
    transition: background-color var(--dur-fast) var(--ease);
  }

  .lightbox__btn:hover {
    background: rgba(255, 255, 255, 0.22);
  }

  .lightbox__stage {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #070a07;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }

  .lightbox__img {
    display: block;
    max-width: 100%;
    max-height: 100%;
    width: auto;
    height: auto;
    object-fit: contain;
  }

  .lightbox__nav {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    z-index: 2;
    width: 46px;
    height: 46px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: #fff;
    background: rgba(15, 18, 15, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.24);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    transition: background-color var(--dur-fast) var(--ease);
  }

  .lightbox__nav:hover {
    background: color-mix(in srgb, var(--primary) 88%, #000);
  }

  .lightbox__nav--prev {
    left: 12px;
  }

  .lightbox__nav--prev :global(.icon) {
    transform: rotate(180deg);
  }

  .lightbox__nav--next {
    right: 12px;
  }

  .lightbox__thumbs {
    display: flex;
    gap: 6px;
    flex: none;
    padding: 0.6rem 0.8rem;
    overflow-x: auto;
    background: rgba(12, 15, 12, 0.96);
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.3) transparent;
  }

  .lightbox__thumb {
    flex: none;
    width: 72px;
    height: 54px;
    padding: 0;
    border-radius: 8px;
    overflow: hidden;
    border: 2px solid transparent;
    opacity: 0.6;
    transition:
      opacity var(--dur-fast) var(--ease),
      border-color var(--dur-fast) var(--ease);
  }

  .lightbox__thumb.is-active {
    opacity: 1;
    border-color: var(--primary);
  }

  .lightbox__thumb:hover {
    opacity: 1;
  }

  .lightbox__thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .facts-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(142px, 1fr));
    gap: 10px;
  }

  .facts-grid > div {
    padding: 0.62rem 0.75rem;
    border-radius: var(--r-sm);
    background: var(--surface-1);
    border: 1px solid color-mix(in srgb, var(--outline-variant) 70%, transparent);
  }

  .facts-grid dt {
    font-size: 0.69rem;
    font-weight: 720;
    letter-spacing: 0.065em;
    text-transform: uppercase;
    color: var(--on-surface-muted);
  }

  .facts-grid dd {
    margin-top: 3px;
    font-size: 0.9rem;
    font-weight: 640;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .highlight-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 0.85rem;
  }

  .offer-loading {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    padding: 1.25rem 1.35rem;
    margin-bottom: 16px;
  }

  .offer-loading .spinner {
    color: var(--primary);
  }

  .offer-loading strong {
    display: block;
    font-size: 1rem;
    font-weight: 700;
  }

  .offer-loading p {
    margin-top: 2px;
    font-size: 0.85rem;
    color: var(--on-surface-variant);
  }

  .offer-skeleton {
    padding: 4px 2px;
  }

  .offer-error {
    max-width: 620px;
    margin: 28px auto;
    padding: 2rem 1.5rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.55rem;
  }

  .offer-error__icon {
    display: grid;
    place-items: center;
    width: 62px;
    height: 62px;
    border-radius: 20px;
    background: var(--error-container);
    color: var(--on-error-container);
    margin-bottom: 0.25rem;
  }

  .offer-error h1 {
    font-family: var(--font-display);
    font-size: 1.7rem;
    font-weight: 700;
    letter-spacing: -0.015em;
    line-height: 1.2;
  }

  .offer-error p {
    max-width: 48ch;
    font-size: 0.92rem;
    line-height: 1.55;
    color: var(--on-surface-variant);
  }

  .offer-error__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 0.6rem;
  }

  .offer-view > :global(.banner) {
    margin-bottom: 12px;
  }

  @media (max-width: 1023px) {
    .offer-layout {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'photos'
        'price'
        'aside'
        'desc'
        'loc'
        'info';
    }

    .offer-aside {
      position: static;
    }
  }

  @media (max-width: 640px) {
    .offer-view {
      padding-top: 10px;
      padding-bottom: 42px;
    }

    .offer-section {
      padding: 1.05rem 1rem 1rem;
    }

    .aside-card {
      padding: 1.05rem 1rem;
    }

    .offer-head h1 {
      font-size: clamp(1.65rem, 6.8vw, 2.15rem);
    }

    .photo-card {
      padding: 0.8rem;
    }

    .photo-grid--mosaic {
      grid-auto-rows: 112px;
    }

    .photo-grid--grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .photo-lightbox {
      width: 100vw;
      height: 100dvh;
      margin: 0;
      border-radius: 0;
    }

    .lightbox__nav {
      width: 42px;
      height: 42px;
    }

    .lightbox__nav--prev {
      left: 8px;
    }

    .lightbox__nav--next {
      right: 8px;
    }

    .lightbox__thumb {
      width: 62px;
      height: 46px;
    }
  }
</style>
