<script lang="ts">
  import type { Listing } from '../types';
  import { formatPLN } from '../format';
  import { priceStatusLabel } from '../cost';
  import Icon from './Icon.svelte';
  import InfoTip from './InfoTip.svelte';

  interface Props {
    listing: Listing;
    onOpenMethod: () => void;
  }

  let { listing, onOpenMethod }: Props = $props();

  const price = $derived(listing.price);
  const statusClass = $derived(price.status === 'inclusive' ? 'inclusive' : price.status === 'itemized' ? 'itemized' : 'base');
  const statusLabel = $derived(priceStatusLabel(price));
</script>

<section class="price-card card" aria-labelledby="price-heading">
  <div class="price-card__top">
    <p class="eyebrow-sm" id="price-heading">Miesięczny koszt</p>
    <div class="price-card__meta">
      <span class="badge badge--{statusClass}">{statusLabel}</span>
      <InfoTip label="Jak liczymy cenę, uwagi i zastrzeżenia" align="end" size={18}>
        <p>Cena z ogłoszenia plus dodatkowe opłaty, które udało się znaleźć w opisie i danych portalu.</p>
        {#if price.status === 'base-only'}
          <p>Opis nie podaje dodatkowych opłat. Cena może być niepełna — potwierdź ją u wynajmującego.</p>
        {/if}
        {#if price.variable.length > 0}
          <p>Pozycje „wg zużycia” i „we własnym zakresie” są poza podaną sumą.</p>
        {/if}
        {#if price.notes.length > 0}
          <ul class="tip-list">
            {#each price.notes as note (note)}
              <li>{note}</li>
            {/each}
          </ul>
        {/if}
        <p class="tip-muted">To wyliczenie na podstawie ogłoszenia, a nie oferta. Potwierdź warunki przed podpisaniem umowy.</p>
        <button class="link-btn" type="button" onclick={onOpenMethod}>Jak liczymy cenę?</button>
      </InfoTip>
    </div>
  </div>

  <div class="price-card__total">
    <span class="tabular">{formatPLN(price.total)}</span>
    <span class="unit">/ mies.</span>
  </div>

  <dl class="breakdown">
    <div class="b-row">
      <dt>
        <span class="marker marker--base" aria-hidden="true"></span>
        <strong>Najem — cena z ogłoszenia</strong>
      </dt>
      <dd class="tabular">{formatPLN(price.basePrice)}</dd>
    </div>

    {#each price.extras as extra (extra.label + extra.amount)}
      <div class="b-row">
        <dt>
          <span class="marker marker--extra" aria-hidden="true"></span>
          <strong>{extra.label}</strong>
        </dt>
        <dd class="tabular">{formatPLN(extra.amount)}</dd>
      </div>
    {/each}

    {#each price.variable as item (item)}
      <div class="b-row b-row--var">
        <dt>
          <span class="marker marker--var" aria-hidden="true"></span>
          <strong>{item}</strong>
        </dt>
        <dd class="outside">poza sumą</dd>
      </div>
    {/each}

    {#if price.allInclusive}
      <div class="b-row b-row--ok">
        <dt>
          <span class="marker marker--ok" aria-hidden="true"><Icon name="check" size={13} stroke={2.4} /></span>
          <strong>Wszystkie opłaty w cenie</strong>
        </dt>
        <dd class="tabular">0 zł</dd>
      </div>
    {/if}

    <div class="b-total">
      <dt>
        <strong>Razem miesięcznie</strong>
        {#if price.variable.length > 0}
          <span>plus pozycje „poza sumą”</span>
        {/if}
      </dt>
      <dd class="tabular">{formatPLN(price.total)}</dd>
    </div>
  </dl>
</section>

<style>
  .price-card {
    padding: 1.3rem 1.35rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    background:
      radial-gradient(110% 130% at 100% 0%, color-mix(in srgb, var(--primary-container) 46%, transparent), transparent 55%),
      var(--surface);
  }

  .price-card__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .price-card__meta {
    display: flex;
    align-items: center;
    gap: 0.15rem;
  }

  .price-card__total {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    margin-top: 0.05rem;
  }

  .price-card__total span:first-child {
    font-size: clamp(2.15rem, 3.4vw, 2.8rem);
    font-weight: 780;
    letter-spacing: -0.035em;
    line-height: 1;
    color: var(--on-surface);
  }

  .price-card__total .unit {
    font-size: 0.95rem;
    font-weight: 560;
    color: var(--on-surface-muted);
  }

  .breakdown {
    margin-top: 0.35rem;
    display: flex;
    flex-direction: column;
  }

  .b-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.62rem 0;
    border-top: 1px solid color-mix(in srgb, var(--outline-variant) 72%, transparent);
  }

  .b-row dt {
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
    min-width: 0;
  }

  .b-row dt strong {
    font-size: 0.93rem;
    font-weight: 650;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .marker {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    margin-top: 5px;
    flex: none;
    background: var(--outline);
  }

  .marker--base {
    background: var(--on-surface);
  }

  .marker--extra {
    background: var(--primary);
  }

  .marker--var {
    background: var(--surface);
    border: 2px dashed var(--outline);
  }

  .marker--ok {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    margin-top: 1px;
    background: var(--success);
    color: var(--surface);
    border-radius: 50%;
  }

  .b-row dd {
    flex: none;
    font-size: 0.96rem;
    font-weight: 680;
    color: var(--on-surface);
    white-space: nowrap;
    padding-top: 1px;
  }

  .b-row--var dd.outside {
    font-size: 0.78rem;
    font-weight: 600;
    font-style: italic;
    color: var(--on-surface-muted);
    padding-top: 3px;
  }

  .b-total {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-top: 0.35rem;
    padding: 0.85rem 0.95rem;
    border-radius: var(--r-md);
    background: var(--surface-1);
    border: 1px solid var(--outline-variant);
  }

  .b-total dt {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  .b-total dt strong {
    font-size: 0.95rem;
    font-weight: 720;
  }

  .b-total dt span {
    font-size: 0.76rem;
    color: var(--on-surface-muted);
    line-height: 1.4;
  }

  .b-total dd {
    flex: none;
    font-size: 1.5rem;
    font-weight: 780;
    letter-spacing: -0.025em;
    color: var(--on-surface);
    white-space: nowrap;
  }

  @media (max-width: 520px) {
    .price-card {
      padding: 1.05rem 1rem 1rem;
    }

    .b-total dd {
      font-size: 1.3rem;
    }
  }
</style>
