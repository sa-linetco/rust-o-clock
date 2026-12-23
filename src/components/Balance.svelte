<script lang="ts">
  import CoffeeIcon from "@lucide/svelte/icons/coffee";
  import { formatBalance } from "../services/time";
  import { app } from "../stores/app.svelte";

  let {
    minutes,
    deducted = null,
  }: {
    /** In minutes, nothing is shown for `null` */
    minutes: number | null;
    /** Break Clockodo deducted automatically, in minutes */
    deducted?: number | null;
  } = $props();
</script>

{#if minutes !== null}
  <span
    class="font-normal tabular-nums {minutes > 0
      ? 'text-green-700 dark:text-green-400'
      : minutes < 0
        ? 'text-red-700 dark:text-red-400'
        : 'text-muted-foreground'}"
    data-testid="balance">({formatBalance(minutes)})</span
  >
{/if}
{#if deducted}
  <CoffeeIcon
    class="inline size-3.5 align-[-2px] text-red-700 dark:text-red-400"
    aria-label={app.t.deductedBreak}
    data-testid="break"
  />
{/if}
