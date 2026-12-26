<script lang="ts">
  import type { ToastMessage } from '../types';
  import Icon from './Icon.svelte';

  interface Props {
    toast: ToastMessage | null;
    onDismiss: () => void;
  }

  let { toast, onDismiss }: Props = $props();
</script>

{#if toast}
  {#key toast.id}
    <div class="snackbar {toast.tone === 'error' ? 'snackbar--error' : ''}" role="status" aria-live="polite">
      <span class="snackbar__text">{toast.text}</span>
      {#if toast.actionLabel && toast.onAction}
        <button
          class="snackbar__action"
          type="button"
          onclick={() => {
            toast?.onAction?.();
            onDismiss();
          }}
        >
          {toast.actionLabel}
        </button>
      {/if}
      <button class="snackbar__x" type="button" aria-label="Zamknij powiadomienie" onclick={onDismiss}>
        <Icon name="x" size={16} />
      </button>
    </div>
  {/key}
{/if}
