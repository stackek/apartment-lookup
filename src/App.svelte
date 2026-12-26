<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Listing, SearchFilters, ToastMessage } from './lib/types';
  import {
    FAVORITES_HASH,
    absoluteUrlForHash,
    buildCleanOfferHash,
    buildOfferHash,
    buildSearchHash,
    defaultFilters,
    parseHash
  } from './lib/router';
  import { formatPLN } from './lib/format';
  import { clearAppData, loadThemePref, saveThemePref } from './lib/storage';
  import { jumpToScroll, jumpToTop } from './lib/scroll';
  import { clearRegistry, findListing, rememberListing } from './lib/registry';
  import {
    MAX_FAVORITES,
    clearFavorites,
    favoriteKey,
    loadFavorites,
    removeFavorite,
    saveFavorite,
    type FavoriteOffer
  } from './lib/favorites';
  import { copyText, shareOrCopyLink } from './lib/share';
  import TopAppBar from './lib/components/TopAppBar.svelte';
  import SearchView from './lib/components/SearchView.svelte';
  import FavoritesView from './lib/components/FavoritesView.svelte';
  import OfferView from './lib/components/OfferView.svelte';
  import PrivacyDialog from './lib/components/PrivacyDialog.svelte';
  import MethodDialog from './lib/components/MethodDialog.svelte';
  import Toast from './lib/components/Toast.svelte';
  import Icon from './lib/components/Icon.svelte';

  function filtersFromBack(back: string | null): SearchFilters {
    if (!back) return defaultFilters();
    const parsed = parseHash(back);
    return parsed.name === 'search' ? parsed.filters : defaultFilters();
  }

  const initialRoute = parseHash(window.location.hash);
  const initialFilters: SearchFilters =
    initialRoute.name === 'search'
      ? initialRoute.filters
      : initialRoute.name === 'offer' && initialRoute.back
        ? filtersFromBack(initialRoute.back)
        : defaultFilters();

  let route = $state(parseHash(window.location.hash));
  let searchFilters = $state<SearchFilters>(initialFilters);
  let lastSearchHash = $state(
    initialRoute.name === 'search' ? buildSearchHash(initialRoute.filters) : buildSearchHash(initialFilters)
  );
  let favorites = $state<FavoriteOffer[]>(loadFavorites());

  let theme = $state<'light' | 'dark'>('light');
  let privacyOpen = $state(false);
  let methodOpen = $state(false);
  let toast = $state<ToastMessage | null>(null);

  let themePref: 'light' | 'dark' | null = null;
  let mediaQuery: MediaQueryList | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let toastSeq = 0;
  let savedScroll = 0;

  const homeHref = $derived(
    route.name === 'search' ? lastSearchHash : route.name === 'offer' && route.back ? route.back : lastSearchHash
  );
  const offerKey = $derived(route.name === 'offer' ? `${route.source}:${route.id}:${route.url ?? ''}` : '');
  const favoriteKeys = $derived(
    new Set(favorites.map((favorite) => favoriteKey(favorite.source, favorite.sourceId)))
  );

  function applyTheme(next: 'light' | 'dark') {
    theme = next;
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    document.getElementById('theme-color-meta')?.setAttribute('content', next === 'dark' ? '#111411' : '#f4f1ea');
  }

  function handleSystemThemeChange(event: MediaQueryListEvent) {
    if (themePref == null) applyTheme(event.matches ? 'dark' : 'light');
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    themePref = next;
    saveThemePref(next);
    applyTheme(next);
  }

  function showToast(
    text: string,
    opts: { tone?: 'default' | 'error'; actionLabel?: string; onAction?: () => void; duration?: number } = {}
  ) {
    const id = ++toastSeq;
    toast = { id, text, tone: opts.tone, actionLabel: opts.actionLabel, onAction: opts.onAction };
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(
      () => {
        if (toast?.id === id) toast = null;
      },
      opts.duration ?? (opts.tone === 'error' ? 5200 : 3800)
    );
  }

  async function shareSearchLink(filters: SearchFilters) {
    const url = absoluteUrlForHash(buildSearchHash(filters));
    const result = await shareOrCopyLink({
      title: 'Klucz — wyszukiwanie mieszkań',
      text: 'Mieszkania na wynajem w Kluczu',
      url
    });
    if (result === 'copied') {
      showToast('Link do wyszukiwania skopiowany — zawiera wszystkie filtry i sortowanie.');
    } else if (result === 'failed') {
      showToast('Nie udało się udostępnić ani skopiować linku. Skopiuj go z paska adresu.', { tone: 'error' });
    }
  }

  async function shareOfferLink(listing: Listing) {
    const url = absoluteUrlForHash(buildCleanOfferHash(listing.source, listing.sourceId, listing.url));
    const result = await shareOrCopyLink({
      title: listing.title,
      text: `${formatPLN(listing.price.total)}/mies. — ${listing.address.display}`,
      url
    });
    if (result === 'copied') {
      showToast('Link do oferty skopiowany.');
    } else if (result === 'failed') {
      showToast('Nie udało się udostępnić ani skopiować linku do oferty.', { tone: 'error' });
    }
  }

  async function copyOfferLink(listing: Listing) {
    const url = absoluteUrlForHash(buildCleanOfferHash(listing.source, listing.sourceId, listing.url));
    const ok = await copyText(url);
    if (ok) showToast('Link do oferty skopiowany.');
    else showToast('Nie udało się skopiować linku do oferty.', { tone: 'error' });
  }

  function toggleFavorite(listing: Listing) {
    const key = favoriteKey(listing.source, listing.sourceId);
    if (favorites.some((favorite) => favoriteKey(favorite.source, favorite.sourceId) === key)) {
      removeFavoriteOffer(listing);
      return;
    }
    const result = saveFavorite(listing);
    favorites = loadFavorites();
    if (result.ok) {
      showToast('Dodano do Ulubionych — zapisane w cookies na tym urządzeniu.');
    } else if (result.reason === 'limit') {
      showToast(`Limit Ulubionych to ${MAX_FAVORITES} ofert. Usuń coś, żeby dodać nowe.`, { tone: 'error' });
    } else {
      showToast('Nie udało się zapisać Ulubionych w cookies. Sprawdź ustawienia przeglądarki.', { tone: 'error' });
    }
  }

  function removeFavoriteOffer(favorite: Pick<FavoriteOffer, 'source' | 'sourceId'>) {
    const ok = removeFavorite(favorite.source, favorite.sourceId);
    favorites = loadFavorites();
    if (ok) showToast('Usunięto z Ulubionych.');
    else showToast('Nie udało się usunąć oferty z Ulubionych.', { tone: 'error' });
  }

  function handleFiltersChange(next: SearchFilters) {
    searchFilters = next;
    if (route.name === 'search') {
      const hash = buildSearchHash(next);
      lastSearchHash = hash;
      try {
        history.replaceState(history.state, '', hash);
      } catch {
        window.location.hash = hash;
      }
    }
  }

  function openOffer(listing: Listing) {
    const back = route.name === 'favorites' ? FAVORITES_HASH : buildSearchHash(searchFilters);
    if (route.name !== 'favorites') lastSearchHash = back;
    rememberListing(listing);
    savedScroll = window.scrollY;
    const hash = buildOfferHash(listing.source, listing.sourceId, listing.url, back);
    if (window.location.hash === hash) return;
    window.location.hash = hash;
  }

  function openFavorite(favorite: FavoriteOffer) {
    const hash = buildOfferHash(favorite.source, favorite.sourceId, favorite.url, FAVORITES_HASH);
    if (window.location.hash === hash) return;
    window.location.hash = hash;
  }

  function restoreSearchView() {
    void tick().then(() => {
      jumpToScroll(savedScroll);
      document.getElementById('results-heading')?.focus({ preventScroll: true });
    });
  }

  function handleHashChange() {
    const parsed = parseHash(window.location.hash);
    const prev = route;
    if (parsed.name === 'search') {
      const cameFromOtherView = prev.name === 'offer' || prev.name === 'favorites';
      route = { ...parsed, explicit: true };
      searchFilters = parsed.filters;
      lastSearchHash = buildSearchHash(parsed.filters);
      if (cameFromOtherView) restoreSearchView();
      return;
    }

    if (prev.name === 'search') savedScroll = window.scrollY;
    // Jump before swapping the DOM: otherwise iOS Safari can clamp/animate the old
    // scroll offset against the shorter offer view and land near the bottom.
    jumpToTop();
    route = parsed;
    if (parsed.name === 'offer' && parsed.back?.startsWith('#/szukaj')) {
      searchFilters = filtersFromBack(parsed.back);
    }
    void tick().then(() => {
      jumpToTop();
      if (parsed.name === 'favorites') {
        document.getElementById('favorites-heading')?.focus({ preventScroll: true });
      } else {
        document.getElementById('offer-title')?.focus({ preventScroll: true });
      }
    });
  }

  function handleOfferBack() {
    if (route.name !== 'offer') return;
    const target = route.back ?? lastSearchHash ?? buildSearchHash(defaultFilters());
    if (window.location.hash === target) {
      handleHashChange();
      return;
    }
    window.location.hash = target;
  }

  function handleClearData() {
    clearAppData();
    clearFavorites();
    favorites = [];
    clearRegistry();
    themePref = null;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(prefersDark ? 'dark' : 'light');
    showToast('Dane aplikacji i Ulubione wyczyszczone: motyw, cache opisów, cookies.');
  }

  function handleFirstHashNormalization() {
    if (route.name === 'search' && !route.explicit) {
      const hash = buildSearchHash(route.filters);
      lastSearchHash = hash;
      try {
        history.replaceState(history.state, '', hash);
      } catch {
        /* ignore */
      }
    }
  }

  onMount(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    themePref = loadThemePref();
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    applyTheme(themePref ?? (mediaQuery.matches ? 'dark' : 'light'));
    mediaQuery.addEventListener('change', handleSystemThemeChange);

    handleFirstHashNormalization();
    window.addEventListener('hashchange', handleHashChange);
    if (route.name === 'offer' || route.name === 'favorites') {
      jumpToTop();
      void tick().then(() => jumpToTop());
    }

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      mediaQuery?.removeEventListener('change', handleSystemThemeChange);
      if (toastTimer) clearTimeout(toastTimer);
    };
  });
