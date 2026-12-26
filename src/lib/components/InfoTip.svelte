<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  interface Props {
    label: string;
    align?: 'start' | 'end';
    size?: number;
    className?: string;
    children?: Snippet;
  }

  let { label, align = 'start', size = 17, className = '', children }: Props = $props();

  let wrapEl: HTMLSpanElement | undefined = $state();
  let btnEl: HTMLButtonElement | undefined = $state();
  let popEl: HTMLSpanElement | undefined = $state();

  let open = $state(false);
  let positioned = $state(false);
  let top = $state(0);
  let left = $state(0);

  function position() {
    if (!btnEl || !popEl) return;
    const rect = btnEl.getBoundingClientRect();
    const width = popEl.offsetWidth;
    const height = popEl.offsetHeight;
    const margin = 12;
    let x = align === 'end' ? rect.right - width : rect.left;
    x = Math.min(Math.max(margin, x), Math.max(margin, window.innerWidth - width - margin));
    let y = rect.bottom + 8;
    if (y + height > window.innerHeight - margin) y = Math.max(margin, rect.top - height - 8);
    top = y;
    left = x;
    positioned = true;
  }

  function show() {
    if (!open) {
      open = true;
      positioned = false;
    }
    void tick().then(position);
  }

  function hide() {
    open = false;
    positioned = false;
  }

  function handleFocusOut(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (!next || !wrapEl?.contains(next)) hide();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      hide();
      btnEl?.blur();
    }
  }

  $effect(() => {
    if (!open) return;
    const onScroll = () => position();
    const onResize = () => position();
    const onPointerDown = (event: PointerEvent) => {
      if (wrapEl && !wrapEl.contains(event.target as Node)) hide();
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  });
</script>

<span
  class="info-tip {className}"
  role="presentation"
  bind:this={wrapEl}
  onmouseenter={show}
  onmouseleave={hide}
  onfocusin={show}
  onfocusout={handleFocusOut}
>
  <button
    bind:this={btnEl}
    class="info-tip__btn"
    type="button"
    aria-label={label}
    aria-expanded={open}
    onclick={show}
    onkeydown={handleKeydown}
  >
    <Icon name="info" size={size} />
  </button>
  {#if open}
    <span
      bind:this={popEl}
      class="info-tip__pop {positioned ? 'is-positioned' : ''}"
      role="tooltip"
      style={`top:${top}px;left:${left}px`}
    >
      {@render children?.()}
    </span>
  {/if}
</span>

<style>
  .info-tip {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    vertical-align: middle;
    flex: none;
  }

  .info-tip__btn {
    display: inline-grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    color: var(--on-surface-muted);
    background: transparent;
    transition:
      background-color var(--dur-fast) var(--ease),
      color var(--dur-fast) var(--ease);
  }

  .info-tip__btn:hover,
  .info-tip__btn:focus-visible,
  .info-tip:has(.info-tip__pop) .info-tip__btn {
    background: var(--surface-2);
    color: var(--primary);
  }

  .info-tip__pop {
    position: fixed;
    z-index: 240;
    display: block;
    width: max-content;
    max-width: min(330px, calc(100vw - 24px));
    padding: 0.78rem 0.88rem;
    border-radius: 14px;
    background: var(--surface-inverse);
    color: var(--on-surface-inverse);
    box-shadow: var(--shadow-3);
    font-size: 0.8rem;
    font-weight: 500;
    line-height: 1.5;
    letter-spacing: 0;
    text-transform: none;
    text-align: left;
    white-space: normal;
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease);
    pointer-events: none;
  }

  .info-tip__pop.is-positioned {
    opacity: 1;
    pointer-events: auto;
  }

  .info-tip__pop :global(p) {
    margin: 0;
  }

  .info-tip__pop :global(p + p),
  .info-tip__pop :global(p + ul),
  .info-tip__pop :global(ul + p) {
    margin-top: 0.45rem;
  }

  .info-tip__pop :global(strong) {
    font-weight: 740;
    color: inherit;
  }

  .info-tip__pop :global(ul) {
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .info-tip__pop :global(ul.tip-list li) {
    position: relative;
    padding-left: 0.8rem;
  }

  .info-tip__pop :global(ul.tip-list li::before) {
    content: '';
    position: absolute;
    left: 0;
    top: 0.52em;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
    opacity: 0.65;
  }

  .info-tip__pop :global(.tip-muted) {
    opacity: 0.78;
  }

  .info-tip__pop :global(.link-btn) {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
    font-weight: 700;
  }

  .info-tip__pop :global(button.btn) {
    margin-top: 0.55rem;
  }

  .info-tip__pop :global(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.9em;
    padding: 1px 4px;
    border-radius: 5px;
    background: color-mix(in srgb, currentColor 14%, transparent);
  }
</style>
