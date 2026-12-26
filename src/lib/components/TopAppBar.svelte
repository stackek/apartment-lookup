<script lang="ts">
  import Icon from './Icon.svelte';

  interface Props {
    homeHref: string;
    isSearch: boolean;
    isFavorites: boolean;
    favoritesHref: string;
    favoritesCount: number;
    theme: 'light' | 'dark';
    onToggleTheme: () => void;
    onOpenMethod: () => void;
    onOpenPrivacy: () => void;
  }

  let {
    homeHref,
    isSearch,
    isFavorites,
    favoritesHref,
    favoritesCount,
    theme,
    onToggleTheme,
    onOpenMethod,
    onOpenPrivacy
  }: Props = $props();
</script>

<header class="appbar">
  <div class="appbar__inner">
    <a class="brand" href={homeHref} aria-label="Klucz — wyszukiwanie mieszkań na wynajem">
      <span class="brand__mark" aria-hidden="true">
        <Icon name="key" size={22} stroke={2.1} />
      </span>
      <span class="brand__name">Klucz</span>
    </a>

    <nav class="nav" aria-label="Nawigacja główna">
      <a class="nav__link {isSearch ? 'is-active' : ''}" href={homeHref} aria-current={isSearch ? 'page' : undefined}>
        Szukaj
      </a>
      <a
        class="nav__link {isFavorites ? 'is-active' : ''}"
        href={favoritesHref}
        aria-current={isFavorites ? 'page' : undefined}
      >
        <Icon name="heart" size={16} />
        Ulubione
        {#if favoritesCount > 0}<span class="nav__count tabular">{favoritesCount}</span>{/if}
      </a>
      <button class="nav__link" type="button" onclick={onOpenMethod}>Jak liczymy cenę</button>
      <button class="nav__link" type="button" onclick={onOpenPrivacy}>Prywatność</button>
    </nav>

    <div class="actions">
      <a
        class="btn btn--icon btn--text nav-mobile fav-mobile {isFavorites ? 'is-active' : ''}"
        href={favoritesHref}
        aria-label={`Ulubione${favoritesCount > 0 ? ` (${favoritesCount})` : ''}`}
        title="Ulubione"
        aria-current={isFavorites ? 'page' : undefined}
      >
        <Icon name="heart" size={21} />
        {#if favoritesCount > 0}<span class="nav__count nav__count--float tabular">{favoritesCount}</span>{/if}
      </a>
      <button
        class="btn btn--icon btn--text nav-mobile"
        type="button"
        aria-label="Jak liczymy cenę"
        title="Jak liczymy cenę"
        onclick={onOpenMethod}
      >
        <Icon name="info" size={21} />
      </button>
      <button
        class="btn btn--icon btn--text nav-mobile"
        type="button"
        aria-label="Prywatność i źródła danych"
        title="Prywatność i źródła danych"
        onclick={onOpenPrivacy}
      >
        <Icon name="shield" size={21} />
      </button>
      <button
        class="btn btn--icon btn--outline theme-btn"
        type="button"
        aria-label={theme === 'dark' ? 'Włącz jasny motyw' : 'Włącz ciemny motyw'}
        title={theme === 'dark' ? 'Jasny motyw' : 'Ciemny motyw'}
        onclick={onToggleTheme}
      >
        {#if theme === 'dark'}
          <Icon name="sun" size={19} />
        {:else}
          <Icon name="moon" size={19} />
        {/if}
      </button>
    </div>
  </div>
</header>

<style>
  .appbar {
    position: sticky;
    top: 0;
    z-index: 60;
    height: var(--appbar-h);
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(16px) saturate(1.25);
    -webkit-backdrop-filter: blur(16px) saturate(1.25);
    border-bottom: 1px solid color-mix(in srgb, var(--outline-variant) 82%, transparent);
  }

  .appbar__inner {
    height: 100%;
    max-width: var(--container);
    margin: 0 auto;
    padding: 0 var(--gutter);
    display: flex;
    align-items: center;
    gap: 1.2rem;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.7rem;
    border-radius: var(--r-sm);
    flex: none;
  }

  .brand__mark {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 12px;
    color: #fff;
    background:
      radial-gradient(circle at 25% 18%, rgba(255, 255, 255, 0.28), transparent 45%),
      linear-gradient(140deg, #c65a2b, #9d3c17);
    box-shadow: 0 4px 10px rgba(157, 60, 23, 0.28);
  }

  :global([data-theme='dark']) .brand__mark {
    background:
      radial-gradient(circle at 25% 18%, rgba(255, 255, 255, 0.22), transparent 45%),
      linear-gradient(140deg, #ffb392, #e9784d);
    color: #3d1300;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
  }

  .brand__name {
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.015em;
    color: var(--on-surface);
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
  }

  .nav__link {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    min-height: 38px;
    padding: 0 0.85rem;
    border-radius: var(--r-full);
    font-size: 0.9rem;
    font-weight: 620;
    color: var(--on-surface-variant);
    transition:
      background-color var(--dur-fast) var(--ease),
      color var(--dur-fast) var(--ease);
  }

  .nav__count {
    display: inline-grid;
    place-items: center;
    min-width: 21px;
    height: 21px;
    padding: 0 5px;
    border-radius: var(--r-full);
    background: var(--primary);
    color: var(--on-primary);
    font-size: 0.7rem;
    font-weight: 740;
    line-height: 1;
  }

  .fav-mobile {
    position: relative;
  }

  .fav-mobile.is-active {
    background: var(--secondary-container);
    color: var(--on-secondary-container);
  }

  .nav__count--float {
    position: absolute;
    top: 1px;
    right: 0;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    font-size: 0.62rem;
    box-shadow: 0 0 0 2px var(--surface);
  }

  .nav__link:hover {
    background: var(--surface-2);
    color: var(--on-surface);
  }

  .nav__link.is-active {
    background: var(--secondary-container);
    color: var(--on-secondary-container);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: 0.4rem;
  }

  .nav-mobile {
    display: none;
  }

  .theme-btn {
    margin-left: 4px;
    background: var(--surface);
    border-color: var(--outline-variant);
  }

  .theme-btn:hover {
    background: var(--surface-2);
  }

  @media (max-width: 920px) {
    .nav {
      display: none;
    }

    .actions {
      margin-left: auto;
    }

    .nav-mobile {
      display: inline-flex;
    }
  }

  @media (max-width: 480px) {
    .brand__name {
      font-size: 1.38rem;
    }

    .brand__mark {
      width: 36px;
      height: 36px;
    }

    .appbar__inner {
      gap: 0.6rem;
    }

    .actions {
      gap: 2px;
    }
  }
</style>