</script>

<a
  class="skip-link"
  href={lastSearchHash}
  onclick={(event) => {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }}
>
  Przejdź do treści
</a>

<TopAppBar
  {homeHref}
  isSearch={route.name === 'search'}
  isFavorites={route.name === 'favorites'}
  favoritesHref={FAVORITES_HASH}
  favoritesCount={favorites.length}
  {theme}
  onToggleTheme={toggleTheme}
  onOpenMethod={() => (methodOpen = true)}
  onOpenPrivacy={() => (privacyOpen = true)}
/>

<main id="main-content" class="app-main" tabindex="-1">
  <div class="app-shell">
    <div class="view-layer {route.name !== 'search' ? 'view-hidden' : ''}" inert={route.name !== 'search'} aria-hidden={route.name !== 'search' ? 'true' : undefined}>
      <SearchView
        filters={searchFilters}
        active={route.name === 'search'}
        {favoriteKeys}
        onFiltersChange={handleFiltersChange}
        onOpenOffer={openOffer}
        onToggleFavorite={toggleFavorite}
        onShareSearchLink={shareSearchLink}
        onOpenMethod={() => (methodOpen = true)}
        onOpenPrivacy={() => (privacyOpen = true)}
      />
    </div>

    {#if route.name === 'favorites'}
      <FavoritesView
        {favorites}
        searchHref={lastSearchHash}
        onOpenFavorite={openFavorite}
        onRemoveFavorite={removeFavoriteOffer}
      />
    {/if}

    {#if route.name === 'offer'}
      {#key offerKey}
        <OfferView
          route={route}
          initialListing={findListing(route.source, route.id)}
          {favoriteKeys}
          onBack={handleOfferBack}
          onToggleFavorite={toggleFavorite}
          onShareOfferLink={shareOfferLink}
          onCopyOfferLink={copyOfferLink}
          onOpenMethod={() => (methodOpen = true)}
        />
      {/key}
    {/if}
  </div>
</main>

<footer class="app-footer">
  <div class="app-footer__inner">
    <a class="footer-brand" href={homeHref} aria-label="Klucz — wyszukiwanie mieszkań">
      <span class="footer-brand__mark" aria-hidden="true"><Icon name="key" size={17} stroke={2.1} /></span>
      <span class="footer-brand__name">Klucz</span>
    </a>
    <div class="footer-links">
      <button class="footer-link" type="button" onclick={() => (methodOpen = true)}>Jak liczymy cenę</button>
      <button class="footer-link" type="button" onclick={() => (privacyOpen = true)}>Prywatność i źródła</button>
      <button
        class="footer-link"
        type="button"
        onclick={() => showToast('Klucz to statyczna aplikacja Svelte — bez backendu, kont i śledzenia.')}
      >
        O aplikacji
      </button>
    </div>
  </div>
</footer>

{#if privacyOpen}
  <PrivacyDialog
    onClose={() => (privacyOpen = false)}
    onClearData={handleClearData}
    onToast={(text) => showToast(text)}
  />
{/if}

{#if methodOpen}
  <MethodDialog onClose={() => (methodOpen = false)} />
{/if}

<Toast {toast} onDismiss={() => (toast = null)} />

<style>
  .app-main {
    min-height: calc(100vh - var(--appbar-h) - 170px);
    outline: none;
  }

  .app-footer {
    border-top: 1px solid var(--outline-variant);
    background: color-mix(in srgb, var(--surface) 72%, transparent);
  }

  .app-footer__inner {
    max-width: var(--container);
    margin: 0 auto;
    padding: 1.1rem var(--gutter) calc(1.25rem + env(safe-area-inset-bottom));
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.8rem 1.5rem;
  }

  .footer-brand {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    border-radius: var(--r-sm);
    min-height: 36px;
  }

  .footer-brand__mark {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 10px;
    flex: none;
    background: var(--primary-container);
    color: var(--on-primary-container);
  }

  .footer-brand__name {
    font-family: var(--font-display);
    font-size: 1.08rem;
    color: var(--on-surface);
    font-weight: 700;
  }

  .footer-links {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px;
  }

  .footer-link {
    min-height: 34px;
    padding: 0 0.65rem;
    border-radius: var(--r-full);
    font-size: 0.82rem;
    font-weight: 620;
    color: var(--on-surface-variant);
    transition: background-color var(--dur-fast) var(--ease);
  }

  .footer-link:hover {
    background: var(--surface-2);
    color: var(--on-surface);
  }
</style>
