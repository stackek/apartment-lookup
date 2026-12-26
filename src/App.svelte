<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Listing, SearchFilters, ToastMessage } from './lib/types';
  import {
    absoluteUrlForHash,
    buildCleanOfferHash,
    buildOfferHash,
    buildSearchHash,
    defaultFilters,
    parseHash
  } from './lib/router';
  import { clearAppData, loadThemePref, saveThemePref } from './lib/storage';
  import { clearRegistry, findListing, rememberListing } from './lib/registry';
  import TopAppBar from './lib/components/TopAppBar.svelte';
  import SearchView from './lib/components/SearchView.svelte';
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
      : initialRoute.back
        ? filtersFromBack(initialRoute.back)
        : defaultFilters();

  let route = $state(parseHash(window.location.hash));
  let searchFilters = $state<SearchFilters>(initialFilters);
  let lastSearchHash = $state(
    initialRoute.name === 'search' ? buildSearchHash(initialRoute.filters) : buildSearchHash(initialFilters)
  );

  let theme = $state<'light' | 'dark'>('light');
  let privacyOpen = $state(false);
  let methodOpen = $state(false);
  let toast = $state<ToastMessage | null>(null);

  let themePref: 'light' | 'dark' | null = null;
  let mediaQuery: MediaQueryList | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let toastSeq = 0;
  let savedScroll = 0;

  const homeHref = $derived(route.name === 'search' ? lastSearchHash : (route.back ?? lastSearchHash));
  const offerKey = $derived(route.name === 'offer' ? `${route.source}:${route.id}:${route.url ?? ''}` : '');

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

  async function copyText(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fall through to legacy copy */
    }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }

  async function copySearchLink(filters: SearchFilters) {
    const url = absoluteUrlForHash(buildSearchHash(filters));
    const ok = await copyText(url);
    if (ok) showToast('Link do wyszukiwania skopiowany — zawiera wszystkie filtry i sortowanie.');
    else showToast('Nie udało się skopiować linku. Skopiuj go z paska adresu.', { tone: 'error' });
  }

  async function copyOfferLink(listing: Listing) {
    const url = absoluteUrlForHash(buildCleanOfferHash(listing.source, listing.sourceId, listing.url));
    const ok = await copyText(url);
    if (ok) showToast('Link do oferty skopiowany.');
    else showToast('Nie udało się skopiować linku do oferty.', { tone: 'error' });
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
    const back = buildSearchHash(searchFilters);
    lastSearchHash = back;
    rememberListing(listing);
    savedScroll = window.scrollY;
    const hash = buildOfferHash(listing.source, listing.sourceId, listing.url, back);
    if (window.location.hash === hash) return;
    window.location.hash = hash;
  }

  function restoreSearchView() {
    void tick().then(() => {
      window.scrollTo({ top: savedScroll, behavior: 'auto' });
      document.getElementById('results-heading')?.focus({ preventScroll: true });
    });
  }

  function handleHashChange() {
    const parsed = parseHash(window.location.hash);
    const prev = route;
    if (parsed.name === 'search') {
      const cameFromOffer = prev.name === 'offer';
      route = { ...parsed, explicit: true };
      searchFilters = parsed.filters;
      lastSearchHash = buildSearchHash(parsed.filters);
      if (cameFromOffer) restoreSearchView();
      return;
    }

    if (prev.name === 'search') savedScroll = window.scrollY;
    route = parsed;
    if (parsed.back) searchFilters = filtersFromBack(parsed.back);
    window.scrollTo({ top: 0, behavior: 'auto' });
    void tick().then(() => document.getElementById('offer-title')?.focus({ preventScroll: true }));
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
    clearRegistry();
    themePref = null;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(prefersDark ? 'dark' : 'light');
    showToast('Dane aplikacji wyczyszczone: motyw i cache opisów.');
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
    themePref = loadThemePref();
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    applyTheme(themePref ?? (mediaQuery.matches ? 'dark' : 'light'));
    mediaQuery.addEventListener('change', handleSystemThemeChange);

    handleFirstHashNormalization();
    window.addEventListener('hashchange', handleHashChange);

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
        onFiltersChange={handleFiltersChange}
        onOpenOffer={openOffer}
        onCopySearchLink={copySearchLink}
        onOpenMethod={() => (methodOpen = true)}
        onOpenPrivacy={() => (privacyOpen = true)}
      />
    </div>

    {#if route.name === 'offer'}
      {#key offerKey}
        <OfferView
          route={route}
          initialListing={findListing(route.source, route.id)}
          onBack={handleOfferBack}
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
