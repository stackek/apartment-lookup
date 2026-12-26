<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';

  interface Props {
    onClose: () => void;
    onOpenPrivacy?: () => void;
  }

  let { onClose, onOpenPrivacy }: Props = $props();

  let dialogEl: HTMLDialogElement;

  onMount(() => {
    dialogEl.showModal();
  });

  function closeDialog() {
    dialogEl.close();
  }

  function handleBackdrop(event: MouseEvent) {
    if (event.target === dialogEl) closeDialog();
  }

  const rules = [
    {
      title: 'Baza to cena najmu z ogłoszenia',
      text: 'Bierzemy cenę z pola oferty. Na Otodom to „cena”, a dodatkowy czynsz to osobne pole `rent`. Na OLX dodatkowy czynsz to parametr „Czynsz (dodatkowo)” — dodajemy go osobno.'
    },
    {
      title: 'Dodajemy składniki z opisu i danych portalu',
      text: 'Czynsz administracyjny, opłaty eksploatacyjne, media, internet, parking. Jeśli ten sam składnik jest w danych portalu i w opisie, liczymy go tylko raz.'
    },
    {
      title: 'Pomijamy koszty jednorazowe i opcjonalne',
      text: 'Kaucja, prowizja, wpisowe, odstępne jednorazowe i opcje typu dodatkowy parking w garażu nie wchodzą do miesięcznej sumy.'
    },
    {
      title: 'Rozumiemy „w cenie”',
      text: '„Wszystkie opłaty w cenie” daje status Wszystko w cenie. „Czynsz administracyjny w cenie najmu” oznacza, że nie doliczamy go drugi raz, ale media mogą być dodatkowo płatne.'
    },
    {
      title: 'Media „wg zużycia” są poza sumą',
      text: 'Nie zgadujemy rachunków za prąd, gaz czy wodę. Pokazujemy je osobno jako pozycje zależne od zużycia. Kwoty „za osobę” oznaczamy w nazwie składnika.'
    },
    {
      title: 'Łączna kwota z opisu koryguje wyliczenie',
      text: 'Jeśli opis podaje np. „Razem 3 700 zł/mies.”, sprawdzamy składniki właśnie względem tej kwoty. Rozbieżny czynsz najmu w opisie i w cenie ogłoszenia sygnalizujemy w uwagach.'
    },
    {
      title: 'Sortowanie jest czysto matematyczne',
      text: 'Cena łączna, cena za m², odległość od centrum, dzielnica, powierzchnia i data — bez płatnych wyróżnień. Ogłoszenia promowane traktujemy tak samo jak każde inne.'
    }
  ];
</script>

<dialog
  bind:this={dialogEl}
  class="sheet modal method-dialog"
  aria-labelledby="method-title"
  onclick={handleBackdrop}
  onclose={onClose}
>
  <div class="dialog-head">
    <div>
      <h2 id="method-title">Jak liczymy prawdziwą cenę</h2>
      <p>Nie ufamy cenie z kafelka. Liczymy to, co realnie wychodzi co miesiąc.</p>
    </div>
    <button class="btn btn--icon btn--text" type="button" aria-label="Zamknij okno metodologii" onclick={closeDialog}>
      <Icon name="x" size={21} />
    </button>
  </div>

  <div class="dialog-body method-body">
    <div class="formula" aria-label="Wzór na cenę miesięczną">
      <div class="formula__item">
        <span class="formula__label">Cena z ogłoszenia</span>
        <strong>najem</strong>
      </div>
      <span class="formula__op" aria-hidden="true">+</span>
      <div class="formula__item">
        <span class="formula__label">Z danych i opisu</span>
        <strong>czynsz, media, internet</strong>
      </div>
      <span class="formula__op" aria-hidden="true">=</span>
      <div class="formula__item formula__item--result">
        <span class="formula__label">Cena miesięczna</span>
        <strong>pełny koszt</strong>
      </div>
    </div>
    <p class="formula__foot">
      <Icon name="info" size={15} />
      <span>Pozycje „wg zużycia” i „we własnym zakresie” pokazujemy pod sumą — nie da się ich uczciwie wliczyć bez zgadywania.</span>
    </p>

    <ol class="rules">
      {#each rules as rule, i (rule.title)}
        <li>
          <span class="rule__num" aria-hidden="true">{i + 1}</span>
          <div>
            <strong>{rule.title}</strong>
            <p>{rule.text}</p>
          </div>
        </li>
      {/each}
    </ol>

    <div class="method-callout">
      <Icon name="alert" size={19} />
      <div>
        <strong>To nadal heurystyka, nie wyrocznia.</strong>
        <p>
          Opisy bywają nieprecyzyjne, a ceny się zmieniają. Status „Tylko najem — sprawdź opłaty” oznacza, że nie
          znaleźliśmy żadnych dodatkowych opłat. Zawsze potwierdź kwotę u wynajmującego przed podpisaniem umowy.
        </p>
      </div>
    </div>

    <p class="method-small">
      Analizujemy do 5 stron wyników z każdego źródła (około 24 ofert Otodom i 40 OLX na stronę). To nie jest cały
      rynek — wczytuj kolejne strony albo zawężaj filtry, żeby dostać bardziej precyzyjne wyniki.
    </p>
  </div>

  <div class="dialog-foot">
    {#if onOpenPrivacy}
      <button class="link-btn" type="button" onclick={() => { closeDialog(); onOpenPrivacy?.(); }}>Prywatność i źródła</button>
    {:else}
      <span></span>
    {/if}
    <button class="btn btn--filled" type="button" onclick={closeDialog}>Rozumiem</button>
  </div>
</dialog>

<style>
  .method-body {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .formula {
    display: flex;
    align-items: stretch;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .formula__item {
    flex: 1 1 130px;
    min-width: 0;
    padding: 0.7rem 0.8rem;
    border-radius: var(--r-md);
    background: var(--surface-1);
    border: 1px solid var(--outline-variant);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .formula__item--result {
    background: var(--primary-container);
    border-color: transparent;
    color: var(--on-primary-container);
  }

  .formula__label {
    font-size: 0.68rem;
    font-weight: 740;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--on-surface-muted);
  }

  .formula__item--result .formula__label {
    color: inherit;
    opacity: 0.78;
  }

  .formula__item strong {
    font-size: 0.9rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .formula__op {
    display: grid;
    place-items: center;
    font-size: 1.15rem;
    font-weight: 700;
    color: var(--on-surface-muted);
    width: 18px;
    flex: none;
  }

  .formula__foot {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    margin-top: -0.45rem;
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--on-surface-variant);
  }

  .formula__foot :global(.icon) {
    margin-top: 2px;
    color: var(--on-surface-muted);
  }

  .rules {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .rules li {
    display: flex;
    align-items: flex-start;
    gap: 0.65rem;
  }

  .rule__num {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    flex: none;
    background: var(--secondary-container);
    color: var(--on-secondary-container);
    font-size: 0.76rem;
    font-weight: 760;
  }

  .rules strong {
    display: block;
    font-size: 0.9rem;
    font-weight: 680;
    line-height: 1.4;
  }

  .rules p {
    margin-top: 1px;
    font-size: 0.84rem;
    line-height: 1.52;
    color: var(--on-surface-variant);
  }

  .method-callout {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    padding: 0.8rem 0.9rem;
    border-radius: var(--r-md);
    background: color-mix(in srgb, var(--warning-container) 70%, var(--surface));
    border: 1px solid color-mix(in srgb, var(--warning) 30%, var(--outline-variant));
    color: var(--on-warning-container);
  }

  .method-callout :global(.icon) {
    margin-top: 1px;
  }

  .method-callout strong {
    display: block;
    font-size: 0.88rem;
    font-weight: 720;
  }

  .method-callout p {
    margin-top: 2px;
    font-size: 0.82rem;
    line-height: 1.5;
  }

  .method-small {
    font-size: 0.79rem;
    line-height: 1.5;
    color: var(--on-surface-muted);
  }

  @media (max-width: 560px) {
    .formula__op {
      display: none;
    }

    .formula__item {
      flex-basis: 100%;
    }
  }
</style>
